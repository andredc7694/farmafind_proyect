# Implementation Plan: Spec 036 — Venta por envase, fracción y unidad

**Branch**: `feat/036-venta-fraccionada` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `specs/036-venta-fraccionada/spec.md`  
**Stage**: Etapa `036a` (solo documentación; implementación bloqueada hasta aprobación de Andre)

---

## Summary

Extender FarmaFind para soportar venta hasta en **tres niveles** (`ENVASE` obligatorio, `FRACCION` y `UNIDAD` opcionales) regidos por `forma_farmaceutica`, manteniendo el stock en **unidades base** (mostrado desglosado como `"23 cajas + 7 tabletas"`), aceptando archivos Excel con o sin las 4 columnas nuevas opcionales y avisos no bloqueantes, respetando el precio mínimo por unidad configurable por farmacia (S/ 2.50 por defecto para tabletas y cápsulas), permitiendo reservas por nivel y cantidad con snapshot inmutable de precio y unidades base, y ordenando la búsqueda pública y la comparación de FarmaIA por «precio unitario de referencia» (siempre rotulado como referencia, nunca inventando precios de venta).

La ejecución se divide en dos etapas aprobables por separado:
- **Etapa `036b`**: migración de esquema/datos (`f02/011`, `f04/012` y `f025/020`) junto con **TODO** el código que escribe o lee stock (importación directa y por conciliación, edición manual, `replaceLegacy`, worker de expiración, suspensión de farmacia y lectura/resumen de inventario), configuración del mínimo por unidad, prueba guardia contra escritores en envases y ensayo obligatorio de migración sobre copia de producción en base efímera (incluyendo suspensión de una farmacia de prueba con reservas activas).
- **Etapa `036c`**: proyecciones públicas (`f03/005`, `f07/013`), API de reservas por nivel y opciones reservables, búsqueda pública con caché Redis `v4`, actualización de comparación en FarmaIA y pantallas de frontend + E2E.

---

## Technical Context

- **Language/Version**: Backend Node.js + Express + TypeScript (estricto); Frontend React + Vite + JSX.
- **Primary Dependencies**: `pg` (PostgreSQL 16+), `redis` (Cache-Aside), `busboy` / `@excel.js/exceljs`, Vitest, Supertest, Playwright. Cero dependencias nuevas requeridas.
- **Storage**: PostgreSQL 16+ con `ENABLE + FORCE ROW LEVEL SECURITY` en esquemas `f01`–`f025`; Redis privado para caché de búsqueda (`v4`).
- **Testing**: Vitest (unitarias, paridad TS/SQL, integración/RLS en base PostgreSQL efímera, frontend JSX), Supertest (contratos HTTP), Playwright (E2E solo contra `3001/5174` con Redis propio).
- **Target Platform**: Monolito modular en Docker Compose (Lightsail Linux en producción), SPA React en navegador escritorio/móvil.
- **Project Type**: Web application (`backend/` + `frontend/` + `scripts/db/`).
- **Performance Goals**: Preservar AC01 (p95 de búsqueda $\le$ 2 s), importación directa de 1 000 filas tipo `FAR001` en una transacción atómica sin degradación, concurrencia AC05 sin bloqueos cruzados.
- **Constraints**: Costo incremental **US\$0**, cero recursos AWS nuevos, cero secretos, cero `BYPASSRLS`, cero `DROP CASCADE`, cero cambios en migraciones aprobadas, cero cambios en fichas o reglas clínicas de Spec 035, cero acceso del admin a precios o stock.
- **Scale/Scope**: 5 propuestas SQL aditivas (`f02/011`, `f03/005`, `f04/012`, `f07/013`, `f025/020`), 6 módulos afectados (`medicamentos`, `inventario`, `busqueda`, `reservas`, `farmacias`, `asistente-ia`) y sus vistas React correspondientes.

---

## Constitution Check

*Evaluación contra `.specify/memory/constitution.md` (v3.1.0) — Pre-diseño y Post-diseño:*

