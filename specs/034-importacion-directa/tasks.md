# Tasks: Importación directa al inventario (Spec 034)

**Input**: Design documents from `specs/034-importacion-directa/`  
**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/direct-import.openapi.yaml`

> **ESTADO**: Incremento `034a` (`T001`–`T014`) **ACEPTADO** e incremento `034b` (`T015`–`T029`), enmienda `v3.0.0` y ambos SQL **APROBADOS** por Andre el 2026-12-08. Implementación y pruebas locales completadas; despliegue a producción pendiente de autorización aparte.

## Bloque A — Incremento 034a (Lectura XLSX normalizada, detección inteligente y ayuda opcional Gemini)

> **Sin cambios en base de datos ni enmienda constitucional.**

### Phase 1: Setup y fixture sintético (034a)

- [x] T001 Crear generador de fixture sintético equivalente a `FAR001` (2 hojas `Medicamentos` con 1 000 filas en tabla de Excel y `Información`, prefijo XML `x:`, relación absoluta `/xl/tables/table1.xml`, las 10 columnas y caso opcional con fórmula cacheada) en `backend/tests/inventory/helpers/synthetic-far001.ts`
- [x] T002 [P] Agregar configuración de entorno independiente para consejero IA de importación (`FARMAFIND_IMPORT_AI_ADVISOR=mock|gemini`, `FARMAFIND_IMPORT_AI_DAILY_CALL_LIMIT=50` en Redis separado del asistente) en `backend/src/shared/external-services/config.ts` y `backend/src/shared/external-services/daily-quota.ts`

### Phase 2: User Story 1 — Lectura robusta de `.xlsx` y fórmulas cacheadas (P1)

- [x] T003 [US1] Implementar normalizador OOXML en memoria usando `node:zlib` (retira prefijo `x:` en SpreadsheetML y resuelve rutas absolutas `/...` en `.rels`, con verificación estricta de límites ZIP/descompresión) en `backend/src/modules/inventario/infrastructure/xlsx-normalizer.ts`
- [x] T004 [US1] Integrar `normalizeXlsxPackage` y lectura de `result` guardado en celdas de fórmula (sin evaluar fórmulas; señala incidencia si falta `result`) preservando `checkZip`, límites de 5 MB/50 MB/5 000 filas/50 cols/20 hojas y rechazo de macros/vínculos externos en `backend/src/modules/inventario/infrastructure/file-parser.ts`
- [x] T005 [P] [US1] Agregar pruebas unitarias para `FAR001` sintético, fórmulas con/sin valor guardado, `farma.xlsx`, `.csv` UTF-8, zip bombs, macros `vbaProject` y `externalLinks` en `backend/tests/inventory/xlsx-normalizer.unit.test.ts`

### Phase 3: User Story 2 — Detección determinista y limpieza automática (P1)

- [x] T006 [US2] Actualizar `REQUIRED_DETECTABLE_FIELDS` (`nombre`, `precioReferencial`, `cantidadFisica`) y `OPTIONAL_DETECTABLE_FIELDS` (incluyendo `unidadesPorEnvase`, `moneda`, `concentracion`, `presentacion`, `clasificacion`), reglas de prioridad (`Stock` > `Unidades por envase`, `Principio activo` -> `nombre` si falta nombre, `Precio envase (PEN)`, `Moneda` excluida de producto) en `backend/src/modules/inventario/domain/column-detector.ts`
- [x] T007 [US2] Implementar limpieza automática de precios (`"S/ 10,50"`, `"10.5 PEN"`, redondeo a 2 decimales), validación de moneda `PEN`, clasificación por defecto `"No especificada"`, y composición determinista de `presentacion` desde `unidadesPorEnvase` (`<forma o envase> x <unidades>`) cuando falte columna `presentacion` en `backend/src/modules/inventario/domain/importacion.ts` y `backend/src/modules/medicamentos/domain/medicamento.ts`
- [x] T008 [US2] Ajustar selección de hojas/encabezados al mínimo de 3 campos obligatorios y propagación de columnas opcionales en `backend/src/modules/inventario/application/inspect-import.ts` y `backend/src/modules/inventario/presentation/import-router.ts`
- [x] T009 [US2] Mostrar resumen claro de mapeo de columnas detectadas con edición previa y reutilización de perfiles compatibles antes de previsualizar en `frontend/src/inventory/ImportPreview.jsx`
- [x] T010 [P] [US2] Agregar pruebas unitarias de detección y limpieza (FAR001 sintético con 1 000 identidades únicas, archivo mínimo de 3 columnas, `farma.xlsx`, CSV, monedas no PEN y precios mixtos) en `backend/tests/inventory/column-detector-034.unit.test.ts`

### Phase 4: User Story 3 — Ayuda opcional de Gemini bajo puerto propio (P2)

- [x] T011 [P] [US3] Definir puerto `ColumnMappingAdvisorPort` y validador/sanitizador puro (máx. 5 muestras <= 40 chars, solo encabezado en precio/cantidad/moneda/farmacia/código/contacto/persona, bloqueo de PII y validación estricta contra encabezados reales) en `backend/src/modules/inventario/domain/column-advisor.ts` y `backend/src/modules/inventario/application/ports.ts`
- [x] T012 [US3] Implementar adaptador `GeminiColumnAdvisor` (puerto independiente, timeout acotado, cuotas diarias Redis en `RedisDailyQuotaStore` bajo `import_ai` con tope 50/día fail-closed, respaldo determinista y modo `mock` por defecto) en `backend/src/modules/inventario/infrastructure/gemini-column-advisor.ts`
- [x] T013 [US3] Integrar llamada condicional al consejero únicamente ante ambigüedad determinista en `backend/src/modules/inventario/application/inspect-import.ts` y `backend/src/identity-app.ts`
- [x] T014 [P] [US3] Agregar pruebas unitarias de Gemini con transporte simulado (respuesta válida, respuesta inválida descartada, caída/timeout, cuota Redis agotada y verificación de ausencia de muestras sensibles/PII) en `backend/tests/inventory/gemini-column-advisor.unit.test.ts`

**Checkpoint `034a`**: Compilación TS, `check:architecture`, pruebas unitarias `034a` y regresión `farma.xlsx`/CSV en verde antes de pasar a `034b`.

---

## Bloque B — Incremento 034b (Enmienda v3.0.0, SQL, carga directa y panel del administrador)

> **PUERTA BLOQUEANTE**: Solo iniciar tras aprobación expresa de Andre de: (1) `propuesta-enmienda-constitution.md` (v3.0.0) y (2) ambas propuestas SQL con sus SHA-256 LF.

### Phase 5: Gobernanza y migraciones aprobadas (034b)

- [x] T015 Aplicar enmienda v3.0.0 aprobada en `.specify/memory/constitution.md`
- [x] T016 Copiar literalmente las propuestas SQL aprobadas a `backend/migrations/f02/010_direct_import.sql` (SHA-256 `9303C5A774C59254F09702F6F4EBFE7D9EB7B16CCB92E118D99F3A9495AC0820`) y `backend/migrations/f04/011_reserve_active_medication.sql` (SHA-256 `7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E`) y registrarlas en `scripts/db/migrate-all.mjs` y `backend/src/modules/inventario/infrastructure/migrate.ts`

### Phase 6: User Story 4 — Carga directa al inventario sin aprobación previa (P1)

- [x] T017 [US4] Implementar lógica pura de clasificación directa (`NUEVO`, `SE_ACTUALIZARA`, `SIN_CAMBIOS`, `EXCLUIDA`, `"Por completar"`, conflicto de reservas y tope 1 000 nuevos/lote) en `backend/src/modules/inventario/domain/direct-import.ts`
- [x] T018 [US4] Implementar caso de uso `DirectImportUseCase` (vista previa solo lectura + ejecución atómica con `Idempotency-Key`, confirmación de exclusiones, preservación de no incluidos y de conflictos de reserva, movimientos con responsable e invalidación Redis post-commit) en `backend/src/modules/inventario/application/direct-import.ts`
- [x] T019 [US4] Implementar repositorio PostgreSQL bajo RLS (validando `f02.can_direct_import`, `f02.resolve_direct_import_catalog`, actualización de `f02.inventario`/`f02.movimiento` y persistencia de conteos en `f02.importacion`) en `backend/src/modules/inventario/infrastructure/direct-import-repository.ts` y `backend/src/modules/inventario/infrastructure/tenant-unit-of-work.ts`
- [x] T020 [US4] Exponer endpoints `POST .../importaciones/directa/vista-previa` y `POST .../importaciones/directa/ejecutar` (y validar que propuestas F02.2 históricas sigan legibles como historial) en `backend/src/modules/inventario/presentation/import-router.ts`
- [x] T021 [P] [US4] Implementar vista previa de 4 estados, diálogo de confirmación de exclusiones, botón único `"Importar al inventario"`, manejo de `Idempotency-Key` e indicador `"Por completar"` en `frontend/src/inventory/ImportPreview.jsx`, `frontend/src/inventory/DirectPreviewResults.jsx`, `frontend/src/inventory/ExclusionConfirm.jsx`, `frontend/src/inventory/InventoryTable.jsx` e `frontend/src/inventory/inventory-client.js`

### Phase 7: User Story 5 — Panel del administrador y desactivación de productos (P2)

- [x] T022 [US5] Implementar casos de uso `AdminCatalogImports` (listado sin precios ni stock + desactivación con invalidación de caché Redis) y repositorio PostgreSQL (`f02.list_admin_imports`, `f02.deactivate_catalog_product`) en `backend/src/modules/inventario/application/admin-catalog-imports.ts` y `backend/src/modules/inventario/infrastructure/admin-imports-repository.ts`
- [x] T023 [US5] Exponer `GET /api/v1/plataforma/catalogo/importaciones` y `POST /api/v1/plataforma/catalogo/medicamentos/:medicamentoId/desactivar` con CSRF y errores de acceso en `backend/src/modules/inventario/presentation/admin-imports-router.ts` y `backend/src/identity-app.ts`
- [x] T024 [P] [US5] Agregar vista de importaciones de farmacias (con productos nuevos y sin precios/stock) y acción `"Desactivar producto"` con motivo en `frontend/src/inventory/CatalogReview.jsx` y `frontend/src/inventory/catalog-proposals-client.js`

### Phase 8: Pruebas integrales en bases efímeras, E2E y cierre (034b)

- [x] T025 [P] Pruebas de integración PostgreSQL RLS e idempotencia en base efímera: `DUEÑO`, `ADMINISTRADOR` autorizado y `TRABAJADOR` autorizado importan; trabajador/administrador sin `inventory.import.confirm` y dueño de otra farmacia rechazados; trabajador con solo `inventory.import.confirm` NO puede leer ni escribir inventario por otros endpoints (`GET /inventario`, `GET /inventario/resumen`, `PUT /inventario/:id`, `GET /movimientos`); reintento sin duplicados; >1 000 nuevos rechazado; conflicto de reservas intacto; autocompletado de `"Por completar"`; búsqueda pública oculta/muestra según `principio_activo` y `estado` en `backend/tests/inventory/direct-import.rls.test.ts`
- [x] T026 [P] Pruebas de integración del panel administrador y bloqueo de reservas en producto desactivado (`f04.reserve_stock` rechaza reserva nueva, listado excluye precios/stock, reimportación no reactiva producto desactivado) en `backend/tests/inventory/direct-import.rls.test.ts`
- [x] T027 [P] Pruebas unitarias frontend de vista previa directa, confirmación de exclusiones y panel admin en `frontend/tests/inventory/direct-import-034b.test.jsx`
- [ ] T028 Ejecutar verificación de migrador único (`migrate-all.mjs --env=test`) + Gate 6 + regresión afectada + E2E Playwright contra copia aislada `3001/5174` con Redis propio (`scripts/copy/start-copy.mjs`) y registrar evidencia en `specs/034-importacion-directa/evidence.md`
- [ ] T029 Actualizar `docs/seguimiento/ESTADO.md` y entregar a Andre para aceptación humana (`acceptance.md`), PR con merge commit a `main` y despliegue según `AGENTS.md` (solo con autorización expresa)
