# Tasks: F02.2 (casilla solo con evidencia real en evidence.md)

**Estado**: **ACEPTO CON OBSERVACIONES** por Andre el 2026-11-29 (ver `acceptance.md`). Observaciones O-1 y O-2 corregidas, hallazgo del asistente en E2E resuelto (Opción A + caso mixto + seguro contra bucles), E2E completos (21/21) en copia 3001/5174 con Redis de pruebas 6391. Pendientes solo T005 (aplicación en DEMO tras permiso de apagado) y T007 (ejecución de `grant-catalog-reviewer.mjs` en DEMO con autorización aparte).
**Orden**: preparación → datos y seguridad → identidad → reimportación → proponer → revisar → mostrar → cierre. Un commit por lote probado.

## Preparación
- [X] T001 Enmienda F02.1 en `main` y línea base (cumplida el 2026-11-26; ver `evidence.md`).
- [X] T002 Contratos: catálogo 0.2.1 (`contracts/catalog.openapi.yaml`), búsqueda 0.4.0 y conversación 2.1.0; verificación de rutas (`verify:contracts` 41/41, `verify:contracts:f022` 7/7) (FR-008, FR-012).

## Datos y seguridad (bloquean el resto)
- [X] T003 (hashes v2 del 2026-11-29: f02/008 `44A92814…D698`; los otros tres sin cambio) Copiar el SQL aprobado a `backend/migrations` (copia literal con hashes iguales), agregar hashes a `F03_APPROVED`/`F07_APPROVED` y la verificación de hashes de F02 007/008; ejecutado en bases efímeras (FR-002, FR-014).
- [X] T004 Pruebas de migración en base efímera con datos sintéticos (productos, inventarios, movimientos, reservas, importaciones): conteos y claves iguales; la unicidad nueva admite el mismo producto con distinto laboratorio (FR-002, SC-003).
- [ ] T005 (ensayo previo hecho el 2026-11-29 con la copia de seguridad YA existente `…antes-f013_20261128.dump`, sin tocar la DEMO: 9/9; además restaurada en la copia efímera `farmafind_f01_test_bbc504ed131c`) **Permiso de Andre** para un `pg_dump` nuevo de solo lectura de la DEMO justo antes de aplicarla (condición de Andre; SC-003).
- [X] T006 Matriz RLS Alfa/Beta con conexión reutilizada: propuestas, revisor sin inventario, revisor miembro denegado, sin segundo factor denegado, revocación inmediata, escritura directa del catálogo denegada, concurrencia al aprobar, y **D-09 sin datos privados de otra farmacia** (FR-010, FR-011, SC-002).
- [ ] T007 `scripts/f022/grant-catalog-reviewer.mjs` preparado (NO ejecutado; ejecutarlo en la DEMO solo tras aceptación y con autorización expresa de Andre) (FR-010).

## US1 — Identidad y forma
- [X] T008 Identidad nueva (`catalogKey` con forma, laboratorio y marca) y repositorios; formas en `medicamentos/contracts/dosage-form.ts` y el asistente importándolas de ahí; unitarias (FR-001, FR-005, FR-006).
- [X] T009 Detector: columnas opcionales `codigo`, `laboratorio`, `marca`/`nombre_comercial`, `forma_farmaceutica`, `principio_activo`/`nombre_generico`; empate preguntado (FR-004).
- [X] T010 Duplicado real por identidad o código con fila repetida y causa; forma por columna, deducción o «sin forma» con aviso; **forma de columna no reconocida → solo esa fila excluida con su motivo** (`REFERENCIA_INVALIDA` en `formaFarmaceutica`), sin detener la importación; sinónimo «vial» = `inyectable` (D-13 A); filas sin laboratorio solo con productos sin laboratorio (FR-003, FR-005, FR-006, SC-001).