| Principio / Regla | Estado | Verificación |
|---|---|---|
| **I, XVII, XVIII (SDD y aprobación previa)** | PASA | Etapa `036a` produce solo documentación y propuestas SQL sin código de producción ni migraciones aplicadas. |
| **II (Siete módulos permanentes)** | PASA | No se eliminan ni fusionan módulos; las reglas puras por forma se comparten vía contrato de `medicamentos`. |
| **III y XIX (FarmaIA e integridad clínica)** | PASA | FarmaIA solo actualiza ordenación y visualización de opciones reales desde PostgreSQL; cero cambios en `fichas-aprobadas.json`, `clinical-policy.ts` ni `ficha-safety-linter.ts`. |
| **IV, V, VI (Stack y Clean Architecture)** | PASA | React+Vite+JSX, Node+Express+TS, dominio puro sin dependencias de BD/Express, Repository/Adapter/UoW intactos. |
| **VII (PostgreSQL autoridad oficial)** | PASA | Stock en unidades base, mínimos por farmacia y reservas multinivel validados atómicamente en PostgreSQL bajo `FOR UPDATE`. |
| **VIII (RLS multi-tenant, cero BYPASSRLS, Gate 6)** | PASA | `f02.configuracion_venta_farmacia` con `ENABLE + FORCE RLS`; funciones `SECURITY DEFINER` bajo roles `NOLOGIN NOSUPERUSER NOBYPASSRLS` con `SET search_path` y `REVOKE FROM PUBLIC`; `f022_catalog` (admin) sin permisos sobre inventario ni configuración de precios; `f03` jamás expone conteos privados de stock. |
| **IX (Redis Cache-Aside)** | PASA | Prefijo `v4` para evitar incompatibilidad de DTO; invalidación post-commit al importar, revisar manualmente, cambiar mínimo por unidad o cerrar/crear reservas según corresponda; fallback automático a PostgreSQL. |
| **X (UoW, Outbox y Notificaciones)** | PASA | `f04.reserve_stock_level` y `f04.close_reservation_stock` mantienen stock + reserva + transición + Outbox en una sola transacción. |
| **XI y XII (AWS y costo US\$0)** | PASA | Cero recursos AWS nuevos, cero APIs pagadas; costo US\$0. |
| **XIII y XX (Pruebas y privacidad)** | PASA | Pruebas por capas con datos ficticios; ensayo de migración solo en base efímera aislada; nuevas columnas en `column-advisor.ts` marcadas solo-encabezado. |
| **Enmienda constitucional** | APROBADA (`v3.2.0`, `D-05=A`) | Aprobada por Andre el 2026-12-09 en `propuesta-enmienda-constitution.md`; **todavía NO aplicada** en `.specify/memory/constitution.md` (se aplicará en `T001` al autorizarse `036b`). |

---

## Orden de migraciones SQL y estrategia de despliegue

El migrador único (`scripts/db/migrate-all.mjs`) aplica los esquemas en el orden fijo **`f01 -> f02 -> f03 -> f04 -> f05 -> f07 -> f025`** (una transacción por esquema). Las **5 propuestas SQL** (ubicadas únicamente en `specs/036-venta-fraccionada/sql/`, **no** copiadas a `backend/migrations/` hasta aprobación de `036b`) respetan estrictamente este orden tanto en bases vacías como en producción:

1. **`f02/011_fractional_inventory.sql`** *(se aplica primero, antes de que existan `f03`, `f04` y `f025` en bases vacías)*:
   - **Solo DDL y funciones puras** (no referencia `f03`, `f04` ni `f025`; no muta filas existentes todavía).
   - Crea `f02.configuracion_venta_farmacia` (con `ENABLE + FORCE RLS`, default `250` céntimos) y función `f02.can_manage_sale_settings(uuid)` (owner `f01_policy_owner`, `D-01 = A`).
   - Añade columnas aditivas a `f02.inventario` (`unidades_por_envase DEFAULT 1`, `unidades_por_fraccion`, `precio_fraccion_centavos`, `precio_unidad_centavos`), a `f02.movimiento` (`escala_cantidad DEFAULT 'ENVASE'`, `unidades_por_envase`), a `f02.importacion_fila` (soporte unificado para importación directa y por conciliación) y amplía los `CHECK` de `f02.importacion_incidencia`.
   - Crea funciones puras `IMMUTABLE` `f02.deduce_pack_units(text, text)` y `f02.envase_label_for_form(text)`.
