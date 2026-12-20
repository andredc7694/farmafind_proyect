# Evidence: Spec 037 — Rediseño integral del frontend (Fase 1)

## Mejora «Mi cuenta» · 2026-12-13

- Rama `feat/037-mi-cuenta-hub`, clon aislado fuera del repositorio principal, desde `main` en `e51ed817`. Se reemplazaron las pestañas de perfil por un hub con identidad y menú agrupado. `Mis reservas` enlaza a `/reservations`; `Mis invitaciones` usa la lista ya existente y solo aparece cuando devuelve invitaciones; el Panel se muestra para membresías de farmacia y Administración enlaza a la primera sección autorizada por `adminNavigationFor`. El menú desplegable queda limitado a esos accesos, perfil, reservas y cierre de sesión. Rutas admin sin enlaces autorizados no muestran una barra lateral vacía.
- Visibilidad: admin de plataforma sin membresía de farmacia no ve el Panel; admin con membresía sí. La regla usa las membresías existentes. No se creó API ni se alteraron permisos.
- Datos del perfil: el formulario precarga `displayName` y `phone` del perfil propio existente. La tarjeta usa el correo cuando falta el nombre. `OwnProfile`/`GET /api/v1/me/profile` no entrega fecha de creación de cuenta; se omite. No se consultó la base de la copia para leer la fila de reviewer.037: el frontend no sintetiza ni reemplaza `displayName`, por lo que un valor vacío en el formulario corresponde al valor vacío devuelto por ese endpoint; el valor almacenado de esa cuenta queda sin verificación directa.
- Contadores: sesiones muestra el total ya cargado por la vista; invitaciones muestra el total de la respuesta existente usada para determinar visibilidad; reservas omite contador porque esta pantalla no carga sus datos. «Último acceso» usa `lastUsedAt` de la sesión actual si existe. «Segundo factor» solo aparece cuando la sesión expone `mfaRequirement` (Activado para `ACTIVE`, No activado para los otros estados presentes). No hay campo de creación de cuenta disponible.
- Pruebas afectadas: `npm exec -- vitest run frontend/tests/f011-profile.test.jsx frontend/tests/f081/navigation.test.js frontend/tests/f082/identity-visibility.test.jsx frontend/tests/pharmacies/platform-navigation.test.jsx` — **4 archivos, 38/38 pruebas en verde** (un primer intento tuvo 2 fallos en aserciones que esperaban el menú anterior; se actualizaron y la siguiente ejecución pasó).
- `npm run check` — **OK**, 415 archivos JS, TypeScript estricto y límites modulares correctos.
- Build (`VITE_APP_MODE=bootstrap npm run build --workspace @farmafind/frontend`) — **OK**; JavaScript principal 621.86 kB (183.92 kB gzip), CSS 130.76 kB (27.79 kB gzip). Vite reporta el aviso informativo de chunk JS principal mayor a 500 kB.
- `npm ci`: instaló 342 paquetes; npm informó una vulnerabilidad crítica en el árbol auditado. No se ejecutó `npm audit fix` ni se cambió el lockfile.
- Sin Playwright, E2E ni inspección visual automatizada. Revisión humana de Andre en claro, oscuro y 375 px pendiente. CI/PR y copia de revisión pendientes.
- Sin cambios en API, backend, `notifications/`, SQL, permisos, lógica de guardado, producción, DEMO o configuración local protegida. No se leyó `cuentas.local.json` ni se accedió a PostgreSQL/Redis de la copia.

**Fecha**: `2026-12-12`  
**Rama / Worktree**: `feat/037-rediseno-frontend` en `.cache/wt-037-rediseno-frontend` (desde `main` `71c9768`)  
**Alcance ejecutado**: **Fase 1 (`T001`–`T009`, `T010` en PR pendiente de revisión visual de Andre)** — Sistema de diseño Arctic Cyan, arquitectura CSS única, componentes base y avanzados, wrapper `chart.js` v4, 11+1 ilustraciones SVG de formas farmacéuticas, navegación por rol (`D-04 = A`), menú lateral colapsable, tema claro/oscuro/sistema y estilo base de la burbuja FarmaIA.  
**Reglas preservadas**: `0` cambios en `backend/`, `notifications/` ni migraciones SQL; `0` peticiones a CDN externos; `0` secretos; costo `US$0`; sin tocar DEMO (`3000/5173`), Redis `56379`, `farmafind_f01_test` ni producción.

---

## 1. Verificación estática, arquitectura, contratos y auditoría

| Verificación | Comando | Resultado real |
|---|---|---|
| Comprobación estática y límites modulares | `npm run check` | **OK** (`403` archivos JS, TypeScript estricto y límites modulares correctos) |
| Arquitectura integrada | `node scripts/f00/check-architecture.mjs --integrated` | **OK** (`0` violaciones) |
| Contratos OpenAPI | `verify:contracts`, `f011`, `f041`, `f081` | **OK** (`41` + `26` + `3` + `3` operaciones verificadas) |
| Dependencias frontend (`@fontsource-variable/inter`, `lucide-react`, `chart.js`) | `npm audit --workspace @farmafind/frontend` | **OK** (`0` vulnerabilidades) |
| Búsqueda de URLs CDN en `frontend/src` y `frontend/index.html` | `Select-String` sobre Google Fonts / unpkg / jsDelivr / cdnjs | **OK** (`0` coincidencias) |

---

## 2. Tamaño del paquete de producción (ANTES vs DESPUÉS)

Build de producción ejecutado con `VITE_APP_MODE=bootstrap` y `VITE_PUBLIC_SEARCH_PATH=/api/v1/busquedas` (`npm run build --workspace @farmafind/frontend`):

| Artefacto | ANTES (base `95f198c`) | DESPUÉS (Fase 1) | Variación |
|---|---:|---:|---:|
| `dist/index.html` | `0.62 kB` (`0.38 kB` gzip) | `0.78 kB` (`0.42 kB` gzip) | `+0.04 kB` gzip |
| `dist/assets/index-*.css` | `56.53 kB` (`15.12 kB` gzip) | `73.64 kB` (`18.12 kB` gzip) | `+3.00 kB` gzip |
| `dist/assets/index-*.js` | `495.43 kB` (`150.34 kB` gzip) | `513.83 kB` (`156.27 kB` gzip) | **`+5.93 kB` gzip** (muy por debajo del presupuesto ≤ `45 kB` gzip) |
| `dist/assets/leaflet-src-*.js` | `149.90 kB` (`43.48 kB` gzip) | `149.90 kB` (`43.48 kB` gzip) | `0.00 kB` |
| Fuente Inter local (`.woff2`, servida del propio sitio) | `0` archivos | `latin` `48.37 kB`, `latin-ext` `85.16 kB` (+ subsets opcionales cargados solo bajo `unicode-range`) | `0` peticiones CDN |

---

## 3. Pruebas reales ejecutadas (Vitest)

