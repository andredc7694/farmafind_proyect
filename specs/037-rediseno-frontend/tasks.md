# Tasks: Spec 037 — Rediseño integral del frontend

**Input**: Design documents from `specs/037-rediseno-frontend/` (`spec.md`, `plan.md`, `research.md`, `design-system.md`, `quickstart.md`)  
**Prerequisites**: Aprobación expresa de Andre sobre la Etapa `037a` (`spec.md`, `plan.md`, `research.md`, `design-system.md`, `tasks.md` y decisiones `D-01`–`D-05`) **antes** de iniciar `T001`.  
**Status**: Fases 1 a 4 aprobadas por Andre el `2026-12-12` (`T001`–`T034`).

> **REGLAS PERMANENTES**: 0 cambios en `backend/`, `notifications/` ni migraciones SQL; costo US$0; 0 secretos; trabajo exclusivo en worktree `.cache/wt-<rama>` (nunca en la carpeta principal DEMO `5173/3000`); cada fase se integra con su propio PR, CI verde y revisión de Andre en navegador (claro, oscuro y móvil). El despliegue a producción es aparte y con autorización expresa.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Ejecutable en paralelo (archivos distintos, sin dependencia directa en curso).
- **[Story]**: Historia de usuario asociada (`US1`–`US5`).

---

## FASE 1 — Sistema de diseño y estructura global (PR #1 · `US1`)

**Goal**: Establecer la fuente única de verdad visual Arctic Cyan (claro/oscuro con contraste AA verificado), Inter local, Lucide, Chart.js v4 wrapper, 11+1 ilustraciones SVG, componentes avanzados, navegación separada por rol (barra pública de vidrio + menú lateral colapsable), tema y base de la burbuja FarmaIA.  
**Independent Test**: `contrast.test.js` 100 % verde en claro y oscuro, 0 peticiones CDN en carga, navegación por rol y teclado probada en escritorio y 375 px, revisión visual de Andre en navegador.

- [x] T001 Registrar aprobación de Andre (`D-01`–`D-05` y Etapa `037a`) en `specs/037-rediseno-frontend/approval.md` e instalar dependencias gratuitas (`@fontsource-variable/inter`, `lucide-react`, `chart.js`) en `frontend/package.json` y `package-lock.json`
- [x] T002 [P] [US1] Implementar tokens Arctic Cyan claro, oscuro y sistema (`prefers-color-scheme`) en `frontend/src/design/tokens.css`, actualizar `frontend/index.html` (`theme-color` claro/oscuro y título limpio) y ampliar pares WCAG AA en `frontend/src/design/contrast.js`
- [x] T003 [P] [US1] Crear arquitectura CSS modular sin duplicación (`base.css`, `layout.css`, `components.css`, `screens.css`, `index.css`) respetando `prefers-reduced-motion`, texto base ≥ 14 px y objetivos táctiles ≥ 44 px en `frontend/src/design/` e importar `@fontsource-variable/inter` y `./design/index.css` en `frontend/src/main.jsx`
- [x] T004 [P] [US1] Actualizar primitivas base (`Button`, `Card`, `KpiCard`, `Field`, `SelectField`, `StatusNotice`, `ConfirmDialog` con variante `danger` y foco seguro) en `frontend/src/design/Primitives.jsx` y crear `frontend/src/design/StatusBadge.jsx` (máximo 4 colores semánticos + neutro)
- [x] T005 [P] [US1] Implementar componentes avanzados accesibles: `frontend/src/design/Tabs.jsx`, `frontend/src/design/Stepper.jsx`, `frontend/src/design/ResponsiveTable.jsx` (tabla → tarjetas en celular), `frontend/src/design/EmptyState.jsx`, `frontend/src/design/Skeleton.jsx` y `frontend/src/design/Toast.jsx`
- [x] T006 [P] [US1] Implementar wrapper de gráficos `frontend/src/design/charts/ChartCanvas.jsx` (registro modular tree-shaken de `chart.js` v4, sincronización con tema, `prefers-reduced-motion`, tabla `visually-hidden` y respaldo seguro en `jsdom`) y transformadores puros en `frontend/src/design/charts/chart-mappers.js`
- [x] T007 [P] [US1] Crear 11 ilustraciones SVG originales con volumen + 1 genérica mapeadas a las 16 formas farmacéuticas de BD en `frontend/src/design/illustrations/DosageFormIllustration.jsx` e ilustraciones de marca/estados vacíos en `frontend/src/design/illustrations/BrandIllustrations.jsx`
- [x] T008 [US1] Implementar `frontend/src/design/SidebarLayout.jsx` (menú lateral colapsable en escritorio + cajón móvil con botón hamburguesa, `Escape` y gestión de foco) y actualizar navegación por rol (`Inicio`, `Buscar medicamentos`, `Farmacias`, `Registrar mi farmacia` en barra pública de vidrio sin enlaces admin; acceso a paneles separado) en `frontend/src/app/routes.js`, `frontend/src/app/navigation.js`, `frontend/src/app/AppShell.jsx`, `frontend/src/app/AccountMenu.jsx`, `frontend/src/app/ThemeSwitcher.jsx` (íconos Lucide) y `frontend/src/Bootstrap.jsx`
- [x] T009 [US1] Actualizar pruebas de contraste, navegación por rol y agregar pruebas unitarias de componentes avanzados, ilustraciones SVG (16 formas + vacía), `ChartCanvas` (`reduced-motion` + tabla accesible) y teclado del menú lateral en `frontend/tests/f081/contrast.test.js`, `frontend/tests/f081/navigation.test.js` y `frontend/tests/design/design-system-037.test.jsx`
- [x] T010 [US1] Ejecutar `npm run check`, `npm run build` y suite de pruebas de Fase 1; abrir PR de Fase 1, verificar CI verde y obtener revisión visual de Andre en navegador (claro, oscuro y 375 px) — **Aprobado por Andre el `2026-12-12`**

