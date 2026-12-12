# Research & Complete Frontend Audit: Spec 037 — Rediseño integral del frontend

**Branch**: `feat/037-rediseno-frontend` | **Date**: 2026-12-12 | **Baseline**: `main` @ `71c9768`  
**Alcance**: Auditoría completa de los **97 archivos** de `frontend/src/` (**59 archivos `.jsx`**, **36 módulos `.js`**, **2 hojas `.css`**), **26 pantallas/vistas funcionales** (+ `/bootstrap`), evaluación de librería de gráficos, fuente local, iconografía, ilustraciones SVG, mapa de datos reales de API para gráficos y brechas de lenguaje/accesibilidad.

---

## 1. Inventario completo de pantallas y componentes por área y rol

### Resumen cuantitativo real del repositorio (`frontend/src`)

| Carpeta | Archivos `.jsx` | Archivos `.js` | Archivos `.css` | Total archivos |
|---|---:|---:|---:|---:|
| Raíz (`frontend/src/`) | 2 (`main.jsx`, `Bootstrap.jsx`) | 0 | 1 (`style.css`) | 3 |
| `app/` | 4 | 3 | 0 | 7 |
| `design/` | 1 | 1 | 1 (`tokens.css`) | 3 |
| `shared/` | 0 | 2 | 0 | 2 |
| `assistant/` | 3 | 3 | 0 | 6 |
| `search/` | 5 | 7 | 0 | 12 |
| `geolocation/` | 7 | 6 | 0 | 13 |
| `identity/` | 11 | 4 | 0 | 15 |
| `reservations/` | 4 | 3 | 0 | 7 |
| `pharmacies/` | 8 | 4 | 0 | 12 |
| `inventory/` | 14 | 3 | 0 | 17 |
| **Total** | **59** | **36** | **2** | **97** |

---

### Área 0 — Marco global, enrutamiento y sistema de diseño (Roles: Todos)

| # | Pantalla / Módulo | Ruta | Archivos involucrados | Estado actual / Hallazgos | Fase |
|---|---|---|---|---|---|
| 0 | **Enrutador y marco global** | Todas (14 rutas + 2 redirecciones `/assistant/*` → `/search`, `/mapa` → `/search/mapa`) | `main.jsx`, `AppShell.jsx`, `AccountMenu.jsx`, `ThemeSwitcher.jsx`, `navigation.js`, `routes.js`, `theme.js`, `api-fetch.js`, `fractional-format.js` | `AppShell` mezcla links admin en la barra horizontal; `publicNavigation` no incluye `Farmacias` (`/search/mapa`); `ThemeSwitcher` ya persiste `SISTEMA`/`CLARO`/`OSCURO`. | Fase 1 |
| 0b | **Sistema de diseño base** | Global | `design/tokens.css`, `design/Primitives.jsx`, `design/contrast.js`, `style.css`, `index.html` | Paleta vieja verde/petróleo; `style.css` monolítico de 447 líneas con estilos mezclados (`.bootstrap`, `.page-stack`, colores hardcoded `#176b52`, `#0b5c8a`); sin Inter local ni Lucide; 5 colores de badge (incluye morado). | Fase 1 |
| 0c | **Pantalla técnica F00** | `/bootstrap` | `Bootstrap.jsx` | Mantener solo en `/bootstrap` para pruebas técnicas; aplicar estilos base limpios del design system sin exponerla en navegación pública. | Fase 1 |

---

### Área 1 — Público (Roles: Visitante anónimo y cualquier usuario en vistas públicas) · 5 pantallas

