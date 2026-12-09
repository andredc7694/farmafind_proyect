# Research & Architectural Decisions: Spec 036 — Venta por envase, fracción y unidad

**Date**: 2026-12-09  
**Branch**: `feat/036-venta-fraccionada`  
**Codebase Baseline**: `main` at `567ff14` (77 approved SQL migrations, Constitution v3.1.0)

---

## 1. Hallazgos críticos de la auditoría del código real

La lectura directa del código vigente reveló seis acoplamientos clave que guían el diseño de Spec 036:

1. **Orden estricto del migrador único (`scripts/db/migrate-all.mjs`)**:
   - `SCHEMA_ORDER = ['f01', 'f02', 'f03', 'f04', 'f05', 'f07', 'f025']`.
   - Cada esquema ejecuta sus migraciones pendientes dentro de su propia transacción `BEGIN ... COMMIT`.
   - En una base vacía (CI y pruebas efímeras), **`f02` se aplica antes de que existan `f03` y `f04`**. Por lo tanto, una migración en `f02` jamás debe referenciar tablas de `f04` ni asumir que `f04.reserva` existe; en cambio, **`f04` se aplica después de `f02` y `f03`**, por lo que `f04/012` sí tiene visibilidad garantizada de `f02.medicamento`, `f02.inventario` y `f04.reserva` en una sola transacción atómica.
2. **Trigger `reserva_guard` en `f04.reserva` (`backend/migrations/f04/001_reservations.sql`)**:
   - `f04.guard_reservation_update()` lanza `RAISE EXCEPTION 'estado terminal'` ante cualquier `UPDATE` sobre filas en estado `ENTREGADA`, `CANCELADA` o `EXPIRADA`.
   - La migración de datos `f04/012` debe contemplar explícitamente ese trigger al hacer backfill de `factor_unidades_base`, `unidades_base` y `etiqueta_nivel` sobre reservas existentes, y luego actualizar `guard_reservation_update()` para blindar también la inmutabilidad de las columnas nuevas.
3. **Worker de expiración (`backend/src/modules/reservas/infrastructure/expiration-worker.ts`)**:
   - Actualmente libera `cantidad_comprometida = cantidad_comprometida - row.cantidad` leyendo `f04.reserva.cantidad`.
   - Con stock en unidades base, el worker DEBE leer y liberar `row.unidades_base` (no `row.cantidad`). De lo contrario, al expirar una reserva de 1 caja x 100, solo liberaría 1 unidad base y dejaría 99 unidades bloqueadas permanentemente.
4. **Sinónimos heredados en el detector de columnas (`backend/src/modules/inventario/domain/column-detector.ts`)**:
   - Línea 31 incluye `['precio unitario', 1]` dentro de `precioReferencial`.
   - Línea 43 incluye `['unidades blister', 0.95]` dentro de `unidadesPorEnvase`.
   - Al añadir `unidadesPorFraccion`, `precioFraccion`, `precioUnidad` y `unidadesSueltas`:
     - `unidades blister` / `unidades por fraccion` / `unidades tira` deben migrar a `unidadesPorFraccion`.
     - `precio unitario` debe asignarse a `precioUnidad` cuando coexista una columna de precio de envase (`precio envase`, `precio caja`, `precio`, `pvp`), pero conservarse como respaldo para `precioReferencial` en archivos heredados con una única columna de precio (compatibilidad con pruebas F02.1/034).
   - En `column-advisor.ts`, `HEADER_ONLY_KEYWORDS` ya cubre `precio`, `unidades`, `stock`, `cantidad`, y deberá incluir explícitamente `blister`, `tira`, `fraccion`, `suelta`, `sueltas` para garantizar 0 muestras en las nuevas columnas si el consejero opcional estuviera activo.