| Suite | Comando | Resultado real |
|---|---|---|
| Suite unitaria completa de frontend (mismo filtro que CI) | `node node_modules/vitest/vitest.mjs run frontend/tests/ --exclude '**/*.spec.js'` | **71/71 archivos · 362/362 pruebas pasadas** (`0` fallos, `0` omitidas) |
| Contraste WCAG AA claro y oscuro (`tokens.css` real) | `frontend/tests/f081/contrast.test.js` | **5/5 pasadas** (todos los pares Arctic Cyan y heredados ≥ 4.5:1 / 3:1 en ambos modos; paridad exacta `dark` = `prefers-color-scheme: dark`) |
| Navegación por rol (`D-04 = A`) y `Mi farmacia` | `frontend/tests/f081/navigation.test.js`, `frontend/tests/f071/mi-farmacia.test.jsx`, `frontend/tests/pharmacies/platform-navigation.test.jsx` | **9/9 + 11/11 + 3/3 pasadas** |
| Sistema de diseño Spec 037 (componentes, teclado, `reduced-motion`, 16 formas SVG, gráficos) | `frontend/tests/design/design-system-037.test.jsx` | **8/8 pasadas** (4 colores semánticos en `StatusBadge`, 16 formas → 11+1 SVG, navegación con flechas/Home/End en `Tabs`, `Stepper`/`ResponsiveTable`/`EmptyState`/`Skeleton`/`KpiCard`/`Toast`/`ConfirmDialog`, `SidebarLayout` colapsable + cajón móvil + `Escape` + retorno de foco, `ChartCanvas` sin animación bajo `prefers-reduced-motion: reduce` + tabla accesible, mappers `G-01`–`G-09`, verificación CSS `prefers-reduced-motion` y objetivos táctiles ≥ 44 px) |
| Tema y burbuja FarmaIA | `frontend/tests/f081/theme.test.jsx`, `frontend/tests/f081/chat-bubble.test.jsx`, `frontend/tests/f081/chat-bubble-035.test.jsx` | **9/9 + 11/11 + 2/2 pasadas** |
| Panel de farmacia con `SidebarLayout` | `frontend/tests/f081/panel.test.jsx` | **7/7 pasadas** |

---

## 4. Copia local aislada para revisión visual de Andre (`T010`)

- **Puertos y contenedores aislados**: Web `http://127.0.0.1:5174`, API `http://127.0.0.1:3001`, PostgreSQL 18.6 efímero en `127.0.0.1:55432` (**82/82 migraciones**, **Gate 6 = `0`** sobre 74 funciones `SECURITY DEFINER`), Redis 7 efímero en `127.0.0.1:16389`.
- **Comprobación HTTP real**: `GET http://127.0.0.1:5174/` -> `200`, `GET http://127.0.0.1:3001/health` -> `200`, `GET http://127.0.0.1:3001/api/v1/busquedas?q=paracetamol` -> `200`.
- **Entornos protegidos intactos**: DEMO (`3000/5173`), Redis `56379`, `farmafind_f01_test`, `.cache/f025-docker/mfa-key.local.txt` y producción no fueron tocados.

---

# Fase 2 — Parte pública y FarmaIA ordenada (`T011`–`T018`)