| # | Pantalla | Ruta | Componentes `.jsx` y helpers `.js` | Hallazgos y ajustes clave | Fase |
|---|---|---|---|---|---|
| 1 | **Portada / Inicio** | `/` | `app/Home.jsx` | Retirar texto «en la demostración local» y bloque visible `FarmaFind — Bootstrap` (ver `D-03`). Rediseñar hero Arctic Cyan con resplandor sutil, ilustración SVG propia, tarjetas de acceso rápido y banda de transparencia. | Fase 2 |
| 2 | **Buscar medicamentos** | `/search` | `search/PublicSearch.jsx`, `search/SuggestBox.jsx`, `search/OfferCard.jsx`, `search/ResultsMap.jsx`, `search/WhereDialog.jsx` + `search-client.js`, `comparable.js`, `filters-state.js`, `search-context.js`, `search-location.js`, `search-places.js`, `today-hours.js` | Integrar ilustración SVG por `forma_farmaceutica` en `OfferCard`; destacar opciones fraccionadas y «Equivale a S/ X c/u (referencia)»; agregar gráfico comparador de precio unitario (`D-05`); actualizar marcador de mapa `.ff-marker` a Arctic Cyan; mejorar `WhereDialog` y `SuggestBox` en claro/oscuro y móvil. | Fase 2 |
| 3 | **Farmacias / Mapa público** | `/search/mapa` | `geolocation/NearbyPharmacies.jsx`, `geolocation/PharmacyMap.jsx`, `geolocation/PharmacyDirections.jsx`, `geolocation/PointPicker.jsx`, `geolocation/OpeningHours.jsx` (`PublicOpeningHours`, `usePublicOpeningHours`) + `geolocation-client.js`, `map-source.js`, `distance-check.js`, `peru-cities.js` | Quitar banner «disponible únicamente en el entorno TEST/DEMO»; unificar diseño con `PublicSearch` (tarjetas de farmacias, horarios plegables, consentimiento OSM estilizado y mapa con marcadores Arctic Cyan). Enlace visible como «Farmacias» en barra pública. | Fase 2 |
| 4 | **Registrar mi farmacia** | `/farmacias/solicitar` | `pharmacies/PharmacyApplication.jsx` + `peru-address-options.js`, `application-client.js` | Quitar «Contacto ficticio», «Dirección ficticia», «Representante ficticio» y banner «Entorno TEST/DEMO»; organizar formulario con claridad, estados en 4 colores semánticos (reemplazando morado de `OBSERVADA` por ámbar), confirmación para cancelar solicitud y vista anónima con CTA a «Mi cuenta». | Fase 2 |
| 5 | **Burbuja flotante FarmaIA** | Global en rutas públicas (oculta en `/admin/*` y `/bootstrap`) | `assistant/ChatBubble.jsx` (`AssistantCards`, `Emergency`, `Sources`) + `chat-suggestions.js`, `conversation-client.js` *(legados sin ruta: `AssistantView.jsx`, `ConversationView.jsx`, `assistant-client.js`)* | Renderizar respuesta estructurada sin tocar backend: sello jade «Ficha revisada» (de `fuentes` tipo `FICHA`), opciones de uso habitual, alerta ámbar «Acude al médico», bloque rojo exclusivo `URGENCIA` SAMU 106, y tarjetas de los más baratos cerca con ilustración de forma + venta fraccionada. Ocultar también en `/farmacias/panel`? Evaluar mantener solo en páginas públicas según requerimiento de Andre. | Fase 1 (shell) + Fase 2 (contenido) |

> **Nota sobre `AssistantView.jsx` y `ConversationView.jsx`**: `main.jsx` ya redirige `/assistant` y `/assistant/*` a `/search`. Se conservan los archivos únicamente para no romper las pruebas unitarias heredadas `frontend/tests/assistant/*`, actualizando sus clases al nuevo sistema de diseño sin exponer rutas públicas.

---

### Área 2 — Cuenta y Cliente (Roles: Visitante en acceso, Cliente, Solicitante, Propietario, Trabajador, Admin en perfil) · 7 pantallas/flujos