---

## FASE 2 — Parte pública (PR #2 · `US2`)

**Goal**: Rediseñar todas las pantallas públicas (`Home`, `PublicSearch`, `NearbyPharmacies`, `PharmacyApplication`) y la burbuja flotante estructurada de `FarmaIA`, integrando ilustraciones de forma farmacéutica, venta fraccionada destacada, gráfico `G-01` y lenguaje 100 % limpio.  
**Independent Test**: Recorrer `/`, `/search`, `/search/mapa`, `/farmacias/solicitar` y abrir la burbuja FarmaIA en claro, oscuro y celular; verificar venta fraccionada, gráfico comparador, respuestas ordenadas de FarmaIA y ausencia de textos «Demo»/«ficticio».

- [x] T011 [P] [US2] Rediseñar portada `frontend/src/app/Home.jsx` con hero Arctic Cyan, resplandor sutil, ilustración SVG propia, 3 tarjetas de acceso rápido, banda de transparencia y limpieza de textos demo/técnicos según decisión `D-03`
- [x] T012 [P] [US2] Rediseñar `frontend/src/search/OfferCard.jsx` (ilustración SVG por `formaFarmaceutica`, chips de niveles `caja`/`blíster`/`unidad`, «Equivale a S/ X c/u (referencia)», distancia, horario y acciones) y `frontend/src/search/SuggestBox.jsx` + `frontend/src/search/WhereDialog.jsx`
- [x] T013 [US2] Rediseñar `frontend/src/search/PublicSearch.jsx` y `frontend/src/search/ResultsMap.jsx` (marcadores Arctic Cyan, vista Lista/Mapa, esqueletos de carga, estado vacío ilustrado y gráfico animado `G-01` de comparación de precio por unidad con datos reales según `D-05`)
- [x] T014 [P] [US2] Integrar exploración de farmacias sin medicamento en `PublicSearch` (vista Mapa vía `frontend/src/search/PharmacyExplorer.jsx` con endpoints F07 existentes, radio `5/10/20 km` sin lat/lon manuales, consentimiento y distancia lineal estimada), reutilizar `PharmacyMap`, `PharmacyDirections` («Ver destino en OpenStreetMap») y `PublicOpeningHours` (horario semanal completo), actualizar barra pública a 3 enlaces (`D-04` Opción A), redirigir `/search/mapa` y `/mapa` a `/search?vista=mapa` y retirar la pantalla obsoleta `NearbyPharmacies.jsx`
- [x] T015 [P] [US2] Rediseñar `frontend/src/pharmacies/PharmacyApplication.jsx` eliminando etiquetas «ficticio»/«TEST/DEMO», usando `StatusBadge` (máx. 4 colores), confirmación para cancelar solicitud y vista anónima limpia hacia «Mi cuenta»
- [x] T016 [US2] Rediseñar la burbuja flotante `frontend/src/assistant/ChatBubble.jsx` y `frontend/src/assistant/chat-suggestions.js` (oculta fuera de rutas públicas y en `/admin/*`, `/bootstrap`; parser puro para respuesta ordenada: sello jade «Ficha revisada», opciones de uso habitual, alerta ámbar «Acude al médico», bloque rojo exclusivo `URGENCIA` SAMU 106 y tarjetas de los más baratos cerca con ilustración SVG y venta fraccionada) y actualizar clases base de legados `frontend/src/assistant/AssistantView.jsx` y `frontend/src/assistant/ConversationView.jsx`
- [x] T017 [US2] Actualizar pruebas afectadas de parte pública (`frontend/tests/f08/navigation.test.jsx`, `frontend/tests/bootstrap.spec.js` si `D-03=A`, `frontend/tests/pharmacies/application-flow.test.jsx`, `frontend/tests/f083/registrar-farmacia.test.jsx`, `frontend/tests/f081/navigation.test.js`, `frontend/tests/f081/chat-bubble.test.jsx`, `frontend/tests/geolocation/*` y retirar `frontend/tests/f081/nearby.test.jsx` obsoleta) y agregar pruebas de renderizado ordenado de FarmaIA, ilustraciones en `OfferCard`, gráfico `G-01`, mapa sin medicamento con radio `5/10/20 km`, horario semanal y redirección de `/search/mapa` en `frontend/tests/search/public-redesign-037.test.jsx`
- [x] T018 [US2] Ejecutar `npm run check`, `npm run build` y suites de parte pública/asistente; abrir PR de Fase 2, verificar CI verde y obtener revisión visual de Andre en navegador (claro, oscuro y 375 px) — **Aprobado por Andre el `2026-12-12` (con Opción A)**

