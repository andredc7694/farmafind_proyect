# Tasks: Spec 036 — Venta por envase, fracción y unidad

**Input**: Design documents from `specs/036-venta-fraccionada/` (`spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/`, `sql/`, `quickstart.md`)  
**Prerequisites**: Aprobación expresa de Andre sobre `spec.md`, `plan.md`, `tasks.md`, decisiones `D-01`–`D-05`, propuestas SQL (`sql/`) y enmienda constitucional opcional (`v3.2.0`) **antes** de iniciar cualquier tarea de código.  
**Status**: Pendiente de aprobación (Etapa `036a` documental; ninguna tarea marcada aún).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Puede ejecutarse en paralelo (archivos distintos, sin dependencia en curso).
- **[Story]**: Historia de usuario asociada (`US1`–`US6`).

---

## ETAPA `036b` — Importación, inventario, configuración de mínimo y migración de datos

### Phase 1: Gobernanza y base de datos (`036b`)

- [ ] T001 Registrar aprobación de Andre (alcance, `D-01`–`D-05`, hashes SQL y decisión sobre enmienda `v3.2.0`) en `specs/036-venta-fraccionada/approval.md` y, si `D-05=A`, actualizar `.specify/memory/constitution.md` a `v3.2.0`
- [ ] T002 Copiar literalmente las propuestas aprobadas `specs/036-venta-fraccionada/sql/f02_011_fractional_inventory.sql` a `backend/migrations/f02/011_fractional_inventory.sql` y `specs/036-venta-fraccionada/sql/f04_012_fractional_reservations.sql` a `backend/migrations/f04/012_fractional_reservations.sql`, verificando SHA-256 sobre LF idéntico
- [ ] T003 Registrar `f02/011_fractional_inventory.sql` y `f04/012_fractional_reservations.sql` con sus SHA-256 en `scripts/db/migrate-all.mjs`, `backend/src/modules/inventario/infrastructure/migrate.ts` y `tests/bootstrap/migrate-all.test.mjs`

### Phase 2: Reglas puras de dominio compartidas (Bloqueante para `036b` y `036c`)

- [ ] T004 [P] Implementar matriz normativa de 16 formas + forma vacía, etiquetas singular/plural, validación de niveles permitidos, `deducePackUnits` (paridad exacta con SQL `f02.deduce_pack_units`), formateo `"X cajas + Y tabletas"` y cálculo de `precioUnitarioRefCentavos` (4 decimales en soles / `numeric(14,2)` en céntimos, nunca inventando precios de venta) en `backend/src/modules/medicamentos/contracts/fractional-rules.ts`
- [ ] T005 [P] Escribir pruebas unitarias de dominio y paridad TS/SQL (≥30 casos borde: `tableta x 100`, `caja x 6 ampollas x 2 ml`, `jarabe x 120 ml`, `crema 30 g`, forma vacía, plurales y avisos) en `backend/tests/inventario/fractional-rules.unit.test.ts`

### Phase 3: User Story 1 — Importación Excel con columnas opcionales, sinónimos y avisos no bloqueantes (P1)

**Goal**: Detectar sinónimos de las 4 columnas nuevas sin romper `FAR001`, validar avisos no bloqueantes y aplicar el mínimo por unidad de la farmacia al previsualizar e importar.  
**Independent Test**: Subir `FAR001` sintético (solo envase) y Excel con sinónimos y casos de aviso; verificar mapeo, vista previa sin escrituras, avisos exactos y carga atómica.