| # | Pantalla / Flujo | Ruta | Componentes `.jsx` y helpers `.js` | Hallazgos y ajustes clave | Fase |
|---|---|---|---|---|---|
| 6 | **Acceso y sesión activa** | `/identity` | `identity/IdentityApp.jsx`, `identity/AuthView.jsx` + `session-client.js` | Cambiar título «FarmaFind — Identidad» a «Mi cuenta»; cambiar «Olvidé mi clave» a «Olvidé mi contraseña»; pestañas claras «Iniciar sesión» / «Crear cuenta» (o tarjetas duales en escritorio y pestañas en móvil) respetando ambos formularios accesibles para pruebas existentes. | Fase 3 |
| 7 | **Restablecer contraseña** | `/identity?reset=...` | `identity/PasswordReset.jsx` | Unificar «clave» → «contraseña»; agregar `Stepper` visual de 2 pasos (1. Pedir código → 2. Nueva contraseña). | Fase 3 |
| 8 | **Cambio obligatorio de contraseña temporal** | `/identity` (puerta seguridad) | `identity/ForcedPasswordChange.jsx` | Unificar «clave» → «contraseña»; tarjeta de seguridad clara con requisitos visibles. | Fase 3 |
| 9 | **Verificación y enrolamiento 2FA (TOTP)** | `/identity` y `/mi-perfil` | `identity/MfaEnroll.jsx` (`CodeForm`, `QrCode`) | Mantener contenedor blanco de alto contraste del QR incluso en modo oscuro (`#FFFFFF` con borde suave), tipografía monoespaciada clara para la clave agrupada de a 4, botón «Copiar» con icono Lucide y estado copiado. | Fase 3 |
| 10 | **Mi perfil** | `/mi-perfil` | `identity/ProfilePage.jsx`, `identity/Profile.jsx` + `profile-client.js` | Unificar «clave» → «contraseña»; organizar en secciones limpias (Datos personales, Correo, Contraseña, Mis sesiones, Avisos y 2FA si es revisor) usando componente `Toast` accesible y botón «Guardado». | Fase 3 |
| 11 | **Mis invitaciones y selector de farmacia** | `/identity` | `identity/MyInvitations.jsx`, `identity/PharmacySelector.jsx` | Tarjetas modernas con acción «Rechazar» en rojo/confirmación y selector de farmacia activa con estado visual claro. | Fase 3 |
| 12 | **Mis reservas y crear reserva** | `/reservations` | `reservations/ReservationsView.jsx`, `reservations/CreateReservation.jsx`, `reservations/OwnReservations.jsx` + `reservations-client.js`, `preference.js` | Quitar título técnico «FarmaFind — Reservas»; destacar producto con ilustración de forma, selector visual de nivel (`caja`, `blíster`, `unidad`) con precio del momento y «Equivale a S/ X c/u (referencia)»; chips semánticos en `OwnReservations` y confirmación modal roja al cancelar reserva. | Fase 3 |

---

### Área 3 — Panel de Farmacia (Roles: Dueño, Administrador, Trabajador con capacidades delegadas) · 9 vistas en `/farmacias/panel` (+ rutas directas `/inventory`, `/ubicacion`, `/reservations`)