2. **`f03/005_public_search_fractional.sql`** *(Etapa `036c`; se aplica después de `f02` y antes de `f04`/`f07`)*:
   - Otorga `GRANT SELECT` explícito sobre las columnas nuevas de `f02.inventario` y sobre `f02.configuracion_venta_farmacia` (más política RLS) a `f03_projection_owner`.
   - Crea funciones aditivas nuevas (sin editar funciones históricas): `f03.search_public_offers_fractional(...)` (coordenadas `NULL`, filtro `D-03 = A`) y `f03.get_public_offer_options(uuid, uuid)`.
3. **`f04/012_fractional_reservations.sql`** *(Etapa `036b`; se aplica después de `f02` y `f03`; garantiza que existen `f02.inventario` y `f04.reserva`)*:
   - Añade columnas aditivas a `f04.reserva` (`nivel_venta`, `etiqueta_nivel`, `factor_unidades_base`, `unidades_base`, `precio_nivel_centavos`, `precio_total_centavos`).
   - **Ejecuta la conversión atómica de datos existentes** en una sola transacción: snapshot temporal -> deducción de `unidades_por_envase` (`1` en formas líquidas/tópicas/vacías) -> conversión de `f02.inventario` y `f04.reserva` -> **5 aserciones automáticas** con `ROLLBACK` total ante cualquier desvío.
   - Actualiza `f04.guard_reservation_update()` (protegiendo las 6 columnas nuevas y conservando `current_user = 'f025_suspension_executor'`), crea `f04.reserve_stock_level(...)`, actualiza `f04.reserve_stock(...)` (6 args -> `'ENVASE'`) y actualiza `f04.close_reservation_stock(...)` sobre `unidades_base` y movimiento `'BASE'`.
4. **`f07/013_search_fractional_location.sql`** *(Etapa `036c`; se aplica sobre `f07`)*:
   - Reemplaza únicamente `f03.search_public_offers_fractional(...)` para incluir coordenadas verificadas (`estado_ubicacion = 'PUBLICADA_VERIFICADA'`), manteniendo el patrón exacto de `f07/011`.
5. **`f025/020_fractional_suspension.sql`** *(Etapa `036b`; se aplica al final sobre `f025`, después de `f04` y `f025/019`; migración de producción NO excluida en `F025_PRODUCTION_EXCLUDED`)*:
   - Otorga `GRANT SELECT (unidades_base) ON f04.reserva TO f025_suspension_executor`.
   - Reemplaza `f025.suspend_pharmacy` para restar `v_res.unidades_base` de `f02.inventario.cantidad_comprometida` (en lugar de `v_res.cantidad`) e incluir `baseUnits` en el evento Outbox.
   - Reafirma `f04.guard_reservation_update()` con los 6 campos inmutables nuevos + permiso de `f025_suspension_executor` (para neutralizar la sobrescritura de `f025/019` cuando se migra desde base vacía).

### Regla obligatoria de despliegue atómico de `036b`

**REGLA INVIOLABLE**: En el despliegue de **`036b`**, las migraciones **`f02/011`**, **`f04/012`** y **`f025/020`** **DEBEN salir en el MISMO despliegue** junto con **TODO el código que escribe o lee stock**:
1. Importación directa (`direct-import.ts`, `direct-import-repository.ts`).
2. Importación por conciliación (`importacion.ts` — `reconcileImportRows`, `preview-import.ts`, `import-repository.ts`, `confirm-import.ts`).
3. Edición manual (`inventario.ts`, `manual-review.ts`, `inventory-repository.ts` — `review`, `inventory-router.ts`).
4. Reemplazo de legados «sin laboratorio» (`inventory-repository.ts` — `replaceLegacy`).
5. Worker de expiración de reservas (`expiration-worker.ts` — `PgExpirationWorker` sobre `unidades_base`).
6. Suspensión de farmacia (`f025/020` — `f025.suspend_pharmacy` sobre `unidades_base`, invocado por `pg-pharmacy-suspension-repository.ts`).
7. Lectura y resumen de inventario (`inventory-repository.ts` — `list`, `summary`, `movements`, `findLegacyReplacements`).