5. **Proyección pública F03 y reemplazo de coordenadas en F07 (`f03/004` + `f07/011`)**:
   - `f03_projection_owner` tiene permisos `GRANT SELECT` a nivel de columna sobre `f02.inventario` y `f02.medicamento`. Toda columna nueva en `f02.inventario` y la nueva tabla `f02.configuracion_venta_farmacia` requieren `GRANT SELECT` explícito (y política RLS de solo lectura) para `f03_projection_owner`.
   - Igual que en F02.2 (`f03/004` + `f07/011`), las coordenadas verificadas se agregan en una migración `f07` aditiva (`f07/013`) que reemplaza únicamente la nueva función `f03.search_public_offers_fractional`, sin editar migraciones aprobadas ni alterar funciones históricas.
6. **Caché Redis F03 (`backend/src/modules/busqueda/application/search-public-offers.ts`)**:
   - `validCached()` valida claves exactas de `PublicOffer` y usa el prefijo `farmafind:f03:v3:`.
   - En `036c` se subirá a `farmafind:f03:v4:` validando los nuevos campos (`opcionesVenta`, `precioUnitarioRefCentavos`, `etiquetaUnidadRef`) para evitar colisiones con entradas previas en caché.
7. **Suspensión de farmacias F02.5 (`backend/migrations/f025/019_pharmacy_suspension.sql`)**:
   - `f025.suspend_pharmacy` (líneas 310–324) cancela reservas `PENDIENTE`/`CONFIRMADA` restando `v_res.cantidad` (envases) de `f02.inventario.cantidad_comprometida`, y `f025_suspension_executor` solo posee `GRANT SELECT` por columna sobre `f04.reserva` sin `unidades_base`.
   - Además, `f025/019` redefine `f04.guard_reservation_update()` (líneas 43–72) añadiendo `OR current_user = 'f025_suspension_executor'` y sin los 6 campos inmutables de `036`. Como `f025` se aplica **después** de `f04`, en bases vacías `f025/019` sobrescribiría la versión de `f04/012`, y en producción `f04/012` sin `f025_suspension_executor` rompería la suspensión.
   - **Solución**: incluir `OR current_user = 'f025_suspension_executor'` en `f04/012` **y** agregar `f025/020_fractional_suspension.sql` (migración de producción, no `*_test.sql`) que otorga `GRANT SELECT (unidades_base)` a `f025_suspension_executor`, actualiza `f025.suspend_pharmacy` a `v_res.unidades_base` y reafirma `f04.guard_reservation_update()`.
8. **Importación por conciliación F02.1/F02.2 (`importacion.ts`, `preview-import.ts`, `import-repository.ts`, `confirm-import.ts`) y `replaceLegacy` (`inventory-repository.ts`)**:
   - `ConfirmImport.confirm()` aplica cada fila confirmada leyendo `f02.importacion_fila.cantidad_fisica` y llamando a `inventory.review(...)`. Si no se convierte a unidades base junto con la importación directa, cualquier archivo confirmado por la vía de conciliación sobrescribiría `cantidad_fisica` con envases crudos.
   - Se extienden `f02.importacion_fila` (4 columnas opcionales en `f02/011`), `reconcileImportRows`, `PgImportRepository`, `ConfirmImport` y `replaceLegacy` (movimiento en escala `'BASE'`) para que **el 100 % de los escritores de stock** salgan unificados en `036b`.

---

## 2. Decisiones técnicas (Phase 0)

### Decisión R-01 — Ubicación de `unidades_por_envase` en el modelo de datos
- **Decision**: Almacenar `unidades_por_envase integer NOT NULL DEFAULT 1` en `f02.inventario` (inicializado desde la columna Excel `unidadesPorEnvase` o deducido de `f02.medicamento.presentacion` solo para formas fraccionables; `1` para formas solo envase).
- **Rationale**:
  - `f01_runtime` solo tiene `SELECT` sobre `f02.medicamento` (nunca `UPDATE`). Guardar `unidades_por_envase` en `f02.inventario` permite que cada farmacia edite manualmente sus datos en la pantalla de inventario sin otorgar escritura sobre el catálogo compartido ni romper RLS.
  - `f04.reserve_stock_level` obtiene `unidades_por_envase`, `unidades_por_fraccion`, precios y stock bajo un único bloqueo `SELECT ... FROM f02.inventario FOR UPDATE`.
  - Cambiar `unidades_por_envase` en edición manual nunca rompe reservas abiertas porque cada reserva guarda inmutablemente sus `unidades_base` comprometidas.