---

## FASE 3 — Cuenta y reservas del cliente (PR #3 · `US3`)

**Goal**: Rediseñar todas las pantallas de identidad, seguridad (contraseñas, 2FA, sesiones), perfil, invitaciones y reservas del cliente con terminología unificada («contraseña», «Mi cuenta»), venta fraccionada visible y confirmación roja al cancelar.  
**Independent Test**: Completar inicio/registro, recuperación de contraseña, cambio temporal obligatorio, QR 2FA en modo oscuro, edición de perfil con toast, invitaciones y reserva fraccionada con cancelación confirmada.

- [x] T019 [P] [US3] Rediseñar `frontend/src/identity/IdentityApp.jsx` y `frontend/src/identity/AuthView.jsx` (títulos limpios «Mi cuenta» / «Mis reservas» / «Inventario» / «Ubicación de mi farmacia», unificación de «contraseña», diseño limpio de acceso/registro y sesión activa)
- [x] T020 [P] [US3] Rediseñar `frontend/src/identity/PasswordReset.jsx` (con `Stepper` de 2 pasos y terminología «contraseña»), `frontend/src/identity/ForcedPasswordChange.jsx` y `frontend/src/identity/MfaEnroll.jsx` (contenedor blanco seguro del QR en modo oscuro, clave agrupada con botón copiar Lucide)
- [x] T021 [P] [US3] Rediseñar `frontend/src/identity/ProfilePage.jsx` y `frontend/src/identity/Profile.jsx` (5 tarjetas claras + 2FA revisor, componente `Toast` accesible, unificación «contraseña», acciones de cierre de sesiones)
- [x] T022 [P] [US3] Rediseñar `frontend/src/identity/MyInvitations.jsx` (confirmación en rojo para rechazar) y `frontend/src/identity/PharmacySelector.jsx`
- [x] T023 [US3] Rediseñar `frontend/src/reservations/ReservationsView.jsx`, `frontend/src/reservations/CreateReservation.jsx` (ilustración de forma, selector destacado de envase/fracción/unidad, precio congelado y precio unitario referencial) y `frontend/src/reservations/OwnReservations.jsx` (chips semánticos + `ConfirmDialog` rojo al cancelar)
- [x] T024 [US3] Actualizar pruebas de identidad/perfil/reservas afectadas por la unificación de «contraseña» y títulos limpios (`frontend/tests/f011-*.test.jsx`, `frontend/tests/identity/*.test.jsx`, `frontend/tests/f083/perfil-guardado.test.jsx`, `frontend/tests/reservations/*.test.jsx`) y agregar pruebas de confirmación de cancelación y QR en oscuro en `frontend/tests/identity/account-redesign-037.test.jsx`
- [x] T025 [US3] Ejecutar `npm run check`, `npm run build` y suites de identidad/reservas; abrir PR de Fase 3, verificar CI verde y obtener revisión visual de Andre en navegador (claro, oscuro y 375 px) — **Aprobado por Andre el `2026-12-12`**