- [ ] T006 [P] [US1] Ampliar `OPTIONAL_DETECTABLE_FIELDS` (`unidadesPorFraccion`, `precioFraccion`, `precioUnidad`, `unidadesSueltas`) y sinónimos (`precio blíster`, `precio tira`, `precio x unidad`, `tableta suelta`, `unidades por blíster`, `unidades sueltas`, conservando respaldo `"Precio unitario"` cuando no existe otra columna de envase) en `backend/src/modules/inventario/domain/column-detector.ts` y `backend/src/modules/inventario/domain/importacion.ts`
- [ ] T007 [P] [US1] Asegurar política solo-encabezado (`0` muestras) para las nuevas columnas sensibles (`blister`, `tira`, `fraccion`, `suelta`, `sueltas`, `precio`, `unidades`) en `backend/src/modules/inventario/domain/column-advisor.ts`
- [ ] T008 [US1] Extender `classifyDirectImportRows` para calcular `unidadesPorEnvase`, convertir `stockEnvases * unidadesPorEnvase + unidadesSueltas` a unidades base, evaluar los 5 avisos no bloqueantes (`PRECIO_UNIDAD_BAJO_MINIMO`, `FRACCION_MAS_CARA_QUE_UNIDAD`, `ENVASE_MAS_CARO_QUE_FRACCION`, `FRACCION_UNIDADES_INVALIDAS`, `NIVEL_NO_APLICA_FORMA`/`FRACCION_INCOMPLETA`), ignorar fracción/unidad donde no aplique y detectar `CONFLICTO_RESERVA` en unidades base en `backend/src/modules/inventario/domain/direct-import.ts`
- [ ] T009 [US1] Extender `DirectImportUseCase`, `PgDirectImportRepository` y `createImportRouter` para cargar el mínimo vigente de la farmacia, aceptar los 4 campos opcionales en `mapeo`, persistir `unidades_por_envase`, `unidades_por_fraccion`, `precio_fraccion_centavos`, `precio_unidad_centavos`, movimientos en escala `'BASE'` y devolver avisos no bloqueantes en `backend/src/modules/inventario/application/direct-import.ts`, `backend/src/modules/inventario/infrastructure/direct-import-repository.ts` y `backend/src/modules/inventario/presentation/import-router.ts`
- [ ] T010 [P] [US1] Agregar pruebas unitarias de detector de sinónimos, compatibilidad `FAR001`, avisos no bloqueantes y privacidad del consejero en `backend/tests/inventario/fractional-import.unit.test.ts`

### Phase 4: User Story 2 — Stock en unidad base, edición manual y mínimo por farmacia (P1)

**Goal**: Exponer inventario desglosado, habilitar edición manual completa con los mismos niveles/avisos y permitir configurar el mínimo por unidad de la farmacia con aislamiento RLS.  
**Independent Test**: Editar manualmente envases + sueltas y precios por nivel, validar rechazo ante conflicto de reserva y probar aislamiento RLS de `configuracion_venta_farmacia` entre dos farmacias y frente al admin.

- [ ] T011 [P] [US2] Extender `InventoryState`/`reviewInventory` en `backend/src/modules/inventario/domain/inventario.ts` y `ManualInventory`/`PgInventoryRepository` en `backend/src/modules/inventario/application/manual-review.ts` y `backend/src/modules/inventario/infrastructure/inventory-repository.ts` para listar desglose legible (`stockFisicoTexto`, `stockDisponibleTexto`, `unidadPublicada`), aceptar edición manual por envases + sueltas + niveles y registrar movimientos en escala `'BASE'`
- [ ] T012 [P] [US2] Implementar caso de uso y repositorio para `GET/PUT /farmacias/:pharmacyId/inventario/configuracion-venta` (defecto `250` céntimos, rango `0..10000000`, validación de rol según `D-01`, invalidación de caché post-commit) en `backend/src/modules/inventario/application/sale-settings.ts`, `backend/src/modules/inventario/infrastructure/inventory-repository.ts` y `backend/src/modules/inventario/presentation/inventory-router.ts`
- [ ] T013 [US2] Actualizar `PgExpirationWorker` para liberar `unidades_base` (en lugar de `cantidad`) en `backend/src/modules/reservas/infrastructure/expiration-worker.ts` y verificar coherencia con `f04/012`

### Phase 5: User Story 6 — Verificación de migración de datos y pruebas RLS/regresión `036b` (P1)

