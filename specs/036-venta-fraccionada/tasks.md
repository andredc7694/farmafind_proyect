# Tasks: Spec 036 — Venta por envase, fracción y unidad

**Input**: Design documents from `specs/036-venta-fraccionada/` (`spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/`, `sql/`, `quickstart.md`)  
**Prerequisites**: Decisiones `D-01`–`D-05 = A` aprobadas el 2026-12-09 (enmienda `v3.2.0` aprobada para aplicar en `T001`, todavía sin aplicar). Se requiere aprobación final de Andre sobre esta revisión (`f025_020`, despliegue atómico de `036b`, prueba guardia y ensayo con suspensión) **antes** de iniciar cualquier tarea de código.  
**Status**: Etapas `036b` (`T001`–`T016`, PR #53) y `036c` (`T017`–`T035`) **implementadas y verificadas** el 2026-12-09 (sin despliegue a producción). Pendientes: aceptación humana `T036` de Andre, repetir ensayo `T015` sobre `pg_dump` fresco de producción y despliegue conjunto `036b + 036c` con autorización aparte.

> **REGLA DE DESPLIEGUE DE `036b`**: `f02/011`, `f04/012`, `f025/020` y **TODO el código que escribe o lee stock** (importación directa, importación por conciliación, edición manual, `replaceLegacy`, worker de expiración, suspensión de farmacia y lectura/resumen de inventario) **DEBEN salir juntos en el MISMO despliegue de `036b`**, previo ensayo obligatorio sobre copia de producción en base efímera incluyendo suspensión de una farmacia de prueba con reservas activas.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Puede ejecutarse en paralelo (archivos distintos, sin dependencia en curso).
- **[Story]**: Historia de usuario asociada (`US1`–`US6`).

---

## ETAPA `036b` — Importación, inventario, configuración de mínimo, migración de datos y unificación de escritores de stock

### Phase 1: Gobernanza y base de datos (`036b`)

- [x] T001 Registrar aprobación de Andre (`D-01`–`D-05 = A`, hashes de las 5 propuestas SQL y autorización de `036b`) en `specs/036-venta-fraccionada/approval.md` y aplicar la enmienda aprobada `v3.2.0` en `.specify/memory/constitution.md`
- [x] T002 Copiar literalmente las 3 propuestas SQL de `036b` a `backend/migrations/`: `f02/011_fractional_inventory.sql`, `f04/012_fractional_reservations.sql` y `f025/020_fractional_suspension.sql`, verificando SHA-256 sobre LF idéntico a `specs/036-venta-fraccionada/sql/README.md`
- [x] T003 Registrar `f02/011_fractional_inventory.sql`, `f04/012_fractional_reservations.sql` y `f025/020_fractional_suspension.sql` (NO excluida en `F025_PRODUCTION_EXCLUDED`) con sus SHA-256 en `scripts/db/migrate-all.mjs`, `backend/src/modules/inventario/infrastructure/migrate.ts`, `backend/src/modules/farmacias/infrastructure/migrate-f025.ts` y `tests/bootstrap/migrate-all.test.mjs`

### Phase 2: Reglas puras de dominio compartidas (Bloqueante para `036b` y `036c`)

- [x] T004 [P] Implementar matriz normativa de 16 formas + forma vacía, etiquetas singular/plural, validación de niveles permitidos, `deducePackUnits` (paridad exacta con SQL `f02.deduce_pack_units`), formateo `"X cajas + Y tabletas"` y cálculo de `precioUnitarioRefCentavos` (4 decimales en soles / `numeric(14,2)` en céntimos, nunca inventando precios de venta) en `backend/src/modules/medicamentos/contracts/fractional-rules.ts`
- [x] T005 [P] Escribir pruebas unitarias de dominio y paridad TS/SQL (≥30 casos borde: `tableta x 100`, `caja x 6 ampollas x 2 ml`, `jarabe x 120 ml`, `crema 30 g`, forma vacía, plurales y avisos) en `backend/tests/inventario/fractional-rules.unit.test.ts`

### Phase 3: User Story 1 — Importación Excel con columnas opcionales, sinónimos y avisos no bloqueantes (P1)

**Goal**: Detectar sinónimos de las 4 columnas nuevas sin romper `FAR001`, validar avisos no bloqueantes y aplicar el mínimo por unidad de la farmacia al previsualizar e importar.  
**Independent Test**: Subir `FAR001` sintético (solo envase) y Excel con sinónimos y casos de aviso; verificar mapeo, vista previa sin escrituras, avisos exactos y carga atómica.

- [x] T006 [P] [US1] Ampliar `OPTIONAL_DETECTABLE_FIELDS` (`unidadesPorFraccion`, `precioFraccion`, `precioUnidad`, `unidadesSueltas`) y sinónimos (`precio blíster`, `precio tira`, `precio x unidad`, `tableta suelta`, `unidades por blíster`, `unidades sueltas`, conservando respaldo `"Precio unitario"` cuando no existe otra columna de envase) en `backend/src/modules/inventario/domain/column-detector.ts` y `backend/src/modules/inventario/domain/importacion.ts`
- [x] T007 [P] [US1] Asegurar política solo-encabezado (`0` muestras) para las nuevas columnas sensibles (`blister`, `tira`, `fraccion`, `suelta`, `sueltas`, `precio`, `unidades`) en `backend/src/modules/inventario/domain/column-advisor.ts`
- [x] T008 [US1] Extender `classifyDirectImportRows` para calcular `unidadesPorEnvase`, convertir `stockEnvases * unidadesPorEnvase + unidadesSueltas` a unidades base, evaluar los 5 avisos no bloqueantes (`PRECIO_UNIDAD_BAJO_MINIMO`, `FRACCION_MAS_CARA_QUE_UNIDAD`, `ENVASE_MAS_CARO_QUE_FRACCION`, `FRACCION_UNIDADES_INVALIDAS`, `NIVEL_NO_APLICA_FORMA`/`FRACCION_INCOMPLETA`), ignorar fracción/unidad donde no aplique y detectar `CONFLICTO_RESERVA` en unidades base en `backend/src/modules/inventario/domain/direct-import.ts`
- [x] T009 [US1] Extender `DirectImportUseCase`, `PgDirectImportRepository` y `createImportRouter` para cargar el mínimo vigente de la farmacia, aceptar los 4 campos opcionales en `mapeo`, persistir `unidades_por_envase`, `unidades_por_fraccion`, `precio_fraccion_centavos`, `precio_unidad_centavos`, movimientos en escala `'BASE'` y devolver avisos no bloqueantes en `backend/src/modules/inventario/application/direct-import.ts`, `backend/src/modules/inventario/infrastructure/direct-import-repository.ts` y `backend/src/modules/inventario/presentation/import-router.ts`
- [x] T009b [US1] Actualizar la **importación por conciliación (F02.1/F02.2)** (`reconcileImportRows`, `PreviewImport`, `PgImportRepository` y `ConfirmImport`) para convertir `Stock` (envases) + `unidadesSueltas` a unidades base, persistir `unidades_por_envase` y niveles en `f02.importacion_fila`, y aplicar siempre en unidades base y escala `'BASE'` en `backend/src/modules/inventario/domain/importacion.ts`, `backend/src/modules/inventario/application/preview-import.ts`, `backend/src/modules/inventario/infrastructure/import-repository.ts` y `backend/src/modules/inventario/application/confirm-import.ts`
- [x] T010 [P] [US1] Agregar pruebas unitarias de detector de sinónimos, compatibilidad `FAR001`, avisos no bloqueantes, importación por conciliación en unidades base y privacidad del consejero en `backend/tests/inventario/fractional-import.unit.test.ts`

### Phase 4: User Story 2 — Stock en unidad base, edición manual, mínimo por farmacia y escritores de stock (P1)

**Goal**: Exponer inventario desglosado, habilitar edición manual completa, actualizar `replaceLegacy`, `summary`, `PgExpirationWorker` y `f025.suspend_pharmacy`, y permitir configurar el mínimo por unidad con aislamiento RLS.  
**Independent Test**: Editar manualmente envases + sueltas y precios por nivel, validar rechazo ante conflicto de reserva, probar expiración y suspensión en `unidades_base` y probar aislamiento RLS de `configuracion_venta_farmacia`.

- [x] T011 [P] [US2] Extender `InventoryState`/`reviewInventory` en `backend/src/modules/inventario/domain/inventario.ts` y `ManualInventory`/`PgInventoryRepository` (`list`, `summary` con cálculo real de `sin_stock` según opciones vendibles, `movements`, `replaceLegacy` con `escala_cantidad='BASE'` y `unidades_por_envase`, y `review`) en `backend/src/modules/inventario/application/manual-review.ts` y `backend/src/modules/inventario/infrastructure/inventory-repository.ts`
- [x] T012 [P] [US2] Implementar caso de uso y repositorio para `GET/PUT /farmacias/:pharmacyId/inventario/configuracion-venta` (defecto `250` céntimos, rango `0..10000000`, validación `D-01 = A`: `DUEÑO` o `ADMINISTRADOR` con `inventory.write`, invalidación de caché post-commit) en `backend/src/modules/inventario/application/sale-settings.ts`, `backend/src/modules/inventario/infrastructure/inventory-repository.ts` y `backend/src/modules/inventario/presentation/inventory-router.ts`
- [x] T013 [US2] Actualizar `PgExpirationWorker` para leer y liberar `unidades_base` (en lugar de `cantidad`) en `backend/src/modules/reservas/infrastructure/expiration-worker.ts` y verificar coherencia con `f04/012` y `f025/020`

### Phase 5: User Story 6 — Prueba guardia de escritores, verificación de migración y ensayo con suspensión (`036b`) (P1)

**Goal**: Demostrar que el 100 % de los escritores de stock operan en unidades base, comprobar integridad de migración sobre copia de producción en base efímera (incluyendo suspensión de farmacia con reservas activas), RLS y cero regresiones de Spec 034.  
**Independent Test**: Ejecutar prueba guardia de escritores + migración en base efímera con inventario y reservas abiertas + suspender farmacia de prueba y confirmar `0` diferencias y `0` comprometido residual.

- [x] T014 [US6] Escribir suite de integración y RLS en PostgreSQL efímero cubriendo: conversión atómica (`f02/011` + `f04/012` + `f025/020`) con verificación matemática exacta, importación directa y por conciliación, edición manual, `replaceLegacy`, conflicto de reserva en unidades base, expiración (`PgExpirationWorker`) y suspensión (`f025.suspend_pharmacy`) liberando `unidades_base`, RLS de `configuracion_venta_farmacia` (entre farmacias y matriz `D-01 = A`), aislamiento del admin (`list_admin_imports` sin precios/mínimo/stock) y paridad TS/SQL de `f02.deduce_pack_units` en `backend/tests/inventario/fractional-inventory.rls.test.ts`
- [x] T014b [US6] Implementar **prueba guardia obligatoria** (`backend/tests/inventario/stock-writers-base-units.guard.test.ts`) que falle si cualquier escritor de stock en código o SQL (`direct-import`, `reconcileImportRows`/`ConfirmImport`, `reviewInventory`, `replaceLegacy`, `f04.reserve_stock`/`close_reservation_stock`, `PgExpirationWorker` o `f025.suspend_pharmacy`) escribe, suma o resta envases (`cantidad`) en lugar de unidades base sobre un producto `tableta x 100` (incluyendo chequeo estático sobre `backend/src` y `backend/migrations` activas para prohibir nuevas restas/sumas sobre `cantidad_comprometida` usando `r.cantidad`/`row.cantidad`/`v_res.cantidad`)
- [x] T015 [US6] Ejecutar **ensayo obligatorio** de migración de datos sobre copia de producción en base efímera aislada siguiendo `specs/036-venta-fraccionada/quickstart.md` (sin tocar producción ni DEMO), **incluyendo suspender una farmacia de prueba con reservas activas** y verificar `cantidad_comprometida = 0` y `cantidad_fisica` intacta; registrar conteos agregados y Gate 6 = `0` en `specs/036-venta-fraccionada/evidence.md`
- [x] T016 Ejecutar regresión completa de Spec 034, F02.1/F02.2 y F02.5 suspensión (`direct-import.unit.test.ts`, `direct-import.rls.test.ts`, `column-detector.unit.test.ts`, `f022-rls.test.ts`, `migrate-all.test.mjs`, `tsc --noEmit`, `check:architecture --integrated`) y verificar cumplimiento de la regla de despliegue atómico de `036b`

---

## ETAPA `036c` — Reservas por nivel, búsqueda pública, FarmaIA y frontend

### Phase 6: Migraciones públicas `f03/005` y `f07/013` (`036c`)

- [x] T017 Copiar literalmente las propuestas aprobadas `specs/036-venta-fraccionada/sql/f03_005_public_search_fractional.sql` a `backend/migrations/f03/005_public_search_fractional.sql` y `specs/036-venta-fraccionada/sql/f07_013_search_fractional_location.sql` a `backend/migrations/f07/013_search_fractional_location.sql`, verificando SHA-256 sobre LF idéntico
- [x] T018 Registrar `f03/005` y `f07/013` con sus SHA-256 en `scripts/db/migrate-all.mjs`, `backend/src/modules/busqueda/infrastructure/migrate.ts` y `tests/bootstrap/migrate-all.test.mjs`

### Phase 7: User Story 3 — Reservas por nivel y cantidad con descuento en unidades base (P1)

**Goal**: Permitir elegir `ENVASE`, `FRACCION` o `UNIDAD` al reservar, comprometiendo `unidades_base` y conservando el precio inmutable del momento.  
**Independent Test**: 100 solicitudes concurrentes multinivel sobre stock limitado -> 0 sobreasignación; entrega, cancelación y expiración exactas; rechazo de niveles no publicados o productos inactivos.

- [x] T019 [P] [US3] Extender modelo de reserva (`SaleLevel`, `saleLevel`, `saleLevelLabel`, `baseUnitFactor`, `baseUnits`, `unitPriceCents`, `totalPriceCents`) y validación en `backend/src/modules/reservas/domain/reservation.ts` y `backend/src/modules/reservas/application/ports.ts`
- [x] T020 [US3] Actualizar `CreateReservation`, `PgReservationRepository` (invocando `f04.reserve_stock_level`, incluyendo `saleLevel` en huella de idempotencia y proyectando los nuevos campos en `listOwn`, `findOwn`, `attention`, `history`, `exportHistory`) y `createCustomerReservationsRouter` (`saleLevel` opcional con defecto `'ENVASE'`) en `backend/src/modules/reservas/application/create-reservation.ts`, `backend/src/modules/reservas/infrastructure/reservation-repository.ts` y `backend/src/modules/reservas/presentation/customer-reservations-router.ts`
- [x] T021 [P] [US3] Escribir pruebas de integración, RLS y concurrencia (100 solicitudes paralelas multinivel, inmutabilidad de precio tras cambio posterior, entrega/cancelación/expiración en `unidades_base`, rechazo por mínimo de farmacia, forma no permitida y producto `INACTIVO`) en `backend/tests/reservations/fractional-reservations.rls.test.ts`

### Phase 8: User Story 4 — Búsqueda pública con opciones reales y precio unitario de referencia (P1)

**Goal**: Mostrar solo opciones publicadas con stock suficiente, ordenar por precio unitario de referencia, exponer `/busquedas/ofertas/:pharmacyId/:medicationId/opciones` y actualizar caché Redis a `v4`.  
**Independent Test**: Consultar búsqueda pública con ofertas heterogéneas y un residuo sin stock suficiente; verificar orden por precio unitario de referencia, ausencia de conteos privados y caché Redis `v4`.

- [x] T022 [P] [US4] Extender contratos `PublicOffer` y `PublicSaleOption` (`opcionesVenta`, `precioUnitarioRefCentavos`, `etiquetaUnidadRef`) en `backend/src/modules/busqueda/contracts/public-search.ts` y `backend/src/modules/busqueda/domain/public-offer.ts` (orden `precio_asc`/`precio_desc` por `precioUnitarioRefCentavos`)
- [x] T023 [US4] Actualizar `PgPublicOfferRepository` (usando `f03.search_public_offers_fractional` y `f03.get_public_offer_options`), `SearchPublicOffers` (caché Redis `farmafind:f03:v4:` + `validCached`) y `createPublicSearchRouter` (ruta `GET /busquedas/ofertas/:pharmacyId/:medicationId/opciones`) en `backend/src/modules/busqueda/infrastructure/public-offer-repository.ts`, `backend/src/modules/busqueda/application/search-public-offers.ts` y `backend/src/modules/busqueda/presentation/public-search-router.ts`
- [x] T024 [P] [US4] Escribir pruebas de integración y RLS de búsqueda pública fraccionada (opciones con stock suficiente, ocultamiento de residuo insuficiente, mínimo de farmacia aplicado en proyección, cero conteos de stock privado, filtro de precio según `D-03`, caché `v4` y fallback) en `backend/tests/search/fractional-search.rls.test.ts`

### Phase 9: User Story 5 — Comparación de FarmaIA por precio unitario de referencia (P2)

**Goal**: Ordenar comparaciones de misma presentación por `precioUnitarioRefCentavos` y mostrar opciones reales publicadas sin alterar fichas ni reglas clínicas de Spec 035.  
**Independent Test**: Comparar caja x 100 vs caja x 20 + blíster en FarmaIA y ejecutar las 35 suites de `asistente-ia` sin regresiones.

- [x] T025 [P] [US5] Actualizar `byPrice`, `offerCard` (`opcionesVenta`, `precioUnitarioRefCentavos`, `etiquetaUnidadRef`), `findSamePresentationCheaperOffers` y `ConverseAssistant` (sin tocar `fichas-aprobadas.json`, `clinical-policy.ts` ni `ficha-safety-linter.ts`) en `backend/src/modules/asistente-ia/domain/offer-groups.ts`, `backend/src/modules/asistente-ia/domain/same-presentation.ts`, `backend/src/modules/asistente-ia/domain/conversation-contract.ts` y `backend/src/modules/asistente-ia/application/converse-assistant.ts`
- [x] T026 [P] [US5] Agregar pruebas unitarias de comparación por precio unitario de referencia y opciones reales en `backend/tests/assistant/fractional-comparison.unit.test.ts` y reejecutar toda la regresión de Spec 035

### Phase 10: Frontend integral (`036c`)

- [x] T027 [P] [US1] Actualizar vista de importación (mapeo de 4 columnas opcionales, columna de stock desglosado y visualización clara de avisos no bloqueantes sin frenar el botón de importar) en `frontend/src/inventory/ImportPreview.jsx` y `frontend/src/inventory/DirectPreviewResults.jsx`
- [x] T028 [P] [US2] Actualizar tabla de inventario (desglose `"23 cajas + 7 tabletas"`, precios por nivel, badge si unidad quedó bajo mínimo, filtro «Stock bajo» ajustado a envases equivalentes), formulario de edición manual por nivel/envases+sueltas y control de configuración de mínimo por unidad en `frontend/src/inventory/InventoryTable.jsx`, `frontend/src/inventory/ManualReview.jsx`, `frontend/src/inventory/SaleSettings.jsx` (nuevo) y `frontend/src/inventory/inventory-client.js`
- [x] T029 [P] [US4] Actualizar tarjetas y comparador de búsqueda pública para mostrar únicamente opciones reales publicadas y el precio unitario de referencia rotulado como referencia en `frontend/src/search/OfferCard.jsx`, `frontend/src/search/PublicSearch.jsx`, `frontend/src/search/comparable.js` y `frontend/src/search/search-client.js`
- [x] T030 [P] [US3] Actualizar flujo de reservas del cliente y de farmacia (selector de nivel de venta cargado desde `/busquedas/ofertas/:pharmacyId/:medicationId/opciones`, precio del momento, visualización de nivel/cantidad/total en reservas propias y cola de farmacia) en `frontend/src/reservations/CreateReservation.jsx`, `frontend/src/reservations/OwnReservations.jsx`, `frontend/src/reservations/PharmacyReservations.jsx` y `frontend/src/reservations/reservations-client.js`
- [x] T031 [P] [US5] Actualizar tarjetas de resultados de FarmaIA para mostrar opciones reales publicadas y precio unitario referencial en `frontend/src/assistant/ChatBubble.jsx`
- [x] T032 [P] Escribir pruebas unitarias de componentes React para inventario, importación con avisos, búsqueda, reservas por nivel y FarmaIA en `frontend/tests/inventory/fractional-inventory.test.jsx`, `frontend/tests/search/fractional-search.test.jsx` y `frontend/tests/reservations/fractional-reservations.test.jsx`

### Phase 11: Verificación integral, E2E y aceptación humana

- [x] T033 Ejecutar contratos OpenAPI, `npm run check`, `check:architecture --integrated`, `npm run build` y suite de regresión afectada (inventario, búsqueda, reservas, asistente-ia, frontend) registrando resultados reales en `specs/036-venta-fraccionada/evidence.md`
- [x] T034 Ejecutar E2E Playwright contra copia aislada `3001/5174` con Redis propio (importar con avisos -> editar manual y mínimo -> buscar/comparar -> consultar FarmaIA -> reservar por blíster y tableta -> confirmar y entregar) en `frontend/tests/inventory/fractional-sale.spec.js` (`scripts/f02/run-fractional-e2e.mjs`)
- [x] T035 Actualizar `docs/seguimiento/ESTADO.md` con estado final, evidencias reales y pasos pendientes de despliegue
- [ ] T036 **Aceptación humana de Andre** (NUNCA autoaprobar): revisión funcional en copia de revisión/navegador y veredicto registrado en `specs/036-venta-fraccionada/acceptance.md` antes de cualquier PR/merge a `main` o migración en producción

---

## Dependencies & Execution Order

- **Bloqueo inicial**: `T001` requiere aprobación final de Andre sobre esta revisión de `036a` (5 propuestas SQL incluyendo `f025_020`, regla de despliegue atómico de `036b`, prueba guardia y ensayo con suspensión; `D-01`–`D-05 = A` ya aprobadas el 2026-12-09).
- **Etapa `036b` (unidad mínima atómica de despliegue)**: `T001` -> `T002`/`T003` -> `T004`/`T005` -> (`US1`: `T006`–`T010` incl. `T009b` en paralelo con `US2`: `T011`–`T013`) -> `US6` (`T014`, `T014b`, `T015`, `T016`). Ninguna parte de `036b` puede desplegarse a producción por separado sin incluir `f02/011`, `f04/012`, `f025/020`, todos los escritores/lectores de stock, la prueba guardia `T014b` en verde y el ensayo obligatorio `T015` (incluyendo suspensión con reservas activas).
- **Etapa `036c`**: Depende de `036b` aprobada/verificada -> `T017`/`T018` -> (`US3`: `T019`–`T021`, `US4`: `T022`–`T024`, `US5`: `T025`–`T026` en paralelo) -> Frontend (`T027`–`T032` en paralelo) -> Verificación integral y E2E (`T033`–`T035`) -> Aceptación humana (`T036`).
- **Despliegue a producción**: Únicamente después de completar el ensayo obligatorio `T015`, tener `T014b` y CI en verde, y contar con autorización aparte de Andre (con `pg_dump` previo).