---

## FASE 4 — Panel de farmacia (PR #4 · `US4`)

**Goal**: Transformar `/farmacias/panel` (y vistas reutilizadas en `/inventory` y `/ubicacion`) con menú lateral propio colapsable por capacidades, 6 gráficos dinámicos reales (`G-02`–`G-07`), stock desglosado, tablas adaptables a tarjetas en celular, stepper de importación y confirmaciones rojas en personal.  
**Independent Test**: Navegar el panel como dueño y como trabajador delegado en claro, oscuro y celular; verificar capacidades, todos los gráficos con datos reales, importación con stepper, tabla→tarjetas y revocación con confirmación roja.

- [x] T026 [US4] Rediseñar `frontend/src/pharmacies/PharmacyDashboard.jsx` y `frontend/src/pharmacies/PharmacyPanel.jsx` adoptando `SidebarLayout` colapsable (selector de farmacia activa en cabecera lateral, íconos Lucide por sección, botón móvil, pantalla de «Farmacia suspendida» estilizada, soporte `?seccion=` y `PickupSettings` limpio) + Opción 2 (redirección `/inventory` → `/farmacias/panel?seccion=inventario`, `/ubicacion` → `/farmacias/panel?seccion=farmacia` y enlace «Ir a mi panel de farmacia» en `/identity`)
- [x] T027 [P] [US4] Rediseñar `frontend/src/pharmacies/PharmacySummary.jsx` con `KpiCard`, esqueletos de carga y los gráficos animados `G-02` (estado general del stock) y `G-03` (reservas activas por estado), condicionados estrictamente a `inventory.read` y `reservation.read`
- [x] T028 [P] [US4] Rediseñar `frontend/src/pharmacies/MyPharmacy.jsx`, `frontend/src/pharmacies/PrivatePharmacyProfile.jsx`, `frontend/src/geolocation/LocationAdmin.jsx` (sin texto TEST/DEMO), `frontend/src/geolocation/PointPicker.jsx` y `frontend/src/geolocation/OpeningHours.jsx` (`OpeningHoursEditor`)
- [x] T029 [P] [US4] Rediseñar `frontend/src/inventory/InventoryView.jsx`, `frontend/src/inventory/InventoryTable.jsx` (gráfico interactivo `G-04` de salud del stock, `ResponsiveTable` → tarjetas en celular, ilustración SVG por forma, desglose «23 cajas + 7 tabletas», chips de nivel y «Por completar»), `frontend/src/inventory/ManualReview.jsx`, `frontend/src/inventory/SaleSettings.jsx` y `frontend/src/inventory/format.jsx`
- [x] T030 [P] [US4] Rediseñar `frontend/src/inventory/ImportPreview.jsx` (con `Stepper` de 4 pasos y zona de carga visual), `frontend/src/inventory/DirectPreviewResults.jsx` (gráfico apilado `G-05` + `ResponsiveTable` + avisos no bloqueantes en chips ámbar), `frontend/src/inventory/PreviewResults.jsx`, `frontend/src/inventory/ExclusionConfirm.jsx`, `frontend/src/inventory/ProposePending.jsx` y `frontend/src/inventory/MyProposals.jsx` (gráfico `G-06b` + `ResponsiveTable`)
- [x] T031 [P] [US4] Rediseñar `frontend/src/reservations/PharmacyReservations.jsx` (cola operativa con chips y temporizadores, `ConfirmDialog` en «Falta física», historial con gráfico `G-07` y nota explícita de registros cargados), `frontend/src/inventory/ImportHistory.jsx` (gráfico `G-06a` de últimas 10 importaciones + `ResponsiveTable`) y `frontend/src/inventory/Movements.jsx` (`ResponsiveTable`)
- [x] T032 [P] [US4] Rediseñar `frontend/src/identity/StaffAdmin.jsx` y `frontend/src/identity/MembershipAdmin.jsx` (terminología «contraseña temporal», tarjeta de entrega única con copiar, permisos en grilla clara y `ConfirmDialog` rojo para revocar acceso o invitación)
- [x] T033 [US4] Actualizar pruebas de panel/inventario/importación/personal afectadas y agregar pruebas de gráficos `G-02`–`G-07`, tablas responsivas, redirecciones Opción 2 y menú lateral por capacidades en `frontend/tests/pharmacies/pharmacy-panel-redesign-037.test.jsx`
- [x] T034 [US4] Ejecutar `npm run check`, `npm run build` y suites de farmacia/inventario/reservas/geolocalización; abrir PR de Fase 4, verificar CI verde y obtener revisión visual de Andre en navegador (claro, oscuro y 375 px) — **Aprobada por Andre el `2026-12-12`**