**Goal**: Comprobar integridad de migración sobre datos existentes (incluyendo copia de producción en base efímera), RLS y cero regresiones de Spec 034.  
**Independent Test**: Ejecutar migración en base efímera con inventario + reservas abiertas previas y confirmar `0` diferencias en físico, comprometido y disponible.

- [ ] T014 [US6] Escribir suite de integración y RLS en PostgreSQL efímero cubriendo: conversión de datos existentes (`f02/011` + `f04/012`) con verificación matemática exacta, importación directa fraccionada, edición manual, conflicto de reserva en unidades base, RLS de `configuracion_venta_farmacia` (entre farmacias y matriz de roles `D-01`), aislamiento del admin (`list_admin_imports` sin precios/mínimo/stock) y paridad TS/SQL de `f02.deduce_pack_units` en `backend/tests/inventario/fractional-inventory.rls.test.ts`
- [ ] T015 [US6] Ejecutar ensayo de migración de datos sobre copia de producción en base efímera aislada siguiendo `specs/036-venta-fraccionada/quickstart.md` (sin tocar producción ni DEMO) y registrar conteos agregados y verificación Gate 6 = `0` en `specs/036-venta-fraccionada/evidence.md`
- [ ] T016 Ejecutar regresión completa de Spec 034 (`direct-import.unit.test.ts`, `direct-import.rls.test.ts`, `column-detector.unit.test.ts`, `migrate-all.test.mjs`, `tsc --noEmit`, `check:architecture --integrated`) y cerrar checkpoint de `036b`

---

## ETAPA `036c` — Reservas por nivel, búsqueda pública, FarmaIA y frontend

### Phase 6: Migraciones públicas `f03/005` y `f07/013` (`036c`)

- [ ] T017 Copiar literalmente las propuestas aprobadas `specs/036-venta-fraccionada/sql/f03_005_public_search_fractional.sql` a `backend/migrations/f03/005_public_search_fractional.sql` y `specs/036-venta-fraccionada/sql/f07_013_search_fractional_location.sql` a `backend/migrations/f07/013_search_fractional_location.sql`, verificando SHA-256 sobre LF idéntico
- [ ] T018 Registrar `f03/005` y `f07/013` con sus SHA-256 en `scripts/db/migrate-all.mjs`, `backend/src/modules/busqueda/infrastructure/migrate.ts` y `tests/bootstrap/migrate-all.test.mjs`

### Phase 7: User Story 3 — Reservas por nivel y cantidad con descuento en unidades base (P1)

**Goal**: Permitir elegir `ENVASE`, `FRACCION` o `UNIDAD` al reservar, comprometiendo `unidades_base` y conservando el precio inmutable del momento.  
**Independent Test**: 100 solicitudes concurrentes multinivel sobre stock limitado -> 0 sobreasignación; entrega, cancelación y expiración exactas; rechazo de niveles no publicados o productos inactivos.

- [ ] T019 [P] [US3] Extender modelo de reserva (`SaleLevel`, `saleLevel`, `saleLevelLabel`, `baseUnitFactor`, `baseUnits`, `unitPriceCents`, `totalPriceCents`) y validación en `backend/src/modules/reservas/domain/reservation.ts` y `backend/src/modules/reservas/application/ports.ts`
- [ ] T020 [US3] Actualizar `CreateReservation`, `PgReservationRepository` (invocando `f04.reserve_stock_level`, incluyendo `saleLevel` en huella de idempotencia y proyectando los nuevos campos en `listOwn`, `findOwn`, `attention`, `history`, `exportHistory`) y `createCustomerReservationsRouter` (`saleLevel` opcional con defecto `'ENVASE'`) en `backend/src/modules/reservas/application/create-reservation.ts`, `backend/src/modules/reservas/infrastructure/reservation-repository.ts` y `backend/src/modules/reservas/presentation/customer-reservations-router.ts`
- [ ] T021 [P] [US3] Escribir pruebas de integración, RLS y concurrencia (100 solicitudes paralelas multinivel, inmutabilidad de precio tras cambio posterior, entrega/cancelación/expiración en `unidades_base`, rechazo por mínimo de farmacia, forma no permitida y producto `INACTIVO`) en `backend/tests/reservas/fractional-reservations.rls.test.ts`