**Fecha**: `2026-12-12`  
**Rama / Worktree**: `feat/037-fase2-parte-publica` en `.cache/wt-037-fase2-parte-publica` (desde `main` `3d593d6`, tras merge commit de PR #56)  
**Alcance ejecutado**: `T011`–`T017` completadas (`T018` en PR con CI y copia aislada para revisión visual de Andre).  
**Reglas preservadas**: `0` cambios en `backend/`, `notifications/`, contratos OpenAPI ni SQL; `0` CDN; `0` secretos; costo `US$0`.

## 5. Verificación estática, contratos y tamaño del paquete (Fase 2 · incluye Opción A)

| Verificación | Resultado real |
|---|---|
| `npm run check` | **OK** (`404` archivos JS, TypeScript estricto y límites modulares correctos) |
| `node scripts/f00/check-architecture.mjs --integrated` | **OK** (`0` violaciones) |
| Contratos OpenAPI (`verify:contracts`, `f011`, `f041`, `f081`) | **OK** (`41` + `26` + `3` + `3` operaciones verificadas) |
| Build Vite (`dist/assets/index-*.js`) | `541.83 kB` (`163.57 kB` gzip; `+7.30 kB` gzip respecto a Fase 1) |
| Build Vite (`dist/assets/ChartCanvas-*.js`, carga diferida `React.lazy`) | `178.58 kB` (`62.23 kB` gzip; cargado solo bajo demanda al mostrar gráficos) |
| Build Vite (`dist/assets/index-*.css`) | `80.14 kB` (`19.11 kB` gzip; `+0.99 kB` gzip respecto a Fase 1) |

## 6. Pruebas reales ejecutadas (Fase 2 · incluye Opción A)

- Suite completa de frontend (`frontend/tests/`, excl. `*.spec.js`): **71/71 archivos · 361/361 pruebas en verde** (retirada `NearbyPharmacies.jsx` y su suite obsoleta `f081/nearby.test.jsx`; conservadas pruebas de privacidad de `createGeolocationClient`, `PharmacyMap`, `PharmacyDirections` y `LocationAdmin`; actualizadas pruebas de navegación pública a 3 enlaces y enlace FarmaIA -> `/search?vista=mapa`).
- Nueva suite `public-redesign-037.test.jsx` (**6/6**): verifica portada sin textos demo/Bootstrap con SVG propio y enlaces a `/search?vista=mapa`, redirección `redirectLegacyMapPath` (`/search/mapa` y `/mapa` -> `/search?vista=mapa` preservando parámetros), `OfferCard` con ilustración SVG automática por `formaFarmaceutica` (`tablet`/`bottle`), venta fraccionada + equivalencia referencial, horario semanal completo desplegable + enlace «Ver destino en OpenStreetMap», gráfico `G-01` plegable y en comparación (`D-05 = A`), modo mapa sin medicamento en `PublicSearch` con endpoints F07 + radio `5/10/20 km` (sin lat/lon manuales, con consentimiento y distancia lineal estimada) y `ChatBubble` con respuesta ordenada.

---

# Fase 3 — Cuenta, seguridad y reservas del cliente (`T019`–`T025`)

**Fecha**: `2026-12-12`  
**Rama / Worktree**: `feat/037-fase3-cuenta` en `.cache/wt-037-fase3-cuenta` (desde `main` `35b3e77`, tras merge commit de PR #57)  
**Alcance ejecutado**: `T019`–`T024` completadas (`T025` en PR con CI y copia local aislada para revisión visual de Andre).  
**Reglas preservadas**: `0` cambios en `backend/`, `notifications/`, contratos OpenAPI ni SQL; `0` CDN; `0` secretos; costo `US$0`; ninguna pantalla legada eliminada sin consulta previa.

## 7. Verificación estática, contratos y tamaño del paquete (Fase 3)

| Verificación | Resultado real |
|---|---|
| `npm run check` | **OK** (`405` archivos JS, TypeScript estricto y límites modulares correctos) |
| `node scripts/f00/check-architecture.mjs --integrated` | **OK** (`0` violaciones) |
| Contratos OpenAPI (`verify:contracts`, `f011`, `f041`, `f081`) | **OK** (`41` + `26` + `3` + `3` operaciones verificadas) |
| Build Vite (`dist/assets/index-*.js`) | `553.89 kB` (`166.43 kB` gzip; `+2.86 kB` gzip respecto a Fase 2) |
| Build Vite (`dist/assets/ChartCanvas-*.js`, lazy) | `178.58 kB` (`62.23 kB` gzip) |
| Build Vite (`dist/assets/index-*.css`) | `82.40 kB` (`19.46 kB` gzip; `+0.35 kB` gzip respecto a Fase 2) |

## 8. Pruebas reales ejecutadas (Fase 3)

- Suite completa de frontend (`frontend/tests/`, excl. `*.spec.js`): **72/72 archivos · 367/367 pruebas en verde** (actualizadas aserciones de «contraseña» en `f011-recovery`, `f011-profile`, `f011-staff-create`, `f083/perfil-guardado` y confirmación al rechazar invitación en `f011-invitations`).
- Nueva suite `frontend/tests/identity/account-redesign-037.test.jsx` (**6/6**): verifica `Stepper` de 2 pasos y terminología «contraseña» en `PasswordReset` y `ForcedPasswordChange`, contenedor blanco seguro del QR 2FA en modo oscuro (`data-qr-safe="light"`), confirmación modal destructiva en rojo al cancelar en `OwnReservations` y al rechazar en `MyInvitations`, estado vacío ilustrado de reservas e ilustración SVG + pills sincronizadas de nivel en `CreateReservation`.

---

# Fase 4 — Panel de farmacia y consolidación de rutas Opción 2 (`T026`–`T034`)

**Fecha**: `2026-12-12`  
**Rama / Worktree**: `feat/037-fase4-panel-farmacia` en `.cache/wt-037-fase4-panel-farmacia` (desde `main` `bed5b57`, tras merge commit de PR #58)  
**Alcance ejecutado**: `T026`–`T033` completadas (`T034` en PR con CI y copia local aislada con datos para gráficos pendiente de revisión visual de Andre).  
**Auditoría previa Opción 2 (verificada en backend y frontend)**: `canManageLocalWorkers` exige la misma combinación (`DUENO`/`ADMINISTRADOR` + `ACTIVA` + `membership.manage`) en `MembershipAdmin` y `StaffAdmin`, y `StaffAdmin` cubre el 100 % de las acciones de `MembershipAdmin` (`PATCH /memberships/:id` + alta/invitaciones/permisos/contraseña temporal); `/ubicacion` comparte exactamente `LocationAdmin` en `Mi farmacia` (`GEO_LOCATION_PROPOSE`/`GEO_LOCATION_REVIEW`) y `/inventory` exige `inventory.read`, mientras `/farmacias/panel` además permite secciones parciales (`importar`, `historial`). Cero pérdida de acceso ni acciones para ningún rol o delegación.  
**Reglas preservadas**: `0` cambios en `backend/`, `notifications/`, contratos OpenAPI ni SQL; `0` CDN; `0` secretos; costo `US$0`.

## 9. Verificación estática, contratos y tamaño del paquete (Fase 4)

| Verificación | Resultado real |
|---|---|
| `npm run check` | **OK** (`407` archivos JS, TypeScript estricto y límites modulares correctos) |
| `node scripts/f00/check-architecture.mjs --integrated` | **OK** (`0` violaciones) |
| `npm run check:config` | **OK** (`35/35` pruebas de configuración y seguridad) |
| Contratos OpenAPI (`verify:contracts`, `f011`, `f022`, `f041`, `f081`) | **OK** (`41` + `26` + `7` + `3` + `3` operaciones verificadas) |
| Build Vite (`dist/assets/index-*.js`) | `581.70 kB` (`173.29 kB` gzip; `+6.86 kB` gzip respecto a Fase 3) |
| Build Vite (`dist/assets/ChartCanvas-*.js`, lazy) | `178.58 kB` (`62.22 kB` gzip; cargado solo bajo demanda) |
| Build Vite (`dist/assets/index-*.css`) | `86.62 kB` (`20.10 kB` gzip; `+0.64 kB` gzip respecto a Fase 3) |

## 10. Pruebas reales ejecutadas (Fase 4)

- Suite completa de frontend (`frontend/tests/`, excl. `*.spec.js`): **73/73 archivos · 376/376 pruebas en verde** (actualizadas pruebas de «contraseña temporal» y confirmación en `f011-invitations`, `f011-recovery`, `f011-staff-create`, `f011-staff-login-hint` y retiro de banner TEST/DEMO en `f08/geolocation`).
- Nueva suite `frontend/tests/pharmacies/pharmacy-panel-redesign-037.test.jsx` (**9/9**): verifica redirección `redirectLegacyPanelPath` (`/inventory` → `/farmacias/panel?seccion=inventario`, `/ubicacion` → `/farmacias/panel?seccion=farmacia` preservando query y hash), acceso por rol (`DUENO`, `ADMINISTRADOR`, `TRABAJADOR` con delegaciones parciales y fallback seguro), enlace «Ir a mi panel de farmacia» en `/identity` sin duplicar `MembershipAdmin`/`StaffAdmin`, los 6 gráficos dinámicos (`G-02`–`G-07`) con aislamiento por capacidades, tabla responsiva + ilustración SVG + desglose fraccionado, `Stepper` de 4 pasos y `ConfirmDialog` rojo en «Falta física».

## 11. Ajuste de Inventario previo a la aprobación de Fase 4 (2026-12-12)

- El contenedor de `/farmacias/panel` y `/admin/*` usa el ancho disponible a la derecha del menú, con máximo de 1600 px. Se eliminó el límite adicional de 1240 px del panel de farmacia. Esto da el mismo ancho a las tablas de reservas, historial, movimientos y personal.
- Inventario muestra cinco columnas: Producto, Se vende por, Stock disponible, Estado y Acción. El detalle lateral contiene físico, comprometido, disponible, precios, mínimo por unidad, última revisión, movimientos autorizados y Editar. El panel captura foco, cierra con Escape y lo devuelve al disparador. A menos de 1100 px, `ResponsiveTable` muestra tarjetas. Cabeceras de tabla fijas y texto mínimo de 14 px.
- Pruebas afectadas: **3 archivos, 17/17**; prueba heredada `f021-panel-views`: **7/7**. Suite completa frontend tras el ajuste: **73/73 archivos, 377/377 pruebas**. `npm run check`: **OK**, 407 archivos JS y TypeScript estricto. Build con `VITE_APP_MODE=bootstrap` y `VITE_PUBLIC_SEARCH_PATH=/api/v1/busquedas`: **OK** (`index.js` 174.05 kB gzip, `index.css` 20.40 kB gzip, `ChartCanvas` diferido 62.23 kB gzip).
- Playwright real en copia aislada `3001/5174` (Chrome instalado): **1/1**. Verificó cinco cabeceras, ancho de página y tabla sin desbordamiento a 1280 px, contenido del panel al ancho disponible y tarjetas a 1099 px. PostgreSQL 18.6 efímero `55432`: **82 migraciones** en siete esquemas; 10 productos, 13 filas de inventario, 3 movimientos y 4 usuarios. Redis propio `16389`: `PONG`; HTTP API `/health` y web: `200`.
- La copia contiene dueño, trabajador delegado, cliente y admin, con tabletas fraccionadas, cápsulas, jarabe, crema, inhalador, stock bajo/sin stock y producto «Por completar». No se tocaron DEMO, Redis `56379`, producción ni `.env.production`. Commit `8331994` publicado en la misma rama del PR #59; CI **4/4 en verde** (2 controles estáticos/unitarios y 2 de PostgreSQL/RLS). PR abierto y `CLEAN`, sin merge. `T034` sigue pendiente de revisión y aceptación humana de Andre.

## 12. Fase 4b — refinamiento previo al merge (2026-12-12)

- El perfil privado queda oculto cuando el endpoint responde `404` (no disponible en este modo); red/`5xx` muestran el estado ilustrado con «Reintentar» y `200` presenta el formulario. No se modificaron backend, API, RLS, permisos ni SQL.
- Suite frontend (`frontend/tests/`, excl. `*.spec.js`): **74/74 archivos y 382/382 pruebas**. `npm run check`: **OK** (409 archivos JS). `npm run build` con `VITE_APP_MODE=bootstrap`: **OK**; advertencia informativa de chunk principal sobre 500 kB.
- E2E Playwright contra copia local `http://127.0.0.1:5174` y API `http://127.0.0.1:3001`: **1/1**; comprueba que el perfil privado no aparece ante `404`, cinco columnas, ausencia de scroll horizontal a 1280 px, menú escritorio/móvil y tarjetas bajo 1100 px.
- En la copia se verificó el perfil privado como `404` esperado y, con sesión normal del dueño, dos trabajadores con permisos distintos y una invitación pendiente. Las rutas de invitación están activas. No se usó el harness oficial: el contenedor, volumen y secreto local creados para ese intento se eliminaron; `.cache/` está ignorado y no queda archivo del harness en el árbol de trabajo.

## 13. Corrección visual posterior a la revisión de Fase 4b (2026-12-12)

- Menú lateral: una sola identidad de farmacia con nombre en dos líneas, subtítulo y pastilla «Activa»; contraído muestra iniciales. Ubicación: un estado, línea de tiempo compacta con checks, pin limpio y acción secundaria dentro de la tarjeta. Horario: fila por día, tarjeta bajo 1100 px, interruptor de 42 px sin superposición, vista semanal con columna fija para nombres. ConfirmDialog compartido respeta `open`, «Volver», Escape y clic fuera; cancelar solicitud explica la consecuencia.
- Suite completa frontend: **74/74 archivos, 384/384 pruebas**. Pruebas afectadas: **4/4 archivos, 35/35 pruebas**, incluida «Volver» sin cancelar. `npm run check`: **OK** (409 archivos JS). Build con `VITE_APP_MODE=bootstrap`: **OK** (`index.js` 176.82 kB gzip, CSS 22.32 kB gzip; aviso informativo de chunk >500 kB). E2E Playwright contra `3001/5174`: **1/1**.
- Revisión real en Chrome de la copia aislada, claro y oscuro a 1280 px y claro a 390 px: siete días, una identidad lateral, estado «Verificada» una vez, nombres y barras de vista semanal separados, sin scroll horizontal. La copia permanece en `http://127.0.0.1:5174`. Pendiente: aceptación visual de Andre; `T034` no se marca aprobada.

## 14. Menú lateral fijo en páginas largas (2026-12-12)

- `SidebarLayout` usa en escritorio la altura visible bajo la barra pública (`100dvh - 73px`); administración usa `100dvh` desde arriba. Cabecera y botón de contraer permanecen en los extremos del menú, y solo la lista de opciones se desplaza cuando falta altura. El pie público se oculta en el panel de farmacia para que menú y contenido terminen juntos, sin franja oscura ni línea suelta. En móvil, el cajón ocupa `100dvh`.
- E2E real en Chrome sobre copia aislada `3001/5174`: **1/1**. A 1280×500, baja hasta el final de Inventario, Horario y Personal en claro y oscuro y comprueba que el botón inferior sigue visible, que las opciones se desplazan dentro del menú y que el estado contraído conserva el botón. A 390 px comprueba el cajón a pantalla completa; a 1099 px, las tarjetas de Inventario. `npm run check`: **OK** (409 archivos JS). Build `VITE_APP_MODE=bootstrap`: **OK** (CSS 22.44 kB gzip; aviso informativo de chunk >500 kB). Suite frontend completa: **74/74 archivos, 384/384 pruebas**. Copia local activa en `http://127.0.0.1:5174`; PR #59 sin merge y pendiente de aceptación visual.

## 15. Duraciones legibles en el Horario (2026-12-12)

- El editor calcula duraciones en minutos enteros y usa una sola función de formato para la fila, la vista semanal y el total: horas exactas como `13 h`, minutos adicionales como `5 h 5 min`, día cerrado como `0 h`, y semana como `70 h 5 min`. No cambió el guardado ni la validación.
- Las filas reservan 92 px para la duración, separados de los 36 px del botón de copiar; la columna de horas de la vista semanal reserva 90 px y no permite saltos de línea. La vista semanal se apila bajo 1200 px para mantener el espacio de las filas.
- Suite frontend completa: **74/74 archivos, 385/385 pruebas**, incluida la prueba de Horario **12/12** con los cuatro casos de duración. E2E Chrome contra `3001/5174`: **1/1**, con comprobación de texto, separación geométrica de duración y botón, centrado vertical y ausencia de salto de línea en la vista semanal. `npm run check`: **OK** (409 archivos JS). Build con `VITE_APP_MODE=bootstrap`: **OK** (CSS 22.46 kB gzip; advertencia informativa de chunk >500 kB). En la copia, sábado 09:00–14:05 guardado con sesión normal del dueño: tras recargar se ven `5 h 5 min` y `70 h 5 min`.

## Fase 5b — 2026-12-12

- T037–T038: pruebas afectadas 17/17; npm run check correcto (410 JS y TypeScript estricto); build VITE_APP_MODE=bootstrap correcto.
- Copia HTTPS y API responden 200; sin revisión visual automática ni E2E. La segunda farmacia activa y propuesta pendiente quedan para preparación por Andre, según su decisión.

## Parte 2 — Mi cuenta como hub (2026-12-13)

- Lección: cuando un cambio modifica la estructura de rutas o menús, hay que correr la suite completa antes de abrir el PR. La primera validación solo cubrió los archivos directos del cambio y no detectó expectativas antiguas en otros tests.
- Reproducción inicial de los tres archivos que fallaron en CI: 4 fallos. Las dos fallas de invitaciones eran regresión real: callbacks por defecto inestables provocaban una segunda carga que vaciaba la invitación antes de aceptar/rechazar. Callback estable; se conserva la aserción de que `accept`/`decline` reciben `i1`.
- Los fallos de `perfil-guardado` y `pharmacy-panel-redesign-037` eran expectativas desactualizadas: el selector es ahora botón del menú vertical y el acceso al panel aparece como “Panel de farmacia” en Mi perfil y en el desplegable, condicionado a membresía de dueño/personal. Se actualizaron las consultas conservando las aserciones de confirmación y visibilidad por rol.
- Reproducción tras corrección: **3/3 archivos, 23/23 pruebas OK**. `npm run test:coverage` (suite local definida por el repositorio para CI, sin E2E): **181/181 archivos, 1.069 pruebas aprobadas y 1 omitida**; incluye frontend **79/79 archivos, 413/413 pruebas**. `npm run check`: **OK**, 415 archivos JS, TypeScript estricto y límites modulares. Build `VITE_APP_MODE=bootstrap npm run build --workspace @farmafind/frontend`: **OK**, JS principal 621,86 kB (183,94 kB gzip), CSS 130,76 kB (27,79 kB gzip), Canvas 178,66 kB (62,25 kB gzip); aviso informativo de chunk principal >500 kB.
- Una ejecución exploratoria directa de `vitest run --exclude '**/*.spec.js'` no usa los grupos del harness: terminó con 240 archivos aprobados, 40 omitidos y 6 suites con fallos (4 pruebas). Incluyó pruebas de bootstrap que requieren `backend/dist`, dos fixtures que exigen `F061_TEST_BASE_URL` y expectativas ajenas a estos archivos sobre versión de caché/búsqueda F02/F03. No se cambió ese código ni esas pruebas; la ejecución completa del harness del proyecto sí quedó en verde.

## Reserva de enlaces de cuenta durante carga (2026-12-13)

- Hallazgo de Andre: al resolverse la sesión antes que los permisos, el actor intermedio caía en cliente; eso mostraba temporalmente Mis reservas en la barra superior. La barra y el menú desplegable reemplazan los enlaces provisionales por placeholders del mismo tamaño hasta completar sesión y permisos.
- accountLinksFor y Mi perfil solo muestran Mis reservas a clientes y solicitantes; administradores, propietarios y trabajadores no reciben ese enlace. ProfilePage carga sus capacidades antes de montar el perfil y pasa la visibilidad de reservas según el actor final. No se guarda sesión en almacenamiento del navegador.
- Pruebas afectadas: 4 archivos, 43/43. `npm run test:coverage`: **181 archivos, 1.074 aprobadas y 1 omitida**, incluyendo frontend **79/79, 418/418**. `npm run check`: **OK**, 415 archivos JS, TypeScript estricto y límites modulares. Build con `VITE_APP_MODE=bootstrap npm run build --workspace @farmafind/frontend`: **OK**, bundle JS principal 624,19 kB (184,27 kB gzip), CSS 131,76 kB (27,95 kB gzip); aviso informativo de chunk principal >500 kB. CI remoto de `f8c9283`: **4/4 checks en verde**.

## Hallazgo de revisión visual de administración (2026-12-13)

- Hipótesis 1 confirmada: `AppShell` inicializaba sesión y permisos como vacíos; mientras las llamadas estaban pendientes, `adminNavigationFor(actor)` devolvía `[]` y el retorno temprano mostraba el layout centrado. Ahora hay estado explícito de carga de sesión/permisos; el shell conserva el diseño lateral y `SidebarLayout` presenta cuatro filas skeleton accesibles hasta conocer los permisos. Solo usa el layout centrado después de finalizar la carga sin enlaces autorizados.
- Hipótesis 2 confirmada: los enlaces laterales eran `<a href>` y provocaban una navegación completa. El frontend no incluye router ni mecanismo común de navegación cliente (solo `history.replaceState` para corregir URL); no se cambió el enrutamiento por exceder el alcance visual y requerir una decisión aparte.
- `frontend/tests/pharmacies/platform-navigation.test.jsx`: **6/6**; cubre sidebar+skeleton mientras la sesión y los permisos están pendientes, y ausencia del menú tras carga completa sin permisos. `npm run test:coverage`: **181/181 archivos, 1.070 aprobadas y 1 omitida**; frontend **79/79, 414/414**. `npm run check`: **OK**, 415 archivos JS y TypeScript estricto. Build frontend `VITE_APP_MODE=bootstrap`: **OK**, JS principal 623,21 kB (184,09 kB gzip), CSS 131,25 kB (27,87 kB gzip); aviso informativo de chunk principal >500 kB. Sin E2E/Playwright. CI remoto del nuevo commit pendiente.

## 16. Fase 6a · Área Público (2026-12-13)

Rama `feat/037-fase6a-publico`. Solo frontend. Auditoría por lectura de código y pruebas; **sin revisión visual ni E2E**. Las maquetas no están en el repositorio: por indicación de Andre, la referencia es el estado de `main` y no se cambió la composición.

### Corregido

- Burbuja FarmaIA: por debajo de 1280 px es solo el icono; entre 1024 y 1279 px tiene margen propio y, abierta, queda bajo la barra superior y el contenido se aparta y se apila.
- Mapa: sus capas ya no se superponen a la barra ni a la burbuja; «Reservar» del globo tenía texto azul sobre fondo azul; controles y atribución usan tokens y letra de 14 px; marcadores con tokens.
- Búsqueda: al pasar el cursor, las opciones de blíster y tableta, los filtros de presentación, «Más buscados» y «Usar mi ubicación» quedaban con texto ilegible.
- Tema «Según el dispositivo» en oscuro (`data-theme="system"`): los iconos de Inicio y el mapa mostraban los colores del modo claro.
- Campos de «¿Dónde buscas?» abiertos desde Inicio sin estilo propio; letra menor de 14 px en sugerencias, lema de la marca y etiqueta de tarjeta del asistente; textos de accesos rápidos que se salían de su tarjeta.

### Resultados reales (Windows local, worktree fuera del repositorio)

- `npm run check`: correcto (416 archivos).
- `npm run build` con `VITE_APP_MODE=bootstrap` y `VITE_PUBLIC_SEARCH_PATH=/api/v1/busquedas` (como el CI): correcto.
- `npm run test:coverage`: **182 archivos, 1069 pruebas correctas y 1 omitida**.
- `npx vitest run tests/bootstrap`: **11 archivos, 87 pruebas correctas**.
- Con el worktree dentro de `.cache`, la prueba «rechaza directorios fuera de .cache» de `f011-mailbox` fallaba por la ubicación; fuera del repositorio pasa.

### Pendiente o por decidir (Andre)

- Inicio usa violeta (icono de FarmaIA y paso 3), fuera de la paleta Arctic Cyan; aprobado en el PR #63, no se cambió.
- En celular, la vista de lista oculta la columna del mapa y con ella «Filtros de búsqueda» (presentación, rango de precio y abiertas). Es de composición; no se cambió.
- `AssistantView.jsx` y `ConversationView.jsx` no tienen ruta en la aplicación (solo pruebas usan la segunda). No se borraron.
- `AuthView.jsx` e `IdentityApp.jsx` no se editaron (PR #69). Los estilos de margen de la burbuja también alcanzan a Mi perfil: revisar al integrar #69.

### 16.1 Decisiones de Andre y segunda tanda (2026-12-13)

- Violeta: queda como acento de FarmaIA con `--farmaia-accent` y `--farmaia-accent-tint`; contraste ≥ 4.5:1 en claro y oscuro comprobado por la prueba de contraste. Esto cierra el punto del violeta de la lista anterior.
- Filtros en celular (≤ 760 px): en la vista de lista van antes de los resultados, plegados. En escritorio no cambian.
- Botón de FarmaIA bajo 1024 px: franja inferior propia con margen equivalente en el contenido; lo que se desplaza pasa detrás de la franja, no bajo un botón flotante. A 1280 px o más sigue flotante con su texto, como antes.
- `CLAUDE.md`: los worktrees se crean fuera del repositorio. `AGENTS.md` conserva la indicación anterior.
- Verificación real: `npm run check` correcto; build con las variables del CI correcto; `npm run test:coverage` **182 archivos, 1071 correctas y 1 omitida**; `tests/bootstrap` **87 correctas**. Sin revisión visual ni E2E.

### 16.2 Integración de main con el PR #69 (2026-12-13)

- Merge normal de `main` (incluye #69 y #71). Conflictos solo en `ESTADO.md`, `screens.css`, `tasks.md` y `evidence.md`: se conservaron ambos lados. La tarea de limpieza pasa de T055 a **T059** porque #69 ya usa T055–T058.
- Mi perfil: el margen de la burbuja, la franja inferior y la barra de cambios sin guardar le aplican; con la burbuja abierta entre 1024 y 1279 px el formulario pasa a una columna. Comprobado por lectura de CSS, sin revisión visual.
- `AGENTS.md` ya indica, como `CLAUDE.md`, que los worktrees van fuera del repositorio.

## 17. Fase 6a · Área Panel de farmacia (2026-12-13)

Rama `feat/037-fase6a-panel`. Solo frontend. Auditoría por lectura de código y pruebas; **sin revisión visual ni E2E**.

### Corregido

- Personal: los interruptores de permisos quedaban aplastados por la regla general de casillas; las pestañas del alta usan `Tabs`; sin acceso o sin conexión ya no queda en blanco.
- Inventario: el nombre del producto era ilegible al pasar el cursor; «Por completar» y «Bajo mínimo» salían grises en vez de ámbar; el detalle muestra motivos traducidos.
- Importación: botón nativo gris del selector de archivo; cifras de la vista previa pegadas a su nombre.
- Reservas: tiempo restante en «X h Y min»; motivo de cierre sin código interno; carga visible en el historial.
- Mi farmacia: texto fijo «Lunes a viernes 8:00–21:00» cambiado por el horario real del lunes; «Propuesta» ya no sale marcada sin propuesta.
- Panel: carga con el menú lateral reservado; estados sin menú con margen; bajo 1024 px la barra «Menú» queda bajo la cabecera y el cajón cerrado no recibe foco; la burbuja no tapa botones; con FarmaIA abierta se apilan columnas.
- Gráficos: texto de ejes y leyenda a 14 px, total del anillo centrado con leyendas de varias líneas y alto reservado al cargar (afecta a todo `ChartCanvas`).

### Resultados reales (Windows local, worktree fuera del repositorio)

- `npm run check`: correcto (417 archivos).
- `npm run build` con las variables del CI: correcto.
- `npm run test:coverage`: primera corrida con 1 fallo (`f081/panel.test.jsx` leía el aviso de carga); se ajustó la espera sin quitar aserciones. Segunda corrida: **183 archivos, 1092 pruebas correctas y 1 omitida**.
- Después de acotar una regla CSS a escritorio: `tests/bootstrap` y `frontend/tests/design`, **14 archivos, 113 correctas**.

### 17.1 Decisiones de Andre sobre el PR #73 (2026-12-13)

- Perfil privado sin «Dirección» repetida ni «Versión»; la versión se sigue enviando al guardar (comprobado en prueba con dos guardados).
- Historial de reservas solo con el chip; se actualizó el selector de `f041-reservations.spec.js` (E2E no ejecutado).
- Plantillas de permisos como botones secundarios.
- Horario: «Hoy: …» según el día de Lima, con mensaje cuando no hay horario guardado.
- 1100–1439 px: casillas de hora con ancho mínimo y vista semanal debajo; columnas de la tabla de inventario ajustadas entre 1100 y 1279 px. Calculado sobre el CSS, sin revisión visual.
- Verificación: `npm run check` y `npm run build` (variables del CI) correctos; `npm run test:coverage` **183 archivos, 1096 correctas y 1 omitida**.
- Horario sin guardar: «Guardar horario» visible desde el inicio para quien puede editar (decisión de Andre); con horario guardado no cambia.
- Verificación: `check` y `build` correctos; `test:coverage` **183 archivos, 1098 correctas y 1 omitida**.

## 18. Fase 6a · Áreas Administración y Cuenta (2026-12-13)

Rama `feat/037-fase6a-admin-cuenta`. Solo frontend. Auditoría por lectura de código y pruebas; **sin revisión visual ni E2E**. `AppShell.jsx`, `navigation.js`, `IdentityApp.jsx`, `AuthView.jsx`, `AccountMenu.jsx` y `ChartCanvas.jsx` no se tocaron.

### Corregido

- Al pasar el cursor, el menú de Mi perfil y los filtros de «Revisar ubicaciones» tomaban fondo degradado con texto oscuro.
- Solicitudes: «Pedir corrección» se veía igual que «Aprobar»; el tipo de documento salía como `application/pdf`; tabla vacía bajo el mensaje de lista vacía; el gráfico desaparecía al filtrar.
- Farmacias y ubicaciones: la pantalla se vaciaba al refrescar tras una acción; fechas con segundos.
- Catálogo: aprobar y vincular en lote no pedían confirmación; la muestra quedaba abierta al cambiar la selección; «Vincular a sugeridos» podía ofrecerse sin ver toda la selección.
- Cuenta: confirmación de «cerrar las demás sesiones» con texto en singular; «vence el» en reservas canceladas o entregadas; fallo de invitación mostrado en verde.
- Sesiones entre 1100 y 1279 px con FarmaIA abierta: tarjetas en lugar de tabla (calculado sobre el CSS).
- «Guardar datos» y «Guardar avisos» bajo 1024 px: la regla existente ya los deja sobre la franja de FarmaIA; sin cambios.

### Resultados reales (Windows local, worktree fuera del repositorio)

- `npm run check`: correcto.
- `npm run build` con las variables del CI: correcto (aviso de chunk principal >500 kB).
- `npm run test:coverage`: primera corrida con 2 fallos (comprobaciones del comportamiento anterior en `f011-invitations` y `platform-applications`, actualizadas sin quitar aserciones). Segunda corrida: **184 archivos, 1103 correctas y 1 omitida**.

### 18.1 Decisiones de Andre sobre el PR #74 (2026-12-13)

- «Ya existe» con identificador (UUID): se queda; la mejora (buscador de productos) queda en los pendientes técnicos de `ESTADO.md`.
- Última invitación: la sección sigue abierta, muestra el resultado y un estado vacío; la entrada del menú se va al salir. Prueba añadida en `f011-profile.test.jsx`.
- Verificación real: `check` y `build` correctos; `test:coverage` **184 archivos, 1104 correctas y 1 omitida**. Sin revisión visual de este último cambio.

## 19. Fase 6a · Limpieza final (2026-12-13)

Rama `chore/037-fase6a-limpieza`. Sin cambios de API, backend, datos ni permisos.

### Retirado

- `AssistantView.jsx`, `ConversationView.jsx` y `PharmacyDashboard.jsx`: `rg` solo encontraba importaciones desde sus propias pruebas. Con ellas salen `assistant-view.test.jsx`, `conversation-view.test.jsx` y `f08/assistant.test.jsx` (11 pruebas; 8 de ellas también se contaban en el grupo `f061`). Tarjetas, enlace a reservar, errores y contexto siguen cubiertos en `tests/f081/chat-bubble*`.
- `scripts/f06/check.mjs`: se quita la prueba borrada del grupo `ui`.
- CSS: 48 reglas y 61 selectores cuyas clases no aparecen en ningún JS, JSX ni HTML de `frontend` ni de `scripts`. CSS compilado: **143.926 → 139.049 bytes** (−4.877, 3,4 %).

### Conservado

- Clases armadas en tiempo de ejecución (`ff-btn--*`, `ff-badge--*`, `status-*`, `view-*`, `offer-option-item--*`, etc.) y las de Leaflet.
- `scripts/f025/browser-public.mjs`: referenciado por `run-browser-container.mjs`.
- `assistant-client.js` (quedó sin uso al borrar `AssistantView`) y `style.css` (solo un `@import`, nadie lo importa): fuera de la lista autorizada.

### Resultados reales (Windows local, worktree fuera del repositorio)

- `npm run check`: correcto (412 archivos). `npm run build` con las variables del CI: correcto. `npm run test:f06:ui`: correcto.
- `npm run test:coverage`: **180 archivos, 1085 correctas y 1 omitida**, incluida `assistant-redirect` (2/2).
- Sin revisión visual ni E2E.

### Worktrees retirados

`git worktree remove` sin `--force` en los de `037-fase6a-publico`, `037-aprobaciones`, `037-fase6a-panel` y `037-fase6a-admin-cuenta` (limpios y ya fusionados). Quedaron uniones internas de `npm` colgando en tres carpetas; se quitaron las uniones y las carpetas vacías. Ramas remotas y copia de revisión sin tocar.

### 19.1 Borrado de `style.css` (2026-12-13)

- `rg` sin coincidencias fuera de documentos; `index.html` carga `main.jsx`, que importa `design/index.css`.
- `check` y `build` correctos (CSS compilado sin cambio: 139.049 bytes).
- `test:coverage`: primera corrida con 1 fallo en `f081/panel.test.jsx` (la prueba comprueba la llamada sin esperarla; sola pasa 7/7); segunda corrida: **180 archivos, 1085 correctas y 1 omitida**.

## 20. E2E antes del despliegue del frontend (2026-12-14)

Rama `test/037-e2e-predespliegue` desde `main` (`8d7cb3f`), en un árbol fuera del repositorio. Entorno desechable:
PostgreSQL 55442, Redis 16390, API 3011, web 5184, navegador Playwright 1.65.0 en contenedor, nombres `ff-e2e-037-*`, sin
volúmenes. Ejecutor: `scripts/037/run-e2e.mjs`. La entrada local del backend solo admite URLs nominales en 55431, así que la
configuración conserva ese número y las conexiones reales se desvían a 55442 (`scripts/037/e2e-ports.mjs`); el backend no cambió.
Los ajustes de puertos son opcionales: sin variables `E2E_*` todo usa los valores anteriores (el modo por defecto no se reejecutó).

### Resultado

**No hubo una corrida única con todo en verde.** «Pasa» = pasó con el código actual en alguna de las corridas.

| Suite | Pasan | Observación |
|---|---|---|
| a11y | 4/4 | |
| f011-identity | 6/6 | |
| f041-reservations | 4/4 | |
| f022-catalog | 3/3 | |
| f025-suspension | 3/3 | |
| fractional-sale | 1/1 | |
| inventory-layout-037 | 1/1 | |
| integrated-flow | 4/4 | La fase con Redis detenido no se corrió. |
| f081-experience | 8/8 | El caso 8 se verificó aparte. |
| f021-import | 6/6 | «Ambigüedad» y «archivo que no se abre» se verificaron aparte. Además, 2 fallos conocidos. |

### (c) Entorno

Fallos intermitentes por lentitud del equipo, por lo que se dejaron de repetir las E2E:
- `f081`, casos 6 y 4 en corridas distintas: `getByRole('region', { name: 'Identidad de tu cuenta' })`, `Timeout: 10000ms`,
  con la pantalla todavía en «Cargando tu perfil…». Ambos casos habían pasado antes.
- `f021`, caso de ambigüedad: `Test timeout of 60000ms exceeded.`

### (b) Errores reales corregidos (frontend)

1. `/reservations` sin sesión mostraba solo «No se pudieron consultar las reservas», sin formulario para entrar (desde
   `b842937`). Un visitante que pulsaba «Reservar» no podía continuar. Ahora entra en la misma página y conserva la oferta
   (`main.jsx`, `IdentityApp.jsx`, prueba `f08/reservations-access.test.jsx`).
2. Botón del menú lateral: texto visible «Contraer menú» y nombre accesible «Colapsar menú lateral» (WCAG 2.5.3, 14 avisos
   graves de axe). Ahora «Contraer menú lateral».

### Errores reales NO corregidos

3. **Backend (spec 034b):** la importación directa escribe los movimientos como «Importación directa <id>»
   (`direct-import-repository.ts:244`) y el historial busca «Importación <id>» (`import-repository.ts:155`): muestra 0
   agregados o actualizados y no aparece «Qué cambió», aunque el inventario sí cambia.
4. **Spec 034b:** con la vista previa directa no hay forma de guardar un perfil de columnas (solo reutilizar los existentes).

Ambos quedan como casos `test.fail` en `f021-import`: se ejecutan y avisarán cuando se corrijan.

Comparación con producción (`71c9768`), leyendo el código: los dos ocurren igual allí. El motivo de los movimientos y la consulta del historial son los mismos, y el botón «Guardar perfil» ya estaba solo en la rama no directa, inalcanzable para quien puede importar. En cambio, el fallo 1 (`/reservations`) **no** está en producción (`b842937` es posterior): desplegar `main` sin este PR lo introduciría.

### (a) Pruebas o datos desactualizados

- Inicio de sesión: `/identity` lleva a `/mi-perfil`; «Personal», invitaciones y farmacia viven en el panel o en el perfil.
- Terminología «contraseña», confirmaciones nuevas (cancelar reserva, suspender, reactivar, aprobar lote) y botones renombrados.
- Navegación: tres enlaces públicos para todos (FR-008) y «Mis reservas» solo para clientes.
- Importación directa (spec 034): la vista previa y la exclusión cambiaron; «Proponer los pendientes» se retiró de la farmacia,
  así que `f022` crea las propuestas por las mismas rutas API para seguir probando su revisión.
- La vista directa muestra un motivo por fila: «precio y stock vacíos» se comprueba con dos filas.
- Datos de prueba: reserva de suspensión sin `unidades_base`; el arnés F04.1 no configura la búsqueda, por lo que `f041` usa
  el fixture F08.1; permisos de perfil y datos de revisor añadidos.

### Casos pendientes, corridos después

Con el equipo sin otras tareas pesadas y en el mismo entorno desechable (borrado al terminar): `f081` caso 8, **1/1**; `f021` «ambigüedad» y «archivo que no se abre», **2/2**.

### Verificación sin navegador

- `npm run check`: correcto (417 archivos JS y TypeScript estricto).
- `npm run test:coverage`: **181 archivos, 1087 correctas y 1 omitida**. La primera corrida falló porque la prueba nueva no cargaba (error del propio archivo), corregido.
- `npm run build` con las variables del CI: correcto.

## 21. Búsqueda v2 (2026-12-14)

Rama `feat/037-busqueda-v2` desde `main` (`541c158`), en un árbol fuera del repositorio. Solo frontend; sin cambios de API,
base de datos, permisos, cálculo de precios ni lógica de reserva. Maqueta aprobada: `maquetas/busqueda-v2.html`.

### Verificación sin contenedores

- `npm run check`: correcto (421 archivos JS y TypeScript estricto).
- `npm run build` con las variables del CI: correcto (aviso previo de tamaño de paquete).
- `npm run verify:contracts`: correcto.
- `npm run test:coverage`: **182 archivos, 1092 correctas y 1 omitida**.
- Pruebas actualizadas porque describían la tarjeta anterior (sin quitar comprobaciones): `f031/busqueda-mapa`, `f08/public-search`,
  `f081/search-ui`, `search/fractional-search`, `search/local-filters`, `search/public-redesign-037`. Nueva: `search/busqueda-v2`.

### Revisión en navegador con datos ficticios interceptados (Chrome sin ventana)

1440 claro y oscuro, 1180 claro, 768 oscuro y 375 claro: sin solapes en las tarjetas, sin desplazamiento horizontal, sin letra
menor de 14 px y sin errores de página. A 1440 y 1180, dos tarjetas por fila; a 768 y 375, una. Al arrastrar la barra de precio
la lista no cambia; al soltar pasa de 20 a 6 tarjetas y la posición de la página no varía. Las teselas del mapa estaban
bloqueadas, así que el mapa se vio en gris.

### E2E en entorno desechable (método de la sección 20)

| Suite | Resultado | Observación |
|---|---|---|
| f041-reservations | 4/4 | |
| fractional-sale | 1/1 | Textos de la tarjeta actualizados. |
| f081-experience | 8/8 | En la repetición. La primera corrida falló en el caso 7. |
| a11y | 4/4 | En la tercera corrida. Ahora analiza también resultados y el diálogo de comparación. |

**No hubo una corrida única con las cuatro en verde.** `f041` y `fractional-sale` corrieron antes del último ajuste de CSS
(colores de la atribución del mapa).

- (b) Error real corregido: atribución del mapa de resultados en modo oscuro sin contraste (el CSS de Leaflet empataba en
  prioridad y dejaba fondo blanco). Lo detectó el análisis nuevo de resultados.
- (c) Entorno: `f081` caso 7, `Identidad de tu cuenta` no apareció en 10 s con la pantalla aún en blanco.
- (c) Intermitente, sin cambios de este trabajo en esa pantalla: en la segunda corrida `a11y` marcó `color-contrast` en el menú
  lateral del panel de farmacia en oscuro; pasó en la primera y en la tercera.
- Contenedores `ff-e2e-037-*` borrados al terminar. No se usó 55431.

### 21.1 Cambios tras las decisiones de Andre

- Retirado el gráfico plegado de precios; al intentar marcar una cuarta oferta no se marca y la bandeja avisa.
- Copia de revisión: 30 ofertas ficticias (10 medicamentos en 3 boticas de prueba) cargadas con la importación directa de la app
  (Excel ficticio), sin SQL. Horario de prueba: una botica abierta 24 horas y otra de 06:00 a 07:00, puestos por la API.
  No se cambiaron precios mínimos ni productos anteriores.
- Las E2E no se repitieron tras estos dos cambios.

## Mejoras de uso, paso 1 (2026-12-20)

Rama `feat/mejoras-uso-frontend`. Solo frontend.

- Salto al iniciar sesión: `/identity` dibujaba la tarjeta «Sesión activa» y el selector de farmacia antiguo antes de redirigir a «Mi perfil». Ahora muestra solo la carga y redirige.
- Ficha corta: la frase de derivación al médico o químico farmacéutico queda visible con la ficha resumida; el texto de la ficha no cambia.
- Borrados tras comprobar con `rg` que solo los usaba `IdentityApp`: `PharmacySelector.jsx` (y su prueba), la rama autenticada de `AuthView`, `inventoryMode` y `locationMode`.
- `npm run check`: correcto (424 archivos JS). `npm run build` con las variables del CI: correcto. `npm run test:coverage`: 183 archivos, 1097 correctas y 1 omitida.
- E2E con `scripts/037/run-e2e.mjs`: f011-identity 6/6, f041-reservations 4/4, a11y 4/4, f081-experience 8/8 en la repetición (primera corrida: caso 7 en blanco). Contenedores `ff-e2e-037-*` borrados.
- No verificado visualmente: claro y oscuro, 375/768/1280 px de las pantallas nuevas.

## Mejoras de uso, paso 2 (2026-12-20)

Rama `feat/mejoras-uso-backend`. Migración `f01/019_staff_email_invitations.sql` (aditiva; la función `f01.invite_staff` se conserva para la versión anterior de la API).

- `check`, `build`, `verify:contracts` y `verify:contracts:f011`: correctos. `test:coverage`: 184 archivos, 1101 correctas y 1 omitida.
- RLS e integración como el CI, en contenedores desechables con red compartida y sin puertos publicados: F01 154/154, F02 29/29, F03 11/11, F07 9/9, F04 40/40, F05 4/4, F025 correcto, asistente F06.1 5/5. La primera corrida tuvo un fallo en la prueba nueva (pedía el token CSRF tarde); corregida.
- E2E (`scripts/037/run-e2e.mjs`): f081-experience 8/8; f011-identity 6/6 tras actualizar el texto del aviso de invitación.