| # | Pantalla / Sección | Ruta / Sección | Componentes `.jsx` y helpers `.js` | Hallazgos y ajustes clave | Fase |
|---|---|---|---|---|---|
| 13 | **Contenedor del panel y estado suspendido** | `/farmacias/panel` | `pharmacies/PharmacyDashboard.jsx`, `pharmacies/PharmacyPanel.jsx` + `suspension-client.js` | Reemplazar barra horizontal `.panel-nav` por **menú lateral propio colapsable** (con selector de farmacia activa arriba, íconos Lucide por sección y botón móvil). Estilizar pantalla de «Farmacia suspendida» con alerta roja e historial de auditoría. | Fase 1 (shell) + Fase 4 |
| 14 | **Resumen de la farmacia** | `resumen` | `pharmacies/PharmacySummary.jsx` + `summary-client.js` | KPI cards con degradados sutiles + **2 gráficos animados**: (1) Estado del stock (`con stock` vs `sin stock`) y (2) Reservas activas (`pendientes`, `confirmadas`, `por vencer ≤ 1 h`), respetando estrictamente capacidades `inventory.read` y `reservation.read`. | Fase 4 |
| 15 | **Mi farmacia** | `farmacia` (y `/ubicacion`) | `pharmacies/MyPharmacy.jsx`, `pharmacies/PrivatePharmacyProfile.jsx`, `geolocation/LocationAdmin.jsx`, `geolocation/PointPicker.jsx`, `geolocation/OpeningHours.jsx` (`OpeningHoursEditor`) + `location-admin-client.js`, `my-pharmacy-clients.js` | Quitar aviso «disponible únicamente en el entorno TEST/DEMO»; organizar con pestañas o bloques claros (Contacto privado, Dirección y mapa, Horario semanal); chips de estado de ubicación (4 colores). | Fase 4 |
| 16 | **Inventario propio** | `inventario` (y `/inventory`) | `inventory/InventoryView.jsx`, `inventory/InventoryTable.jsx`, `inventory/ManualReview.jsx`, `inventory/SaleSettings.jsx`, `inventory/format.jsx` + `inventory-client.js` | Agregar **gráfico animado de salud del stock** (saludable / stock bajo / sin stock) clicable con filtros; mostrar ilustración de forma + stock desglosado («23 cajas + 7 tabletas») + precios por nivel; convertir tabla en tarjetas en celular; estilizar `ManualReview` y `SaleSettings` (mínimo S/ 2.50). | Fase 4 |
| 17 | **Importar inventario** | `importar` (pestaña Archivo) | `inventory/ImportPreview.jsx`, `inventory/DirectPreviewResults.jsx`, `inventory/PreviewResults.jsx`, `inventory/ExclusionConfirm.jsx`, `inventory/ProposePending.jsx` | Integrar `Stepper` de 4 pasos (Archivo → Columnas → Vista previa → Confirmar); zona de carga visual arrastrar/elegir; **gráfico de barra apilada del lote** antes de confirmar; tablas adaptables a tarjetas en celular; chips semánticos para avisos no bloqueantes y exclusiones. | Fase 4 |
| 18 | **Mis propuestas de catálogo** | `importar` (pestaña Propuestas) | `inventory/MyProposals.jsx` + `catalog-proposals-client.js` | Agregar **gráfico de distribución de mis propuestas** (`pendientes`, `aprobadas`, `ya existen`, `rechazadas`) con `conteos` existentes; tabla adaptable a tarjetas en móvil. | Fase 4 |
| 19 | **Cola de reservas de la farmacia** | `reservas` | `reservations/PharmacyReservations.jsx` (`QueueItem`) + `polling.js` | Tarjetas operativas con temporizador visual, chips de estado, detalle fraccionado, indicador discreto de sincronización automática (`30 s` / sin conexión) y confirmación para «Falta física». | Fase 4 |
| 20 | **Historial de la farmacia** | `historial` (Atendidas / Importaciones / Movimientos) | `PharmacyPanel.jsx` (`PharmacyHistory`), `reservations/PharmacyReservations.jsx` (`History`), `inventory/ImportHistory.jsx`, `inventory/Movements.jsx` | Pestañas estilizadas (`Tabs`); **gráfico animado de historial de importaciones** (últimas 10 confirmadas: agregados/actualizados/excluidas) y **gráfico de reservas cerradas** (entregadas/canceladas/expiradas sobre vista cargada); tablas adaptables a tarjetas en móvil. | Fase 4 |
| 21 | **Personal y Configuración** | `personal` y `configuracion` | `identity/StaffAdmin.jsx`, `identity/MembershipAdmin.jsx`, `PharmacyPanel.jsx` (`PickupSettings`) + `staff-client.js`, `membership-admin-client.js` | Unificar «clave temporal» → «contraseña temporal»; mejorar tarjeta de entrega única de contraseña temporal con botón copiar; botones «Revocar acceso» y «Revocar invitación» en rojo con `ConfirmDialog`; `PickupSettings` en tarjeta limpia. | Fase 4 |

---

### Área 4 — Panel de Administración de Plataforma (Roles: Revisor / Administrador con 2FA) · 5 pantallas en `/admin/*`