### Phase 8: User Story 4 — Búsqueda pública con opciones reales y precio unitario de referencia (P1)

**Goal**: Mostrar solo opciones publicadas con stock suficiente, ordenar por precio unitario de referencia, exponer `/busquedas/ofertas/:pharmacyId/:medicationId/opciones` y actualizar caché Redis a `v4`.  
**Independent Test**: Consultar búsqueda pública con ofertas heterogéneas y un residuo sin stock suficiente; verificar orden por precio unitario de referencia, ausencia de conteos privados y caché Redis `v4`.

- [ ] T022 [P] [US4] Extender contratos `PublicOffer` y `PublicSaleOption` (`opcionesVenta`, `precioUnitarioRefCentavos`, `etiquetaUnidadRef`) en `backend/src/modules/busqueda/contracts/public-search.ts` y `backend/src/modules/busqueda/domain/public-offer.ts` (orden `precio_asc`/`precio_desc` por `precioUnitarioRefCentavos`)
- [ ] T023 [US4] Actualizar `PgPublicOfferRepository` (usando `f03.search_public_offers_fractional` y `f03.get_public_offer_options`), `SearchPublicOffers` (caché Redis `farmafind:f03:v4:` + `validCached`) y `createPublicSearchRouter` (ruta `GET /busquedas/ofertas/:pharmacyId/:medicationId/opciones`) en `backend/src/modules/busqueda/infrastructure/public-offer-repository.ts`, `backend/src/modules/busqueda/application/search-public-offers.ts` y `backend/src/modules/busqueda/presentation/public-search-router.ts`
- [ ] T024 [P] [US4] Escribir pruebas de integración y RLS de búsqueda pública fraccionada (opciones con stock suficiente, ocultamiento de residuo insuficiente, mínimo de farmacia aplicado en proyección, cero conteos de stock privado, filtro de precio según `D-03`, caché `v4` y fallback) en `backend/tests/busqueda/fractional-search.rls.test.ts`

### Phase 9: User Story 5 — Comparación de FarmaIA por precio unitario de referencia (P2)

**Goal**: Ordenar comparaciones de misma presentación por `precioUnitarioRefCentavos` y mostrar opciones reales publicadas sin alterar fichas ni reglas clínicas de Spec 035.  
**Independent Test**: Comparar caja x 100 vs caja x 20 + blíster en FarmaIA y ejecutar las 35 suites de `asistente-ia` sin regresiones.

- [ ] T025 [P] [US5] Actualizar `byPrice`, `offerCard` (`opcionesVenta`, `precioUnitarioRefCentavos`, `etiquetaUnidadRef`), `findSamePresentationCheaperOffers` y `ConverseAssistant` (sin tocar `fichas-aprobadas.json`, `clinical-policy.ts` ni `ficha-safety-linter.ts`) en `backend/src/modules/asistente-ia/domain/offer-groups.ts`, `backend/src/modules/asistente-ia/domain/same-presentation.ts`, `backend/src/modules/asistente-ia/domain/conversation-contract.ts` y `backend/src/modules/asistente-ia/application/converse-assistant.ts`
- [ ] T026 [P] [US5] Agregar pruebas unitarias de comparación por precio unitario de referencia y opciones reales en `backend/tests/asistente-ia/fractional-comparison.unit.test.ts` y reejecutar toda la regresión de Spec 035

### Phase 10: Frontend integral (`036c`)