- **Alternatives considered**:
  - *Guardar `unidades_por_envase` solo en `f02.medicamento`*: impediría edición manual en inventario sin abrir escritura al catálogo compartido o rompería productos históricos cuya `presentacion` no indica cantidad.

### Decisión R-02 — Conversión atómica de datos existentes en `f04/012` (y DDL en `f02/011`)
- **Decision**: Mantener `f02/011_fractional_inventory.sql` estrictamente aditiva/DDL (columnas nuevas con defaults seguros, tabla `f02.configuracion_venta_farmacia`, funciones puras `f02.deduce_pack_units` y `f02.envase_label_for_form`), y ejecutar la **conversión atómica de datos existentes** de `f02.inventario` + `f04.reserva` + **aserciones de verificación** dentro de la única transacción de `f04/012_fractional_reservations.sql`.
- **Rationale**:
  - Resuelve el orden `f02 -> f03 -> f04` del migrador: en bases vacías (`f02`-only tests o CI), `f02/011` funciona sin requerir que exista `f04`; en bases existentes con datos (producción o copia efímera), `f04/012` convierte inventario y reservas juntas en **una sola transacción PostgreSQL**. Si cualquier aserción falla, `ROLLBACK` revierte tanto inventario como reservas sin dejar descalce entre esquemas.
  - Protege contra el caso de que `f02/011` hiciera `COMMIT` y un error posterior en `f04/012` dejara `f02.inventario` en unidades base mientras `f04.reserva` seguía en envases.
- **Alternatives considered**:
  - *Convertir `f02.inventario` en `f02/011` y `f04.reserva` en `f04/012`*: crearía dos transacciones separadas; si `f04/012` fallara, `f02.inventario` ya habría quedado convertido en producción.
  - *Script manual fuera de `migrate-all.mjs`*: rompe la reproducibilidad del migrador único con bloqueo advisory lock y manifiesto cerrado SHA-256.

### Decisión R-03 — Deducción segura de `unidades_por_envase` desde `presentacion` (paridad TS/SQL)
- **Decision**: Implementar la función determinista `f02.deduce_pack_units(presentacion text, forma text)` en SQL y su par exacto `deducePackUnits(presentacion, forma)` en TypeScript, validados por una prueba de paridad TS/SQL obligatoria (mismo patrón que `f03.normalize_search_text`).
- **Reglas exactas**:
  1. Si `forma` NO pertenece al conjunto divisible `('tableta', 'capsula', 'inyectable', 'sobre', 'parche', 'supositorio', 'ovulo')`, devolver inmediatamente **`1`** (nunca extraer `120` de `"frasco x 120 ml"` en un jarabe).
  2. Normalizar a minúsculas sin tildes y buscar patrones `(?:^|[\s(])(?:x|×|por)\s*([1-9][0-9]{0,4})\s*([a-z%µ]*)`.
  3. Descartar toda coincidencia cuya unidad contigua sea una magnitud de masa, volumen, longitud o tiempo (`mg`, `g`, `gr`, `kg`, `mcg`, `ug`, `µg`, `ml`, `l`, `lt`, `cc`, `ui`, `iu`, `%`, `meq`, `cm`, `mm`, `h`, `hr`, `hrs`).
  4. Si quedan coincidencias válidas (p. ej. `"caja x 6 ampollas x 2 ml"` -> solo `6`; `"tableta x 100"` -> `100`; `"caja x 10 blister x 10"` -> si hay dos factores explícitos de conteo `10` y `10` sin unidad de medida y producto $\le 100000$, se puede tomar el producto o el primer conteo de envase — se define regla determinista documentada: si hay patrón `<m> blister(s)/tira(s) x <n>`, `m * n`; si no, el primer entero válido $\in [1, 100000]$). Si no hay coincidencia válida, devolver **`1`**.