| # | Pantalla | Ruta | Componentes `.jsx` y helpers `.js` | Hallazgos y ajustes clave | Fase |
|---|---|---|---|---|---|
| 22 | **Revisar solicitudes de farmacias** | `/admin/farmacias/solicitudes` | `pharmacies/PlatformApplications.jsx` | Quitar textos «Panel TEST», «ficticio en TEST» y «Decisión registrada en TEST»; envolver en **menú lateral administrativo**; agregar **gráfico de solicitudes por estado** (barras horizontales con datos del listado completo); consolidar `OBSERVADA` en ámbar (máx. 4 colores); confirmación roja obligatoria en «Rechazar». | Fase 5 |
| 23 | **Gestionar estado de farmacias** | `/admin/farmacias/estado` | `pharmacies/PlatformPharmacies.jsx` | Envolver en menú lateral admin; agregar **gráfico donut Activas vs Suspendidas**; botón «Suspender farmacia» en rojo con diálogo modal de confirmación explícito (recordando cancelación de reservas abiertas); historial de auditoría como línea de tiempo limpia. | Fase 5 |
| 24 | **Revisar ubicaciones** | `/admin/farmacias/ubicaciones` | `geolocation/LocationReview.jsx` | Envolver en menú lateral admin; pestañas/filtros limpios (`Pendientes`, `Aprobadas`, `Rechazadas`, `Reemplazadas`); alertas de distancia (> 30 km) en ámbar; confirmación roja al seleccionar decisión «Rechazar». *(Gráfico multi-estado anotado como mejora futura: API carga un estado por vez).* | Fase 5 |
| 25 | **Revisar propuestas de catálogo** | `/admin/catalogo/propuestas` (pestaña Propuestas) | `inventory/CatalogReview.jsx` | Envolver en menú lateral admin; tarjeta 2FA clara; KPIs + **gráfico de propuestas pendientes por farmacia** (`conteos.porFarmacia`, top 8); tabla adaptable a tarjetas en móvil; sección de muestra aleatoria destacada; botón «Rechazar» en rojo con confirmación. | Fase 5 |
| 26 | **Importaciones de farmacias (Admin)** | `/admin/catalogo/propuestas` (pestaña Importaciones) | `inventory/AdminImportsPanel.jsx` | **Gráfico apilado de actividad reciente de importaciones** (agregados/actualizados/excluidas, **cero precios ni stock**); tabla adaptable a tarjetas en móvil; botón «Desactivar producto» en rojo con diálogo modal de confirmación y motivo auditado. | Fase 5 |

**Total inventariado**: **26 pantallas funcionales** (+ 1 técnica `/bootstrap` = **27 pantallas**), cubriendo el **100 % de los 59 archivos JSX y 97 archivos totales** de `frontend/src`.

---

## 2. Evaluación de librería de gráficos gratuita y liviana (US$0)

### Criterios de selección
1. **Costo US$0 y licencia permisiva** (MIT / Apache 2.0).
2. **Compatibilidad plena con React `19.2.7` y Vite `7.3.8`** (sin advertencias de `peerDependencies` rotas ni problemas de renderizado).
3. **Peso reducido en producción** con tree-shaking real.
4. **Animaciones fluidas** y soporte nativo para desactivarlas ante `prefers-reduced-motion: reduce`.
5. **Reacción limpia a cambio de tema claro/oscuro** (tokens CSS) y soporte de accesibilidad (resumen/tabla para lectores de pantalla).

### Matriz comparativa

| Librería | Licencia | Motor | Peso gzipped (estimado) | React 19 | Tree-shaking | Animaciones & reduced-motion | Veredicto |
|---|---|---|---|---|---|---|---|
| **`chart.js` v4 (wrapper propio `<ChartCanvas>`)** | MIT | HTML5 Canvas | **~30–35 KB** (registrando solo `Bar`, `Doughnut`, `CategoryScale`, `LinearScale`, `Tooltip`, `Legend`) | **Total** (wrapper React 19 de ~45 líneas con `useRef` + `useEffect`, sin depender de `react-chartjs-2`) | **Excelente** (arquitectura modular por registro explícito) | Fluidez 60 fps + `animation: reducedMotion ? false : { duration: 450 }` | **Recomendada (D-01 = A)** |
| `recharts` v3 | MIT | SVG React | ~55–90 KB | Total en v3 | Limitado (arrastra submódulos D3) | Buenas (SVG) | Alternativa válida (D-01 = B), ~2x más pesada |
| `echarts` v5 | Apache 2.0 | Canvas / SVG | ~150–250 KB | Vía wrapper | Parcial | Excelentes | Descartada por peso excesivo para donuts/barras |
| `apexcharts` | MIT | SVG | ~130 KB | Vía wrapper | Bajo | Buenas | Descartada por peso y ruido en DOM/a11y |
| `uplot` | MIT | Canvas | ~10 KB | Vía wrapper | N/A | Mínimas | Descartada: enfocada en series temporales, sin donuts ni barras categóricas limpias |