## US2 — Reimportar sin perder ni duplicar
- [X] T011 Reemplazo D-08 dentro de `ConfirmImport`: solo filas que entran, misma transacción, bloqueo en orden de id, 0 unidades con movimiento, reservas abiertas → no se reemplaza y se informa; anuncio en la vista previa (FR-007).
- [X] T012 Pruebas de D-08: fallo a mitad (cero cambios), concurrencia con reserva y con otra confirmación, lector concurrente sin hueco, reservas abiertas (condición de Andre; FR-007, SC-004).

## US3 — Proponer
- [X] T013 Casos de uso y rutas: proponer los pendientes de una vista previa (lotes de hasta 1000, principio activo obligatorio, forma por grupo) y consultar «Mis propuestas» (FR-012).
- [X] T014 Interfaz «Proponer los pendientes» y «Mis propuestas», agrupada, paginada y accesible (FR-012).

## US4 — Revisar por lotes
- [X] T015 Casos de uso y rutas del revisor: lista con filtros (farmacia, laboratorio, forma, aviso, texto), conteos y «quedan N»; revisión con muestra; decisiones individuales y en lote; resultado agrupado (FR-011).
- [X] T016 Interfaz `/admin/catalogo/propuestas`: contadores, filtros, selección de página o de lo filtrado, muestra visible con Correcta/Incorrecta, Aprobar/Vincular/Rechazar selección, filas con aviso una a una; accesible en claro y oscuro (condición de Andre).

## US5 — Mostrar y asistente
- [X] T017 Búsqueda con `search_public_offers_identity`, DTO con laboratorio, marca y forma (laboratorio y marca con **mayúscula inicial** mediante `medicamentos/contracts/display.ts`, D-14 A), caché v3, sugerencias con marca (FR-008).
- [X] T018 Comparables, reservas, historial/CSV e inventario con laboratorio y marca con mayúscula inicial; `load-demo-catalog.mjs` con la unicidad nueva (NO ejecutado contra la DEMO) (FR-008).
- [X] T019 Asistente: forma del catálogo para agrupar y alternativas (si vacía, deducción F06.2); tarjetas con laboratorio y marca; prueba «caja x 30» con forma en el catálogo (FR-009, SC-005).

## Revisor de catálogo y segundo factor (2026-11-29)
- [X] T024 Ruta `GET /plataforma/catalogo/acceso` con `f02.catalog_review_access()`; `isPlatformReviewer` de /mi-perfil la suma para mostrar la tarjeta «Seguridad» con `FALTA_SEGUNDO_FACTOR` o `LISTO` (D-15 A); la revisión muestra «Activa el segundo factor en Mi perfil → Seguridad»; pruebas de interfaz y del servidor (sin factor: 403 en todo lo demás) (FR-010, D-15).
- [X] T025 Validación fila por fila al proponer: pantalla y respuesta con `excluidas` y motivo por fila (incluido un lote con todas las filas excluidas) (FR-012).

## Cierre
- [X] T020 E2E Playwright en la copia temporal 3001/5174 con Redis propio de pruebas 6391: `a11y.spec.js` 4/4 (0 violaciones en 30 escaneos), `f081-experience.spec.js` 8/8, `f022-catalog.spec.js` 3/3 (incl. axe en `/admin/catalogo/propuestas`), `f011-identity.spec.js` 6/6 (total **21/21**; ver `evidence.md`) (SC-001, SC-004, SC-005).
- [X] T021 Regresión completa con resultados reales (`check`, build, contratos, F01–F04 y F07 RLS, F02.2, F03.2, F07.2, asistente 152/152, frontend 335/335) (FR-013).
- [X] T022 Revisión de seguridad de las migraciones y del reemplazo; `evidence.md` y `ESTADO.md` actualizados (FR-010, FR-014).
- [X] T023 Aceptación de Andre registrada en `acceptance.md` el 2026-11-29 (`ACEPTO CON OBSERVACIONES`, O-1 y O-2 corregidas antes del merge). Después: PR y merge; DEMO con copia de seguridad previa, reinicio por Andre, foto en solo lectura y, con su aprobación aparte, permiso de revisor de catálogo (T007).