Ningún despliegue puede aplicar la conversión de stock a unidades base dejando atrás alguno de estos escritores/lectores en envases. Como barrera permanente de CI, `036b` exige una **prueba guardia automatizada** que falla si cualquier escritor de stock (TS o SQL) vuelve a escribir o descontar envases (`cantidad`) en lugar de unidades base.

### Ensayo obligatorio de migración de datos en base efímera (copia de producción)

Antes de cualquier despliegue en producción, el ensayo en base efímera (`farmafind_f01_test_<12hex>` en `127.0.0.1:55431`, nunca producción ni DEMO) es **obligatorio**:
1. Respaldo lógico de producción fuera del repo (`pg_dump --format=custom`) -> restauración en base efímera aislada.
2. Registro de foto previa por farmacia (`fisico`, `comprometido`, `disponible`, reservas abiertas).
3. Ejecución de `npm run db:migrate -- --env=test --dry-run` y luego `npm run db:migrate -- --env=test`.
4. Comprobación de que las 5 aserciones internas de `f04/012` y las consultas independientes de `quickstart.md` reportan `0` diferencias en todas las farmacias, más Gate 6 = `0` violaciones.
5. **Prueba obligatoria de suspensión sobre la copia migrada**: suspender una farmacia de prueba con reservas activas (`PENDIENTE` y/o `CONFIRMADA` sobre productos con `unidades_por_envase > 1`), verificar que `f025.suspend_pharmacy` cancela todas sus reservas y deja `cantidad_comprometida = 0` (liberando exactamente `unidades_base`, sin residuo y sin alterar `cantidad_fisica`), y luego destruir la base efímera.
6. **Regla de corte a producción**: respaldo `pg_dump` previo y ventana breve de mantenimiento con autorización expresa de Andre; idealmente desplegar `036b` + `036c` juntos, o si `036b` sale primero, hacerlo únicamente cumpliendo la regla atómica anterior y con ensayo efímero aprobado.

---

## Riesgos y plan de pruebas