### Decisión recomendada (`D-01 = A`)
- Instalar únicamente **`chart.js`** (`^4.x`, MIT, US$0) en `frontend/package.json`.
- Crear un único adaptador en `frontend/src/design/charts/ChartCanvas.jsx` que:
  1. Registra solo los módulos necesarios (`BarController`, `DoughnutController`, `ArcElement`, `BarElement`, `CategoryScale`, `LinearScale`, `Tooltip`, `Legend`).
  2. Lee los colores vigentes desde `getComputedStyle(document.documentElement)` y se re-sincroniza cuando cambia `data-theme` o `prefers-color-scheme`.
  3. Desactiva animaciones automáticamente si `window.matchMedia('(prefers-reduced-motion: reduce)').matches` es `true`.
  4. Renderiza un `<canvas role="img" aria-label={...}>` acompañado de una `<table className="visually-hidden">` con los mismos valores para lectores de pantalla y pruebas `axe-core`, además de manejar de forma segura entornos `jsdom` (pruebas Vitest sin canvas real) degradando limpiamente al resumen textual/tabular sin lanzar errores.

---

## 3. Gráficos dinámicos propuestos por panel (solo con datos existentes de la API)

| # | Panel / Pantalla | Gráfico propuesto | Tipo | Endpoint existente y campos usados |
|---|---|---|---|---|
| **G-01** | Público · `PublicSearch` (Comparación / resultados) | Comparación de precio por unidad (referencia) entre farmacias | Barras horizontales animadas | `GET /api/v1/busquedas` → `ofertas[].precioUnitarioRefCentavos` (o `precioReferencialCentavos`) y `farmacia.nombre` (cuando haya ≥ 2 ofertas comparables) |
| **G-02** | Farmacia · `PharmacySummary` | Estado general del stock (`Con stock` vs `Sin stock`) | Donut / anillo animado con total central | `GET /api/v1/farmacias/:id/inventario/resumen` → `products`, `withoutStock` (`conStock = products - withoutStock`) |
| **G-03** | Farmacia · `PharmacySummary` | Reservas activas por estado (`Pendientes`, `Confirmadas`, `Por vencer ≤ 1 h`) | Barras horizontales animadas | `GET /api/v1/farmacias/:id/reservas/resumen` → `pending`, `confirmed`, `expiringSoon` |
| **G-04** | Farmacia · `InventoryTable` | Salud del inventario (`Saludable > 5`, `Stock bajo 1–5`, `Sin stock 0`) | Barra segmentada / donut interactivo (filtra la tabla al pulsar) | `GET /api/v1/farmacias/:id/inventario` → `items[]` (`cantidadFisica`, `cantidadComprometida`, `unidadesPorEnvase`) |
| **G-05** | Farmacia · `DirectPreviewResults` (Importar) | Composición del lote antes de confirmar (`Nuevos`, `Se actualizarán`, `Sin cambios`, `Excluidas`) | Barra horizontal apilada animada | `POST .../importaciones/directa/vista-previa` → `resumen.{nuevos, actualizaran, sinCambios, excluidas}` |
| **G-06** | Farmacia · `ImportHistory` + `MyProposals` | (a) Historial de últimas 10 importaciones confirmadas (`Agregados`, `Actualizados`, `Excluidas`) y (b) Estado de mis propuestas (`Pendientes`, `Aprobadas`, `Ya existen`, `Rechazadas`) | (a) Barras apiladas por fecha · (b) Donut/barra | (a) `GET .../importaciones` → `records[].{creadaEn, estado, agregados, actualizados, excluidas}` · (b) `GET .../catalogo/propuestas` → `conteos` |
| **G-07** | Farmacia · `PharmacyReservations` (Historial) | Distribución de reservas cerradas cargadas (`Entregadas`, `Canceladas`, `Expiradas`) | Donut compacto animado (con nota «sobre los registros cargados») | `GET .../reservas/historial` → `items[].state` |
| **G-08** | Admin · `PlatformApplications` + `PlatformPharmacies` | (a) Solicitudes de farmacias por estado · (b) Farmacias `Activas` vs `Suspendidas` | (a) Barras horizontales · (b) Donut compacto | (a) `GET /api/v1/platform/pharmacy-applications?limit=100` → `items[].estado` · (b) `GET /api/v1/platform/pharmacies` → `items[].estado` |
| **G-09** | Admin · `CatalogReview` + `AdminImportsPanel` | (a) Propuestas pendientes por farmacia (Top 8) · (b) Actividad de importaciones recientes (`Agregados`/`Actualizados`/`Excluidas`, **sin precios ni stock**) | (a) Barras horizontales · (b) Barras apiladas | (a) `GET /api/v1/plataforma/catalogo/propuestas` → `conteos.porFarmacia` · (b) `GET /api/v1/plataforma/catalogo/importaciones` → `items[].{farmaciaNombre, fecha, agregados, actualizados, excluidas}` |