---

## Corrección de Fases 2 y 3 · indicada por Andre el 2026-12-12

- [x] T049 [US4] Filtrar los últimos movimientos del detalle lateral por identificador de medicamento o inventario y probar dos presentaciones homónimas.
- [x] T050 [US3] Ajustar Acceso a la maqueta aprobada y adaptar la verificación en dos pasos con seis casillas.
- [x] T051 [US3] Reorganizar Mi perfil con identidad, roles disponibles, pestañas, barra de guardado y tabla de sesiones con confirmaciones.
- [x] T052 [US3] Mostrar Mis reservas para todas las cuentas, crear solo desde una oferta y enlazar la operación al panel cuando corresponda.
- [x] T053 [US2] Homogeneizar formularios públicos y de cuenta con la base visual de la Fase 4.
- [x] T054 [US2] Revisar las correcciones con Andre en claro, oscuro y celular tras las pruebas afectadas y el CI del PR, en la copia local aislada. Aprobado por Andre el 2026-12-12.

---
## FASE 5 — Panel de administración (PR #5 · `US5`)

**Goal**: Aislar las 5 vistas administrativas bajo su propio menú lateral colapsable, integrar los gráficos `G-08` y `G-09` (con aislamiento estricto sin precios ni stock), eliminar textos «TEST/ficticio» y proteger todas las acciones destructivas en rojo con confirmación modal.  
**Independent Test**: Ingresar como revisor con 2FA a las 4 rutas `/admin/*`, verificar menú lateral sin barra pública, gráficos reales, puerta 2FA y confirmaciones rojas en rechazar, suspender y desactivar producto.

- [x] T035 [US5] Crear wrapper de menú lateral administrativo reutilizable (compuesto con `SidebarLayout` y enlaces autorizados por el servidor, con enlace discreto para volver a la web pública) e integrarlo en las rutas `/admin/*` en `frontend/src/app/AppShell.jsx` y `frontend/src/app/AdminSidebar.jsx`. Aprobado por Andre el 2026-12-12.
- [x] T036 [P] [US5] Rediseñar `frontend/src/pharmacies/PlatformApplications.jsx` (eliminar textos «Panel TEST»/«ficticio»/«en TEST», consolidar `OBSERVADA` en chip ámbar, agregar gráfico `G-08a` de solicitudes por estado, detalle maestro-detalle limpio y `ConfirmDialog` rojo en «Rechazar»). Aprobado por Andre el 2026-12-12.
- [x] T037 [P] [US5] Rediseñar `frontend/src/pharmacies/PlatformPharmacies.jsx` (gráfico donut `G-08b` Activas vs Suspendidas, tarjetas de estado, línea de tiempo de auditoría y `ConfirmDialog` rojo obligatorio en «Suspender farmacia»). Implementado; aprobado por Andre el 2026-12-13.
- [x] T038 [P] [US5] Rediseñar `frontend/src/geolocation/LocationReview.jsx` (pestañas/filtros limpios, alertas de distancia en ámbar, tarjetas de historial y `ConfirmDialog` rojo cuando la decisión elegida es «Rechazar»). Implementado; aprobado por Andre el 2026-12-13.
- [ ] T039 [P] [US5] Rediseñar `frontend/src/inventory/CatalogReview.jsx` (puerta 2FA estilizada, `Tabs` Propuestas/Importaciones, gráfico `G-09a` pendientes por farmacia, `ResponsiveTable`, bloque de muestra aleatoria destacado y `ConfirmDialog` rojo para rechazar lote o ficha) y `frontend/src/inventory/AdminImportsPanel.jsx` (gráfico `G-09b` de actividad de importaciones sin precios ni stock, `ResponsiveTable` y `ConfirmDialog` rojo para «Desactivar producto») Implementado; pendiente de revisión de Andre.
- [ ] T040 [US5] Actualizar pruebas administrativas afectadas (`frontend/tests/pharmacies/platform-*.test.jsx`, `frontend/tests/pharmacy-suspension.test.jsx`, `frontend/tests/f072/revision-ubicaciones.test.jsx`, `frontend/tests/inventory/f022-catalog-ui.test.jsx`, `frontend/tests/inventory/direct-import-034b.test.jsx`) y agregar pruebas de menú lateral admin, gráficos `G-08`/`G-09` y confirmaciones destructivas en `frontend/tests/pharmacies/admin-redesign-037.test.jsx` Implementado; pendiente de revisión de Andre.
- [ ] T041 [US5] Ejecutar `npm run check`, `npm run build` y suites administrativas; abrir PR de Fase 5, verificar CI verde y obtener revisión visual de Andre en navegador (claro, oscuro y 375 px)