| Riesgo | Impacto | Mitigación en diseño | Plan de pruebas obligatorias |
|---|---|---|---|
| **Fuga de aislamiento RLS o exposición al admin** | Crítico | `ENABLE + FORCE RLS` en `f02.configuracion_venta_farmacia`; `f022_catalog` sin acceso a inventario ni mínimo; `f03` no retorna `cantidad_fisica`/`cantidad_comprometida`. | Matriz RLS en PG efímero: Farmacia A no lee ni cambia mínimo de Farmacia B; `TRABAJADOR` rechazado según `D-01`; admin (`list_admin_imports`) devuelve 0 campos de precio/stock/mínimo; `GET /busquedas` y `/opciones` devuelven 0 conteos de stock. |
| **Sobreasignación en reservas concurrentes multinivel** | Crítico | Único bloqueo de fila `SELECT ... FROM f02.inventario FOR UPDATE` en `f04.reserve_stock_level`; verificación `cantidad_fisica - cantidad_comprometida >= unidades_base`; liberación única en `close_reservation_stock` y `PgExpirationWorker`. | Prueba de concurrencia real en PG efímero: 100 solicitudes paralelas mezclando `ENVASE`, `FRACCION` y `UNIDAD` sobre stock acotado (p. ej. 235 tabletas) -> `0` stock negativo, `cantidad_comprometida === SUM(unidades_base)` exacto; entrega, cancelación y expiración liberan exactamente `unidades_base` una sola vez. |
| **Error al deducir `unidades_por_envase` en migración de datos** (p. ej. `jarabe x 120 ml` convertido a factor 120) | Alto | `f02.deduce_pack_units` retorna `1` incondicionalmente para formas solo envase y excluye unidades de medida (`ml`, `mg`, `g`, `%`, etc.); 5 aserciones dentro de transacción `f04/012` con `ROLLBACK` automático ante cualquier desvío. | Pruebas unitarias de paridad TS/SQL con >30 casos reales/borde (`tableta x 100`, `caja x 6 ampollas x 2 ml`, `jarabe x 120 ml`, `crema 30 g`, vacío) + ensayo completo sobre copia real de producción en base efímera con foto previa y posterior. |
| **Regresión de Spec 034 (`FAR001`, carga directa, `"Por completar"`, desactivación)** | Alto | Columnas nuevas 100 % opcionales; fallback de `"Precio unitario"` cuando no existe otra columna de precio; `f02.resolve_direct_import_catalog` intacto; `INACTIVO` sigue rechazando reservas en `f04.reserve_stock_level`. | Reejecución completa de suites Spec 034 (`direct-import.unit.test.ts`, `direct-import.rls.test.ts`, `column-detector.unit.test.ts`, `direct-import-034b.test.jsx`) incluyendo fixture sintético `FAR001` de 1 000 filas sin columnas nuevas. |
| **Regresión de FarmaIA (Spec 035: fichas y reglas clínicas)** | Alto | Cero ediciones en `fichas-aprobadas.json`, `clinical-policy.ts`, `ficha-safety-linter.ts` y `conversation-policy.ts`; solo se actualiza `byPrice`, `same-presentation.ts`, `offerCard` y renderizado de opciones reales. | Reejecución íntegra de las 35 suites (270 pruebas) de `asistente-ia` + nuevas pruebas unitarias de comparación por `precioUnitarioRefCentavos` (caja x 100 vs caja x 20 + blíster) y tarjetas con opciones reales. |
| **Desfase entre escritores de stock (un escritor queda en envases)** | Crítico | Despliegue atómico obligatorio de `036b` (`f02/011` + `f04/012` + `f025/020` + todos los escritores/lectores privados de stock). | **Prueba guardia obligatoria** (`stock-writers-base-units.guard.test.ts` + prueba de integración PG efímero) que ejercita cada escritor (importación directa, conciliación, edición manual, `replaceLegacy`, `reserve_stock`, `close_reservation_stock`, `PgExpirationWorker`, `f025.suspend_pharmacy`) sobre un producto `tableta x 100` y **falla inmediatamente** si cualquiera escribe o resta envases (`cantidad`) en lugar de `unidades_base`. |
| **Desincronización de caché Redis o stock residual no vendible** | Medio | Clave Redis sube a `v4`; invalidación post-commit también al actualizar mínimo por unidad; `f03` filtra filas donde ninguna opción publicada tiene stock suficiente. | Pruebas de integración Redis `v4` (hit/miss/invalidación al cambiar mínimo/fallback sin Redis) + prueba con 50 tabletas disponibles en producto solo-envase x 100 (debe quedar oculto en búsqueda y `/opciones`). |

---

## Project Structure

### Documentation (this feature)

```text
specs/036-venta-fraccionada/
├── spec.md                              # Requisitos, historias US1–US6, matriz de formas y decisiones D-01..D-05
├── checklists/
│   └── requirements.md                  # Checklist de calidad Spec Kit
├── research.md                          # Hallazgos de código real y decisiones R-01..R-07
├── data-model.md                        # Esquema aditivo, RLS, reglas de visibilidad y formateo
├── plan.md                              # Este plan (etapas 036b/036c, migraciones, riesgos y pruebas)
├── quickstart.md                        # Procedimiento de ensayo en base efímera y validación
├── tasks.md                             # Lista de tareas T001–T038 agrupada en 036b y 036c
├── propuesta-enmienda-constitution.md   # Propuesta MINOR v3.2.0 (sin aplicar)
├── contracts/
│   ├── inventory-fractional-api.yaml    # OpenAPI 3.1 inventario, importación y mínimo por farmacia
│   └── public-search-reservations-api.yaml # OpenAPI 3.1 búsqueda, opciones, reservas y FarmaIA
└── sql/
    ├── README.md                              # Manifiesto, orden de aplicación y SHA-256 (LF)
    ├── f02_011_fractional_inventory.sql       # Propuesta SQL F02 (no aplicada)
    ├── f03_005_public_search_fractional.sql   # Propuesta SQL F03 (no aplicada)
    ├── f04_012_fractional_reservations.sql    # Propuesta SQL F04 + conversión atómica (no aplicada)
    ├── f07_013_search_fractional_location.sql # Propuesta SQL F07 coordenadas (no aplicada)
    └── f025_020_fractional_suspension.sql     # Propuesta SQL F025 suspensión en unidades_base (no aplicada)
```