- [ ] T027 [P] [US1] Actualizar vista de importación (mapeo de 4 columnas opcionales, columna de stock desglosado y visualización clara de avisos no bloqueantes sin frenar el botón de importar) en `frontend/src/inventory/ImportPreview.jsx` y `frontend/src/inventory/DirectPreviewResults.jsx`
- [ ] T028 [P] [US2] Actualizar tabla de inventario (desglose `"23 cajas + 7 tabletas"`, precios por nivel, badge si unidad quedó bajo mínimo, filtro «Stock bajo» ajustado a envases equivalentes), formulario de edición manual por nivel/envases+sueltas y control de configuración de mínimo por unidad en `frontend/src/inventory/InventoryTable.jsx`, `frontend/src/inventory/ManualReview.jsx`, `frontend/src/inventory/SaleSettings.jsx` (nuevo) y `frontend/src/inventory/inventory-client.js`
- [ ] T029 [P] [US4] Actualizar tarjetas y comparador de búsqueda pública para mostrar únicamente opciones reales publicadas y el precio unitario de referencia rotulado como referencia en `frontend/src/search/OfferCard.jsx`, `frontend/src/search/PublicSearch.jsx`, `frontend/src/search/comparable.js` y `frontend/src/search/search-client.js`
- [ ] T030 [P] [US3] Actualizar flujo de reservas del cliente y de farmacia (selector de nivel de venta cargado desde `/busquedas/ofertas/:pharmacyId/:medicationId/opciones`, precio del momento, visualización de nivel/cantidad/total en reservas propias y cola de farmacia) en `frontend/src/reservations/CreateReservation.jsx`, `frontend/src/reservations/OwnReservations.jsx`, `frontend/src/reservations/PharmacyReservations.jsx` y `frontend/src/reservations/reservations-client.js`
- [ ] T031 [P] [US5] Actualizar tarjetas de resultados de FarmaIA para mostrar opciones reales publicadas y precio unitario referencial en `frontend/src/assistant/ChatBubble.jsx`
- [ ] T032 [P] Escribir pruebas unitarias de componentes React para inventario, importación con avisos, búsqueda, reservas por nivel y FarmaIA en `frontend/tests/inventory/fractional-inventory.test.jsx`, `frontend/tests/search/fractional-search.test.jsx` y `frontend/tests/reservations/fractional-reservations.test.jsx`

### Phase 11: Verificación integral, E2E y aceptación humana

- [ ] T033 Ejecutar contratos OpenAPI, `npm run check`, `check:architecture --integrated`, `npm run build` y suite de regresión afectada (inventario, búsqueda, reservas, asistente-ia, frontend) registrando resultados reales en `specs/036-venta-fraccionada/evidence.md`
- [ ] T034 Ejecutar E2E Playwright contra copia aislada `3001/5174` con Redis propio (importar con avisos -> editar manual y mínimo -> buscar/comparar -> consultar FarmaIA -> reservar por blíster y tableta -> confirmar y entregar) en `tests/e2e/fractional-sale.spec.ts`
- [ ] T035 Actualizar `docs/seguimiento/ESTADO.md` con estado final, evidencias reales y pasos pendientes de despliegue
- [ ] T036 **Aceptación humana de Andre** (NUNCA autoaprobar): revisión funcional en copia de revisión/navegador y veredicto registrado en `specs/036-venta-fraccionada/acceptance.md` antes de cualquier PR/merge a `main` o migración en producción

---

## Dependencies & Execution Order

- **Bloqueo inicial**: `T001` requiere aprobación expresa de Andre sobre la etapa `036a` (spec, plan, tasks, `D-01`–`D-05` y propuestas SQL).
- **Etapa `036b`**: `T001` -> `T002`/`T003` -> `T004`/`T005` -> (`US1`: `T006`–`T010` en paralelo con `US2`: `T011`–`T013`) -> `US6` (`T014`–`T016`).
- **Etapa `036c`**: Depende de `036b` aprobada/verificada -> `T017`/`T018` -> (`US3`: `T019`–`T021`, `US4`: `T022`–`T024`, `US5`: `T025`–`T026` en paralelo) -> Frontend (`T027`–`T032` en paralelo) -> Verificación integral y E2E (`T033`–`T035`) -> Aceptación humana (`T036`).
- **Despliegue a producción**: Únicamente después de completar `T036`, fusionar `036b`+`036c` en `main` con CI en verde y contar con autorización aparte de Andre (con `pg_dump` previo).