---

## FASE 6 — Pulido final, ambos modos, celular, accesibilidad y rendimiento (PR #6)

**Goal**: Eliminar restos heredados, auditar las 26 pantallas en claro, oscuro y móvil (375 px), ampliar pruebas automatizadas de contraste AA y teclado, medir rendimiento/bundle sin CDN y completar la aceptación humana de Andre.  
**Independent Test**: Suite completa Vitest + Playwright `a11y` (claro, oscuro, móvil, teclado y 0 peticiones CDN) + E2E funcional en copia aislada `3001/5174` con Redis propio, todo en verde.

- [ ] T042 Retirar definitivamente estilos muertos heredados de `frontend/src/style.css` (confirmando 0 referencias y 0 estilos duplicados) y auditar las 26 pantallas en modo claro, modo oscuro, móvil (`375×812`) y tableta (`768×1024`) corrigiendo cualquier desborde, sombra o espaciado
- [ ] T043 [P] Ampliar pruebas automatizadas de accesibilidad (`axe-core` WCAG 2.1 AA en claro y oscuro en las 4 áreas: público, cuenta, farmacia y admin; objetivos táctiles ≥ 44 px; 0 peticiones a CDN externos; `prefers-reduced-motion`) en `frontend/e2e/a11y.spec.js`
- [ ] T044 [P] Agregar prueba automatizada dedicada de navegación por teclado (`Tab`, `Shift+Tab`, `Enter`, `Escape`, flechas en `Tabs`, `ThemeSwitcher`, `SuggestBox`, `WhereDialog`, `SidebarLayout` móvil, `ChatBubble` y `ConfirmDialog`) en `frontend/e2e/keyboard-037.spec.js`
- [ ] T045 Medir y registrar tamaños reales del bundle de producción (`npm run build`), verificar incremento JS gzipped ≤ 45 KB por gráficos+íconos y aplicar `React.lazy` si algún gráfico/panel excede el presupuesto, sin cambiar lógica ni API
- [ ] T046 Ejecutar verificación integral: `npm run check`, `npm run build`, contratos OpenAPI, suite unitaria completa de frontend (`frontend/tests/`) y E2E Playwright (`a11y`, `keyboard-037`, `f081-experience`, `f011-identity`, `f022-catalog`, `f041-reservations`, `fractional-sale`) contra copia aislada `3001/5174` con Redis propio; registrar resultados reales en `specs/037-rediseno-frontend/evidence.md`
- [ ] T047 Actualizar `docs/seguimiento/ESTADO.md` con los resultados reales de las 6 fases y abrir PR de Fase 6 con CI verde
- [ ] T048 **Aceptación humana final de Andre** (NUNCA autoaprobar): revisión integral en navegador (claro, oscuro, celular y escritorio) y registro de veredicto en `specs/037-rediseno-frontend/acceptance.md` (despliegue a producción queda aparte con autorización expresa)

---

## Dependencies & Execution Order

- **Bloqueo inicial**: `T001` requiere aprobación expresa de Andre sobre la Etapa `037a` y decisiones `D-01`–`D-05`.
- **Orden secuencial entre fases (1 PR por fase)**: `Fase 1 (T001–T010)` → `Fase 2 (T011–T018)` → `Fase 3 (T019–T025)` → `Fase 4 (T026–T034)` → `Fase 5 (T035–T041)` → `Fase 6 (T042–T048)`.
- **Paralelismo interno**: Dentro de cada fase, las tareas marcadas `[P]` tocan archivos independientes y pueden desarrollarse en paralelo una vez completado el prerequisito de fase.
- **Total de tareas**: **58 tareas** (`10` en Fase 1, `8` en Fase 2, `7` en Fase 3, `9` en Fase 4, `7` en Fase 5, `7` en Fase 6, `6` de corrección y `4` del hub de Mi cuenta).