### Source Code (archivos a modificar/crear tras aprobación en `036b` y `036c`)

```text
backend/
├── migrations/                          # (Solo tras aprobación en 036b/036c) copias literales verificadas por SHA-256
│   ├── f02/011_fractional_inventory.sql
│   ├── f03/005_public_search_fractional.sql
│   ├── f04/012_fractional_reservations.sql
│   ├── f07/013_search_fractional_location.sql
│   └── f025/020_fractional_suspension.sql
├── src/modules/
│   ├── medicamentos/contracts/
│   │   └── fractional-rules.ts          # Nuevo: matriz 16 formas, deducción pack units, formateo, cálculo precio ref
│   ├── inventario/
│   │   ├── domain/                      # column-detector.ts, column-advisor.ts, direct-import.ts, importacion.ts, inventario.ts
│   │   ├── application/                 # direct-import.ts, preview-import.ts, confirm-import.ts, manual-review.ts, sale-settings.ts (nuevo)
│   │   ├── infrastructure/              # direct-import-repository.ts, import-repository.ts, inventory-repository.ts, migrate.ts
│   │   └── presentation/                # import-router.ts, inventory-router.ts
│   ├── farmacias/
│   │   └── infrastructure/              # migrate-f025.ts (registro f025/020)
│   ├── busqueda/
│   │   ├── contracts/public-search.ts
│   │   ├── domain/public-offer.ts
│   │   ├── application/search-public-offers.ts
│   │   ├── infrastructure/              # public-offer-repository.ts, migrate.ts
│   │   └── presentation/public-search-router.ts
│   ├── reservas/
│   │   ├── domain/reservation.ts
│   │   ├── application/                 # create-reservation.ts, ports.ts
│   │   ├── infrastructure/              # reservation-repository.ts, expiration-worker.ts
│   │   └── presentation/                # customer-reservations-router.ts, pharmacy-reservations-router.ts
│   └── asistente-ia/
│       ├── domain/                      # offer-groups.ts, same-presentation.ts, conversation-contract.ts
│       └── application/converse-assistant.ts
scripts/db/
└── migrate-all.mjs                      # Registro cerrado de las 5 nuevas migraciones (77 -> 82) tras aprobación
frontend/src/
├── inventory/                           # ImportPreview.jsx, DirectPreviewResults.jsx, InventoryTable.jsx, ManualReview.jsx, SaleSettings.jsx (nuevo)
├── search/                              # OfferCard.jsx, PublicSearch.jsx, comparable.js
├── reservations/                        # CreateReservation.jsx, OwnReservations.jsx, PharmacyReservations.jsx, reservations-client.js
└── assistant/                           # ChatBubble.jsx
```

**Structure Decision**: Se mantiene el monolito modular existente con Clean Architecture (Principio VI). La lógica pura de niveles, etiquetas, deducción de `unidadesPorEnvase`, formateo de stock y precio unitario de referencia vive en `medicamentos/contracts/fractional-rules.ts` para evitar duplicación o acoplamiento indebido entre `inventario`, `busqueda`, `reservas` y `asistente-ia`.

---

## Complexity Tracking

No existen violaciones a la Constitution v3.1.0 que requieran excepción. La separación en `036b` y `036c` responde exclusivamente a gestión de riesgo y revisabilidad incremental, manteniendo un único punto de corte en producción para la conversión de datos.