- **Rationale**: Evita falsos positivos con concentraciones (`500 mg`, `120 ml`, `2 ml`) que arruinarían la conversión de producción.

### Decisión R-04 — Precisión del «precio unitario de referencia»
- **Decision**: Calcular `precio_unitario_ref_centavos` como `numeric(14,2)` en céntimos (equivalente a 4 decimales en soles, p. ej. `12.50` céntimos = `S/ 0.1250`), tomando el mínimo entre las opciones publicadas con stock suficiente de la oferta:
  - Envase (si `disponible >= unidades_por_envase`): `ROUND(precio_centavos::numeric / unidades_por_envase, 2)`
  - Fracción (si habilitada y `disponible >= unidades_por_fraccion`): `ROUND(precio_fraccion_centavos::numeric / unidades_por_fraccion, 2)`
  - Unidad (si habilitada, cumple mínimo y `disponible >= 1`): `precio_unidad_centavos::numeric`
- **Rationale**: Evita empates falsos al ordenar cajas grandes (p. ej. `S/ 12.00 / 100 = S/ 0.12` vs `S/ 12.50 / 100 = S/ 0.125`) manteniendo aritmética exacta en PostgreSQL y sin inventar precios de venta. En la interfaz se muestra claramente como `"Ref. S/ 0.13 / tableta"` (o 2–3 decimales cuando sea menor a `S/ 1.00`, siempre con la etiqueta `"referencial"`).

### Decisión R-05 — Compatibilidad de `f04.reserve_stock` y endpoint de opciones reservables
- **Decision**:
  1. Crear `f04.reserve_stock_level(p_actor, p_pharmacy, p_medication, p_quantity, p_sale_level, p_response_expires, p_correlation)` (7 argumentos, `SECURITY DEFINER`, owner `f04_stock_executor`) y actualizar la firma histórica de 6 argumentos `f04.reserve_stock(...)` para delegar directamente a `f04.reserve_stock_level(..., 'ENVASE', ...)`.
  2. Crear la función de solo lectura `f03.get_public_offer_options(p_farmacia_id, p_medicamento_id)` (owner `f03_projection_owner`) expuesta en `GET /busquedas/ofertas/:pharmacyId/:medicationId/opciones` para que `/reservations` cargue las opciones publicadas con stock suficiente y sus precios reales sin exponer jamás conteos de stock privado.
- **Rationale**: Cero ruptura con pruebas existentes de F04 (que invocan 6 args) y cero fugas de stock privado hacia clientes no pertenecientes a la farmacia.

### Decisión R-06 — Histórico de movimientos (`f02.movimiento`)
- **Decision**: No reescribir filas históricas de `f02.movimiento`. Añadir las columnas aditivas `escala_cantidad text NOT NULL DEFAULT 'ENVASE' CHECK (escala_cantidad IN ('ENVASE','BASE'))` y `unidades_por_envase integer` (nullable en históricos, poblada en movimientos nuevos).
- **Rationale**: `f02.movimiento` es una bitácora append-only (sin `UPDATE` para `f01_runtime`). Etiquetar los movimientos nuevos con `escala_cantidad = 'BASE'` y `unidades_por_envase` preserva la integridad forense del historial y permite mostrar ambos formatos con claridad en la UI.

### Decisión R-07 — Cumplimiento Gate 6 y aislamiento de administración
- **Decision**:
  - Todas las funciones `SECURITY DEFINER` nuevas y actualizadas conservan owners internos `NOLOGIN NOSUPERUSER NOBYPASSRLS` (`f01_policy_owner`, `f03_projection_owner`, `f04_stock_executor`), `SET search_path = pg_catalog, ...` y `REVOKE ALL FROM PUBLIC`.
  - El rol `f022_catalog` (usado por `f02.list_admin_imports` para el administrador de plataforma) NO recibe ningún permiso sobre `f02.inventario`, `f02.movimiento` ni `f02.configuracion_venta_farmacia`.
  - No se crea ningún proveedor de IA nuevo ni recurso AWS: costo incremental **US\$0**.