## Corrección parte pública, tanda A · 2026-12-13

- [x] Corregir contención y ejes de conteo en gráficos G-01 a G-09; precios mantienen decimales.
- [x] Adaptar Inicio y Búsqueda a las maquetas aprobadas con capacidades existentes; aprobado por Andre el 2026-12-13.
- [x] Verificar CI y obtener revisión de Andre: aprobado el 2026-12-13.

## Mejora «Mi cuenta» · 2026-12-13

- [x] T055 [US3] Convertir `Mi perfil` en el centro de cuenta con identidad, navegación agrupada y panel de datos personales, seguridad, sesiones, avisos e invitaciones; conservar los componentes y guardado existentes. Redirigir la ruta antigua de cuenta autenticada a `Mi perfil`.
- [x] T056 [US1] Limitar el menú desplegable a Mi perfil, Mis reservas, Panel de farmacia según membresía y Administración según capacidades; enlazar Administración a la primera ruta devuelta por `adminNavigationFor` y ocultar el menú lateral administrativo vacío.
- [ ] T057 [US3] Agregar pruebas de visibilidad, precarga del perfil, contadores disponibles, rutas, menú desplegable y diseño responsivo; ejecutar solo pruebas afectadas, `npm run check` y build del frontend; registrar evidencia, crear commits, abrir PR y verificar CI 4/4. Local: 3 archivos afectados 23/23, suite `test:coverage` 181 archivos/1.069 pruebas + 1 omitida, frontend 79/79/413, check y build OK. PR #69 abierto; CI de las correcciones pendiente. La aceptación visual queda pendiente de Andre.
- [x] T058 **Aceptación visual humana de Andre** en la copia de revisión, en claro, oscuro y 375 px. No autoaprobar. Aprobado por Andre el 2026-12-13 (PR #69, commit `9bcbd0b`).

## Fase 6a · Pulido del área Público · 2026-12-13

- [x] Burbuja FarmaIA: icono bajo 1280 px y espacio propio entre 1024 y 1279 px.
- [x] Mapa, opciones al pasar el cursor, tema del dispositivo en oscuro, campos del diálogo de ubicación y letra mínima de 14 px.
- [x] Revisión visual de Andre (375, 768, 1024–1279 y 1280 px; claro y oscuro). No autoaprobar. Aprobado por Andre el 2026-12-13 (PR #70, commit `e84d835`).

## Fase 6a · Pulido del área Panel de farmacia · 2026-12-13

- [x] Interruptores de permisos, textos ilegibles al pasar el cursor, chips ámbar, botón nativo del selector de archivo y letra mínima de 14 px.
- [x] Tamaños: menú lateral bajo 1024 px, burbuja FarmaIA, estados sin menú y columnas apiladas con FarmaIA abierta.
- [x] Gráficos: ejes y leyenda a 14 px, total del anillo centrado y alto reservado al cargar.
- [x] Textos: tiempo restante en «X h Y min», motivos sin códigos internos, horario de hoy según Lima.
- [x] Revisión visual de Andre: aprobada el 2026-12-13 en la copia local (commit `8046974`, PR #73).

## Fase 6a · Pulido de las áreas Administración y Cuenta · 2026-12-13

- [x] Administración: hover legible en los filtros de ubicaciones, chips con `StatusBadge`, tipo de documento legible, fechas sin segundos y recargas sin vaciar la pantalla.
- [x] Catálogo: aprobar y vincular en lote piden confirmación; cambiar la selección descarta la muestra y el rechazo por lote abiertos.
- [x] Cuenta: hover legible en el menú de Mi perfil, sesiones como tarjetas entre 1100 y 1279 px con FarmaIA abierta, vencimiento solo en reservas abiertas o expiradas y fallos de invitación anunciados como error.
- [x] Revisión visual de Andre: aprobada el 2026-12-13 en el navegador (commit `8471144`, PR #74). La corrección posterior de la última invitación quedó verificada solo con pruebas.

## Limpieza final (no en el PR #70)

- [x] T059 Borrar `frontend/src/assistant/AssistantView.jsx` y `ConversationView.jsx` con sus pruebas (decisión de Andre, 2026-12-13). Condición previa: confirmar con `rg` que nadie los importa fuera de sus pruebas y que la redirección de `/assistant` a `/search` (PR #68) sigue en verde en `frontend/tests/app/assistant-redirect.test.jsx`. También `frontend/src/pharmacies/PharmacyDashboard.jsx` (decisión de Andre, PR #73), confirmando antes con `rg` que nadie lo importa.
  - Nota 2026-12-14 (búsqueda v2): al quitar la sección «Comparación de ofertas» quedan sin uso las reglas `.comparison-panel`, `.comparison-list` y `.comparison-card*`; la tarjeta nueva deja sin uso `.offer-header`, `.offer-product`, `.offer-identity`, `.offer-unit-ref`, `.offer-option-item--envase` y `.search-map-footer`. **No se borraron**; pendiente de decisión de Andre. Al retirar después el gráfico plegado (decisión de Andre, 2026-12-14) quedan sin uso `mapOfferPriceComparison` (solo lo llama su prueba) y `.search-price-chart`; `ChartCanvas` sigue en uso. Andre decidió dejar estos estilos y piezas para una limpieza aparte.
- [x] Estilos sin uso: 48 reglas y 61 selectores retirados de `screens.css` y `components.css`.
- [x] `frontend/src/style.css` borrado (decisión de Andre, 2026-12-13): `rg` no encontró quién lo importara; `check`, `build` y suite correctos.
- [x] Revisión visual de Andre: aprobada el 2026-12-13 en el navegador (commit `154eba8`, PR #75).

**Fase 6a completada** el 2026-12-13 (PR #70, #73, #74 y #75). `T046`–`T048` siguen pendientes.

## Fase 6b · Pendientes

- [ ] `scripts/f025/browser-public.mjs` (lo usa `run-browser-container.mjs`): revisar junto con los verificadores antiguos.
- [ ] `frontend/src/assistant/assistant-client.js` quedó sin uso: borrarlo con su prueba y ajustar el grupo `ui` de `scripts/f06/check.mjs`, que quedaría vacío. Confirmar antes con `rg`.
- [ ] Verificadores y E2E antiguos que abren `/assistant` o `/assistant/conversation` (redirigidas desde el PR #68): `f061.spec.js`, `browser-local.mjs`, `demo/smoke.mjs`, `run-f061-regression-linux.mjs`, `f061/run-browser-linux.mjs` y `f025/browser-public.mjs`.
- [ ] Estabilizar la prueba «el trabajador ve solo sus tareas» de `f081/panel.test.jsx`: a veces comprueba la llamada antes de que ocurra.
- [ ] T060 Mostrar los estados en texto normal («Pendiente», «Confirmada», «Revocada») en vez de los códigos en mayúsculas de la cola de reservas y de Personal. Requiere actualizar las pruebas E2E. Incluye también «Mis reservas» del comprador, que muestra `PENDIENTE`, `CONFIRMADA`, etc. (lo comprueban `f04.spec.js`, `f08/reservations-integration.spec.js` y `f08/reservations.test.jsx`).

## E2E previas al despliegue · 2026-12-14

Resultado en `evidence.md`, sección 20. `T046` sigue pendiente: falta una corrida única en verde y `keyboard-037` no existe.

- [x] Verificar en un equipo sin carga: `f081` caso 8 y `f021` casos «ambigüedad» y «archivo que no se abre» (3/3, `evidence.md` 20).
- [ ] Backend: unificar el motivo de los movimientos de la importación directa para que el historial muestre los cambios.
- [ ] Decidir si la importación directa debe permitir guardar perfiles de columnas.

## Búsqueda v2 · maqueta `maquetas/busqueda-v2.html` · 2026-12-14

Encargo de Andre: las dos etapas en un solo PR (rama `feat/037-busqueda-v2`). Solo frontend.

- [x] T061 [US2] Tarjeta de oferta compacta con forma de compra elegida, «Cómo llegar» y reserva por nivel sin cambios de cálculo ni de envío.
- [x] T062 [US2] Lista que baja con la página (dos por fila), «Mostrar 20 más» con la paginación de la API, barra de precio de dos manijas que filtra al soltar y página hasta 1400 px.
- [x] T063 [US2] Bandeja «Comparando N» y diálogo de comparación por precio por unidad, en lugar de la sección y el gráfico del final.
- [x] T064 **Aceptación visual humana de Andre** en la copia de revisión. No autoaprobar. Aprobado por Andre el 2026-12-14 (PR #78, commit `899e840`).
