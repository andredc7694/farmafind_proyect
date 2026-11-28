# Tasks 026 — F08.2 · Interfaz general

Solo frontend, sin SQL. Casilla marcada solo con evidencia real en `evidence.md`.

## Fase 1 — Estilos base (US1)
- [X] T001 [US1] Estilos de `main.page-stack`, `.page-stack .page-stack`, `.page-stack .card`, formularios en columna y versión móvil en `frontend/src/style.css` (FR-001–003, FR-005).
- [X] T002 [US1] Clase `.check-row` para casillas alineadas y su uso en las pantallas afectadas (FR-004, FR-019).
- [X] T003 [US1] Revisión de no regresión visual de Revisar ubicaciones, Panel de farmacia, Mi farmacia, Registrar mi farmacia, búsqueda e identidad en claro/oscuro y 390 px (FR-006); hallazgos corregidos en la misma tarea.

## Fase 2 — Revisar solicitudes (US2)
- [X] T004 [US2] `listForReview(estado)` con el parámetro `estado` existente en `frontend/src/pharmacies/application-client.js` (FR-008).
- [X] T005 [US2] Tarjetas clicables con etiqueta de estado, filtros con `aria-pressed` y leyenda de estados en `PlatformApplications.jsx` (FR-007, FR-008, FR-010, FR-013).
- [X] T006 [US2] Panel de detalle visible con todos los campos de la API, foco al abrir y «Cerrar» (FR-009).
- [X] T007 [US2] Botones «Tomar para revisar», «Aprobar», «Rechazar», «Pedir corrección» con su explicación; motivo obligatorio explicado; éxito como `status` (FR-011, FR-012).
- [X] T008 [US2] Estilos de tarjetas, etiquetas de color (claro/oscuro, contraste AA) y disposición lista/detalle en `style.css` (FR-007, FR-009, FR-013).
- [X] T009 [US2] Pruebas en `frontend/tests/pharmacies/platform-applications.test.jsx` (FR-007–013).

## Fase 3 — Visibilidad por cuenta (US3)
- [X] T010 [US3] `PharmacySelector` oculto sin farmacias, sin parpadeo al cargar, aviso corto opcional; `IdentityApp` recarga membresías al recuperar el foco y pasa el aviso en Inventario y Ubicación (FR-014).
- [X] T011 [US3] Alta del segundo factor fuera de `/identity` y como tarjeta «Seguridad» en `/mi-perfil` solo si `canReview()` de solicitudes o de ubicaciones de plataforma responde que sí; la verificación `MFA_PENDIENTE` de `/identity` sin cambios (FR-015, FR-016; D-01 A, D-03 B).
- [X] T012 [US3] Pruebas en `frontend/tests/identity/pharmacy-selector.test.jsx` y nueva `frontend/tests/f082/identity-visibility.test.jsx`: cliente, dueño, revisor, trabajador con `GEO_LOCATION_REVIEW` delegado (sin «Seguridad») y verificación `MFA_PENDIENTE` visible siempre (SC-002).

## Fase 4 — Mi perfil (US4)
- [X] T013 [US4] `Profile.jsx` en cinco tarjetas (Datos personales, Correo, Contraseña, Mis sesiones, Avisos), sin campo Tema y sin enviar `theme`; avatar sin cambios (FR-017, FR-019, FR-020, FR-024).
- [X] T014 [US4] `/identity`: quitar «Mi perfil y seguridad» y poner el enlace «Mi perfil» en `IdentityApp.jsx` (FR-018).
- [X] T015 [US4] Pruebas en `frontend/tests/f011-profile.test.jsx` (tarjetas, sin Tema, `update` sin `theme`; con tema OSCURO, guardar el nombre lo deja en OSCURO) (SC-003).

## Fase 5 — Tema en la cabecera (US5)
- [X] T016 [US5] `ThemeSwitcher.jsx` como botón-ícono con lista de tres opciones, teclado y etiqueta accesible, reutilizando `theme.js` (FR-022, FR-023; D-02).
- [X] T017 [US5] Quitar el tema de `AccountMenu.jsx` y colocarlo en la cabecera de `AppShell.jsx`, con estilos discretos (FR-021, FR-022).
- [X] T018 [US5] Pruebas en `frontend/tests/f081/theme.test.jsx` (tres opciones, teclado, guarda en perfil, ausente en «Mi cuenta», guardar perfil conserva el tema) (SC-003).

## Fase 6 — Verificación y entrega
- [X] T019 Actualizar E2E afectados (`a11y.spec.js`, `f011-identity.spec.js`, `f081-experience.spec.js`) a los nuevos selectores y añadir el recorrido del revisor (SC-001, SC-004).
- [X] T020 Ejecutar `npm run check`, pruebas del frontend completas, contratos y E2E/axe en la copia 3001/5174; registrar resultados reales en `evidence.md`.
- [X] T021 Commit, push de la rama (sin PR), copia temporal 3001/5174 con cliente, dueño y revisor ficticios; actualizar `ESTADO.md`.
- [X] T022 Revisión visual y aceptación: «Aceptado por Andre el 2026-11-28 tras revisión visual en la copia 3001/5174 con las cuentas cliente, dueño, trabajador y revisor».

**Total: 22 tareas.** Trazabilidad: FR-001–006 → T001–T003; FR-007–013 → T004–T009; FR-014–016 → T010–T012; FR-017–020, 024 → T013–T015; FR-021–023 → T016–T018; SC → T019–T022.
