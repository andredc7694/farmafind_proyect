# Tasks: F02.2 (casilla solo con evidencia real en evidence.md)

**Estado**: **pendientes de aprobación de Andre** (junto con el plan y el SQL). Revisadas el 2026-11-29: T024 y T025 nuevas; T003, T005, T007, T010, T017 y T018 ajustadas. Las verificaciones previas del SQL (2026-11-29) están en `evidence.md`, pero ninguna casilla se marca hasta aprobar y ejecutar cada tarea. Sustituyen las 22 tareas del 2026-11-25; la T001 de entonces (enmienda F02.1 en `main`) sigue cumplida.
**Orden**: preparación → datos y seguridad → identidad → reimportación → proponer → revisar → mostrar → cierre. Un commit por lote probado.

## Preparación
- [X] T001 Enmienda F02.1 en `main` y línea base (cumplida el 2026-11-26; ver `evidence.md`).
- [ ] T002 Contratos: catálogo 0.2.0 (`contracts/catalog.openapi.yaml`: propuestas, revisión con filtros y conteos, muestra, decisiones), búsqueda 0.4.0 y conversación 2.1.0; verificación de rutas (FR-008, FR-012).

## Datos y seguridad (bloquean el resto)
- [ ] T003 (hashes v2 del 2026-11-29: f02/008 `44A92814…D698`; los otros tres sin cambio) Copiar el SQL aprobado a `backend/migrations` (copia literal con hashes iguales), agregar hashes a `F03_APPROVED`/`F07_APPROVED` y la verificación de hashes de F02 007/008; ejecutarlo en una base efímera. Si hubiera que corregirlo: detenerse y presentar hashes nuevos (FR-002, FR-014).
- [ ] T004 Pruebas de migración en base efímera con datos sintéticos (productos, inventarios, movimientos, reservas, importaciones): conteos y claves iguales; la unicidad nueva admite el mismo producto con distinto laboratorio (FR-002, SC-003).
- [ ] T005 (ensayo previo hecho el 2026-11-29 con la copia de seguridad YA existente `…antes-f013_20261128.dump`, sin tocar la DEMO: 9/9) **Permiso de Andre** para un `pg_dump` nuevo de solo lectura de la DEMO justo antes de aplicarla; `scripts/f022/verify-migration-copy.mjs`: restaurar en base efímera marcada, aplicar 007/008/004/011, comparar conteos y claves antes y después, borrar la base (condición de Andre; SC-003).
- [ ] T006 Matriz RLS Alfa/Beta con conexión reutilizada: propuestas, revisor sin inventario, revisor miembro denegado, sin segundo factor denegado, revocación inmediata, escritura directa del catálogo denegada, concurrencia al aprobar, y **D-09 sin datos privados de otra farmacia** (FR-010, FR-011, SC-002).
- [ ] T007 `scripts/f022/grant-catalog-reviewer.mjs` (offline, solo base TEST marcada; **preparado el 2026-11-29, no ejecutado**: simulación de solo lectura por defecto; escribir exige `--ejecutar`, DEMO manual y `--autorizado-por-andre`) y su prueba en base efímera. Ejecutarlo en la DEMO solo con la autorización expresa de Andre (FR-010).

## US1 — Identidad y forma
- [ ] T008 Identidad nueva (`catalogKey` con forma, laboratorio y marca) y repositorios; formas en `medicamentos/contracts/dosage-form.ts` y el asistente importándolas de ahí; unitarias (FR-001, FR-005, FR-006).
- [ ] T009 Detector: columnas opcionales `codigo`, `laboratorio`, `marca`/`nombre_comercial`, `forma_farmaceutica`, `principio_activo`/`nombre_generico`; empate preguntado (FR-004).
- [ ] T010 Duplicado real por identidad o código con fila repetida y causa; forma por columna, deducción o «sin forma» con aviso; **forma de columna no reconocida → solo esa fila excluida con su motivo** (`REFERENCIA_INVALIDA` en `formaFarmaceutica`), sin detener la importación; sinónimo «vial» según D-13; filas sin laboratorio solo con productos sin laboratorio (FR-003, FR-005, FR-006, SC-001).

