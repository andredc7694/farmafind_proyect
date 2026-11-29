# Tasks 028 — F08.3 · Formularios de dirección y confirmaciones

Casilla marcada solo con evidencia real en `evidence.md`. Commit local (y push a la rama) al cerrar cada fase con sus pruebas pasando. Nada de código antes de T001.

## Fase 0 — Puerta y punto de partida
- [X] T001 **Aprobación de Andre** de spec, plan, tasks y decisiones D-01 a D-05; registrarla en `approval.md`. — aprobada el 2026-11-28 (D-01 B, D-02 A, D-03 A, D-04 A, D-05 A; ver `approval.md`).
- [X] T002 Reproducir en la copia 3001/5174 (127.0.0.1) por qué el mapa abre mostrando todo el Perú; anotar la causa en `plan.md` (R-06) y en `evidence.md` (FR-006).
- [X] T003 Línea base: `vitest run frontend/tests` en la rama y anotar el resultado real en `evidence.md`.

## Fase 1 — Mi farmacia (H1, H2, H3)
- [X] T004 Pruebas nuevas `frontend/tests/f083/mi-farmacia.test.jsx`: precarga, edición, sin permiso o con error queda vacío, precargar no envía nada (FR-001–003).
- [X] T005 `PrivatePharmacyProfile.jsx` avisa al cargar (`onLoaded`) y `MyPharmacy.jsx` pasa la sugerencia a `LocationAdmin.jsx`; precarga según D-01 sin pisar lo escrito (FR-001–003).
- [X] T006 Pruebas: tras un envío aceptado se oculta el formulario, aparece «Tu propuesta está en revisión» y «Ver lo enviado»; al entrar con una pendiente se aplica D-02; si falla, el formulario sigue (FR-004/005).
- [X] T007 `LocationAdmin.jsx`: estado «en revisión» con «Ver lo enviado» y D-02 (FR-004/005).
- [X] T008 Pruebas del mapa: abre en la ciudad o dirección encontrada con zoom de calle (FR-006, SC-003).
- [X] T009 `PointPicker.jsx` (y `PharmacyMap.jsx` solo si T002 lo exige) + `style.css`: mapa más grande y centrado; corregir la causa de T002 (FR-006/007).
- [X] T010 Ajustar pruebas existentes afectadas (`f071/mi-farmacia`, `geolocation/location-admin`, `f081/point-picker`); `vitest run frontend/tests` en verde; commit de la fase.

## Fase 2 — Registrar mi farmacia (H4)
- [X] T011 `frontend/src/pharmacies/peru-address-options.js`: 24 departamentos + Callao y 11 provincias de Ayacucho; distritos importados de `HUAMANGA_DISTRICTS` (sin copiar). Pruebas: conteos 25/11/16 y que no existe una segunda lista de distritos (FR-009/010).
- [X] T012 Pruebas `frontend/tests/f083/registrar-farmacia.test.jsx`: listas dependientes, texto libre fuera de Ayacucho/Huamanga, valores fuera de lista se abren y se guardan sin perderse (D-05), lo enviado cumple la validación del servidor (FR-011–013).
- [X] T013 `PharmacyApplication.jsx`: tarjeta, campos en columna, textos de ayuda, listas dependientes (FR-008, FR-011, FR-012).
- [X] T014 «Mis solicitudes» con estado explicado en lenguaje sencillo + pruebas (FR-014); ajustar `pharmacies/application-flow`; `vitest` en verde; commit de la fase.

## Fase 3 — Mi perfil (H5)
- [X] T015 Pruebas `frontend/tests/f083/perfil-guardado.test.jsx`: «✓ Guardado» (D-03) desactivado hasta editar, aviso con lo que cambió, desaparece a los D-04 segundos (temporizadores falsos), zona `role="status"`, errores que no se ocultan, en las cuatro tarjetas (FR-015–017).
- [X] T016 `Profile.jsx` + `style.css`: implementar la confirmación; ajustar `f011-profile.test.jsx`; `vitest` en verde; commit de la fase.

## Fase 4 — Cierre
- [X] T017 Revisión visual en la copia 3001/5174 (127.0.0.1): tema claro, oscuro y 360 px de las tres pantallas; capturas en `evidence.md` (FR-018, SC-007).
- [X] T018 Regresión: `vitest run frontend/tests`, build del frontend, `npm run check`, contratos y recorrido vivo en 3001/5174; resultados reales en `evidence.md` (E2E heredados `a11y`/`f011`/`f081` quedan para el cierre tras revisión visual).
- [X] T019 Converge contra la spec, `docs/seguimiento/ESTADO.md` al día, push de la rama y apagado/limpieza de la copia temporal (copia 3001/5174 apagada; Redis `farmafind-f083-redis` en 6391 eliminado; borradas solo la base `farmafind_f01_test_d5f9239e200f` y sus roles `ff_f083c_*`).
- [X] T020 **Aceptación de Andre:** «ACEPTO — Andre, 2026-11-28, tras revisión visual en la copia 3001/5174 con las cuentas de dueño, cliente y revisor» (ver `acceptance.md`).