### Gráficos descartados en esta spec (registrados como mejoras futuras — requieren backend)

1. **Tendencia histórica de precios de un medicamento en búsqueda pública**: la API pública no almacena ni expone series históricas de precios.
2. **Evolución diaria/semanal de reservas entregadas o ventas estimadas en `PharmacySummary`**: `GET .../reservas/resumen` solo devuelve los 3 contadores instantáneos de cola activa.
3. **Resumen global multi-estado de revisión de ubicaciones (`LocationReview`)**: hoy la API entrega un estado por consulta (`list()` para pendientes o `history(estado, pagina)` por filtro); requeriría un endpoint agregado `/platform/location-proposals/summary` para evitar 4 peticiones simultáneas redundantes.
4. **Actividad histórica de búsquedas ciudadanas o consultas FarmaIA por medicamento**: las métricas de Redis/asistente son internas y no tienen endpoint administrativo en el contrato actual.

---

## 4. Tipografía local e iconografía

- **Tipografía (`D-02 = A`)**: `@fontsource-variable/inter` (licencia OFL-1.1, gratuita, US$0). Se importa en `frontend/src/main.jsx` (`import '@fontsource-variable/inter';`). Vite empaqueta el archivo `.woff2` dentro de `dist/assets/` con hash de contenido; 0 peticiones externas a Google Fonts, compatible con el bloqueo de orígenes externos de Playwright.
- **Iconografía**: `lucide-react` (licencia ISC, gratuita, US$0, totalmente compatible con React 19 y tree-shakable en Vite). Reemplaza todos los símbolos Unicode improvisados (`⌕`, `✚`, `✓`, `↗`) y SVGs sueltos en `ThemeSwitcher.jsx` y `ChatBubble.jsx`, unificando grosor de trazo (`strokeWidth={1.75}` / `2`).

---

## 5. Ilustraciones SVG propias por forma farmacéutica (16 formas → 11 + 1 genérica)

Las 16 formas exactas definidas en `backend/src/modules/medicamentos/contracts/fractional-rules.ts` y `frontend/src/inventory/catalog-proposals-client.js` se mapean determinísticamente sin fotos externas:

| Ilustración SVG original | Formas farmacéuticas cubiertas (`forma_farmaceutica`) | Detalle visual con volumen |
|---|---|---|
| 1. `TabletIllustration` | `tableta` | Blíster translúcido con alveolos y tabletas ranuradas en azul/cian |
| 2. `CapsuleIllustration` | `capsula` | Cápsula bicolor Arctic Cyan + Jade con reflejo especular |
| 3. `BottleIllustration` | `jarabe`, `suspension`, `solucion` | Frasco farmacéutico con etiqueta limpia y vaso dosificador |
| 4. `DropperIllustration` | `gotas` | Frasco gotero con pipeta y gota translúcida cian |
| 5. `TubeIllustration` | `crema`, `gel`, `unguento` | Tubo tópico con pliegue inferior, tapa facetada y franja jade |
| 6. `AmpouleIllustration` | `inyectable` | Ampolla/vial clínico con líquido translúcido y sello superior |
| 7. `SuppositoryIllustration` | `supositorio`, `ovulo` | Forma cónica/ovoide farmacéutica sobre tira sellada |
| 8. `SachetIllustration` | `sobre` | Sobre sellado con muesca lateral e ícono de polvo granulado |
| 9. `PatchIllustration` | `parche` | Parche transdérmico redondeado con matriz activa central |
| 10. `SprayIllustration` | `spray` | Frasco atomizador con boquilla y rocío sutil |
| 11. `InhalerIllustration` | `inhalador` | Inhalador presurizado en L con boquilla y cartucho |
| 12. `GenericMedicineIllustration` | `''` / sin forma / desconocido | Caja farmacéutica isométrica suave con cruz Arctic Cyan |

---

## 6. Auditoría de textos a limpiar y pruebas existentes a vigilar

### Textos detectados en `frontend/src` que contravienen el lenguaje objetivo
- `app/Home.jsx`: `"en la demostración local"`, `<section className="bootstrap-check">FarmaFind — Bootstrap / Modo técnico...</section>` (ver `D-03`).
- `identity/IdentityApp.jsx`: `"FarmaFind — Identidad"`, `"FarmaFind — Inventario"`, `"FarmaFind — Reservas"`, `"FarmaFind — Ubicación"`.
- `identity/AuthView.jsx`, `PasswordReset.jsx`, `ForcedPasswordChange.jsx`, `Profile.jsx`, `StaffAdmin.jsx`: uso mixto de `"clave"` vs `"contraseña"` (`"Olvidé mi clave"`, `"Restablecer clave"`, `"Cambiar clave"`, `"Clave actual"`, `"Clave temporal"`).
- `pharmacies/PharmacyApplication.jsx`: `"Contacto ficticio"`, `"Dirección ficticia"`, `"Representante ficticio"`, `"Entorno TEST/DEMO. Usa solo datos ficticios..."`.
- `pharmacies/PlatformApplications.jsx`: `"Panel TEST para revisores autorizados"`, `"RUC (ficticio en TEST)"`, `"Decisión registrada en TEST."`.
- `geolocation/NearbyPharmacies.jsx` y `geolocation/LocationAdmin.jsx`: avisos `"disponible únicamente en el entorno TEST/DEMO"`.

### Pruebas existentes impactadas intencionalmente (que se actualizan en su fase correspondiente)
1. `frontend/tests/f081/contrast.test.js`: lee directamente `:root {`, `:root[data-theme='dark']` y `:root:not([data-theme='light'])` de `tokens.css` y verifica `requiredPairs` de `contrast.js`. Se conserva esa estructura exacta y se amplía `requiredPairs` a los nuevos tokens Arctic Cyan.
2. `frontend/tests/f081/navigation.test.js`: hoy aserta que `publicNavigation` tiene 3 enlaces sin `/search/mapa` y que los enlaces admin aparecen en la barra principal. Se actualizará en Fase 1 para validar el nuevo modelo de navegación por rol (4 enlaces públicos + menú lateral para farmacia/admin).
3. `frontend/tests/bootstrap.spec.js` y `frontend/tests/f08/navigation.test.jsx`: si Andre aprueba `D-03 = A`, se actualizarán en Fase 2 para comprobar `/bootstrap` en lugar de `/` para el marcador F00.
4. Pruebas con selectores de texto antiguos (`"clave"`, `"ficticio"`, `"FarmaFind — Identidad"`): se auditarán y actualizarán puntualmente en la fase de cada pantalla afectada (Fases 2–5), sin relajar ninguna aserción de seguridad, permisos o negocio.