## US2 — Reimportar sin perder ni duplicar
- [ ] T011 Reemplazo D-08 dentro de `ConfirmImport`: solo filas que entran, misma transacción, bloqueo en orden de id, 0 unidades con movimiento, reservas abiertas → no se reemplaza y se informa; anuncio en la vista previa (FR-007).
- [ ] T012 Pruebas de D-08: fallo a mitad (cero cambios), concurrencia con reserva y con otra confirmación, lector concurrente sin hueco, reservas abiertas (condición de Andre; FR-007, SC-004).

## US3 — Proponer
- [ ] T013 Casos de uso y rutas: proponer los pendientes de una vista previa (lotes de hasta 1000, principio activo obligatorio, forma por grupo) y consultar «Mis propuestas» (FR-012).
- [ ] T014 Interfaz «Proponer los pendientes» y «Mis propuestas», agrupada, paginada y accesible (FR-012).

## US4 — Revisar por lotes
- [ ] T015 Casos de uso y rutas del revisor: lista con filtros (farmacia, laboratorio, forma, aviso, texto), conteos y «quedan N»; revisión con muestra; decisiones individuales y en lote; resultado agrupado (FR-011).
- [ ] T016 Interfaz `/admin/catalogo/propuestas`: contadores, filtros, selección de página o de lo filtrado, muestra visible con Correcta/Incorrecta, Aprobar/Vincular/Rechazar selección, filas con aviso una a una; accesible en claro y oscuro (condición de Andre).

## US5 — Mostrar y asistente
- [ ] T017 Búsqueda con `search_public_offers_identity`, DTO con laboratorio, marca y forma (laboratorio y marca con **mayúscula inicial** mediante `medicamentos/contracts/display.ts`, D-14), caché v3, sugerencias con marca (FR-008).
- [ ] T018 Comparables, reservas, historial/CSV e inventario con laboratorio y marca con mayúscula inicial; `load-demo-catalog.mjs` con la unicidad nueva (**corregido el 2026-11-29**; falta su prueba en base efímera) (FR-008).
- [ ] T019 Asistente: forma del catálogo para agrupar y alternativas (si vacía, deducción F06.2); tarjetas con laboratorio y marca; prueba «caja x 30» con forma en el catálogo (FR-009, SC-005).

## Revisor de catálogo y segundo factor (2026-11-29)
- [ ] T024 Ruta `GET /plataforma/catalogo/acceso` con `f02.catalog_review_access()`; `isPlatformReviewer` de /mi-perfil la suma para mostrar la tarjeta «Seguridad» con `FALTA_SEGUNDO_FACTOR` o `LISTO`; la revisión muestra «Activa el segundo factor en Mi perfil → Seguridad»; pruebas de interfaz y del servidor (sin factor: 403 en todo lo demás) (FR-010, D-15).
- [ ] T025 Validación fila por fila al proponer: pantalla y respuesta con `excluidas` y motivo por fila (incluido un lote con todas las filas excluidas) (FR-012).

## Cierre
- [ ] T020 E2E en la copia temporal 3001/5174 (`start-copy.mjs`): importar → proponer → revisar muestra → aprobar en lote → reimportar con reemplazo → buscar → asistente; Beta no ve nada; axe, celular, 0 llamadas externas (SC-001, SC-004, SC-005).
- [ ] T021 Regresión completa con resultados reales (F01–F08, F02.1, F03.1/F03.2, F06.2, F07.1/F07.2, contratos, `check`, build, frontend) (FR-013).
- [ ] T022 Revisión de seguridad de las migraciones y del reemplazo; `evidence.md`, `convergence.md`, `traceability.md`, `ESTADO.md` (FR-010, FR-014).
- [ ] T023 Aceptación de Andre en `acceptance.md` (**solo Andre decide**). Después: PR y merge; DEMO con copia de seguridad previa, reinicio por Andre, foto en solo lectura y, con su aprobación aparte, permiso de revisor de catálogo.
