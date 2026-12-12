# Feature Specification: Rediseño integral del frontend

**Feature Branch**: `feat/037-rediseno-frontend`  
**Created**: 2026-12-12  
**Status**: Draft (Etapa `037a` — solo documentación; pendiente de aprobación de Andre antes de escribir código)  
**Input**: Rediseño visual, estructural y de experiencia de usuario de todo el frontend de FarmaFind (~60 componentes, 26 pantallas funcionales más `/bootstrap`), con identidad «Minimalista Moderno Premium Healthcare SaaS» y paleta Arctic Cyan en modo claro y modo oscuro equivalente, sistema de diseño centralizado, gráficos dinámicos animados exclusivamente con datos existentes de la API (sin cambios de backend), ilustraciones SVG originales por forma farmacéutica (16 formas de BD), navegación separada por rol (barra pública y menús laterales de farmacia y administración), burbuja flotante estructurada de FarmaIA, venta fraccionada visible, español sencillo sin textos de demo ni técnicos, acciones destructivas en rojo con confirmación, accesibilidad AA y teclado, costo US$0 y entrega en 6 fases incrementales con PR, CI y revisión humana en navegador.

---

## Principios innegociables y límites de alcance

1. **Cero cambios de lógica, API, base de datos o seguridad**: se conservan intactos contratos REST/OpenAPI, permisos, RLS multi-tenant, validaciones de formularios, protección CSRF, verificación en dos pasos (2FA/TOTP), idempotencia, privacidad de ubicación, límites clínicos de FarmaIA (Constitution v3.2.0) y costo US$0.
2. **Cobertura total sin pantallas rezagadas**: las 26 pantallas funcionales (59 archivos JSX) adoptan el nuevo sistema de diseño; ninguna vista conserva el estilo verde/petróleo anterior ni hojas de estilos duplicadas.
3. **Sin funcionalidades inventadas**: quedan expresamente fuera el buscador rápido `Ctrl+K`, centros de notificaciones inexistentes en la API, gráficos que requieran endpoints nuevos, fotos de stock/terceros y despliegues a producción (que se autorizan aparte).
4. **Regresión y accesibilidad verificables**: todas las pruebas unitarias, de integración frontend y E2E existentes siguen pasando (actualizando solo aserciones ligadas explícitamente a textos/rutas que esta spec modifica), y se agregan pruebas automatizadas de contraste WCAG AA en ambos temas y navegación por teclado.

---

## División en 6 fases incrementales

Cada fase se implementa en su propio PR tras aprobar esta documentación, con CI en verde y revisión visual de Andre en el navegador (en claro, oscuro y celular):

| Fase | Alcance principal | Valor independiente verificable |
|---|---|---|
| **Fase 1** | Sistema de diseño y estructura global | Tokens claro/oscuro Arctic Cyan con contraste AA verificado, fuente Inter local (sin CDN), íconos Lucide, librería de gráficos liviana, 11+1 ilustraciones SVG de formas farmacéuticas, primitivas avanzadas (pestañas, stepper, tabla→tarjetas, chips ≤4 colores, vacíos ilustrados, esqueletos, toasts, modal destructivo), barra pública de vidrio, menú lateral colapsable de farmacia/admin, burbuja base y selector de tema. |
| **Fase 2** | Parte pública | Portada (`Home`), `Buscar medicamentos` (tarjetas con ilustración, venta fraccionada, gráfico comparador de precio unitario, mapa y diálogo de ubicación), `Farmacias` (mapa y listado), `Registrar mi farmacia` (stepper/formulario limpio y solicitudes propias) y burbuja `FarmaIA` con respuesta ordenada. |
| **Fase 3** | Cuenta y cliente | Acceso/registro (`/identity`), restablecimiento y cambio obligatorio de contraseña, enrolamiento/verificación 2FA, `Mi perfil` (5 tarjetas + 2FA), `Mis invitaciones`, `Selector de farmacia` y `Mis reservas` + creación de reserva por nivel de venta. |
| **Fase 4** | Panel de farmacia | Menú lateral propio colapsable por capacidades, estado suspendido, `Resumen` (con gráficos animados), `Mi farmacia` (perfil privado, ubicación/mapa, horario), `Inventario` (desglose fraccionado, gráfico de salud del stock, edición manual, mínimo por unidad), `Importar` (stepper, vista previa con gráfico de lote, conciliación y `Mis propuestas`), `Reservas` (cola en tiempo real), `Historial` (3 vistas con gráficos), `Personal` y `Configuración`. |
| **Fase 5** | Panel de administración | Menú lateral propio para revisores (separado de la barra pública), `Revisar solicitudes` (gráfico de estados, confirmación roja para rechazar), `Gestionar farmacias` (gráfico activas/suspendidas, confirmación roja para suspender), `Revisar ubicaciones` y `Revisar catálogo` (propuestas por lote con muestra + gráfico por farmacia + `Importaciones de farmacias` con desactivación roja confirmada). |
| **Fase 6** | Pulido final, ambos modos, celular y rendimiento | Auditoría pantalla por pantalla en claro y oscuro, vista móvil (375 px) y tableta, `prefers-reduced-motion`, pruebas automatizadas de contraste AA y teclado, optimización de bundle y aceptación humana final. |

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sistema de diseño Arctic Cyan, tema adaptable y navegación por rol (Priority: P1)

Como cualquier persona que usa FarmaFind (visitante, cliente, trabajador, dueño o administrador), quiero una interfaz coherente, moderna y legible desde el primer instante —tanto en modo claro como en modo oscuro—, con la navegación correspondiente únicamente a mi rol y sin mezclar menús de administración en la web pública.

**Why this priority**: Es la base visual y estructural sobre la que se apoyan las 26 pantallas; garantiza consistencia, cero estilos duplicados y separación clara de contextos de trabajo.

**Independent Test**: Abrir la aplicación sin sesión, como cliente, como dueño/trabajador y como administrador; alternar entre tema `Según el dispositivo`, `Claro` y `Oscuro`; redimensionar de escritorio (1280 px) a celular (375 px) y verificar contraste AA, objetivos táctiles ≥ 44 px, menú móvil y separación de barras/menús laterales.

**Acceptance Scenarios**:

1. **Given** un visitante abre FarmaFind por primera vez sin preferencia guardada, **When** carga la página, **Then** la interfaz adopta automáticamente el tema del dispositivo (`prefers-color-scheme`), usa la tipografía Inter servida desde el propio sitio (sin peticiones a CDN externos) y muestra únicamente la barra horizontal pública (`Inicio`, `Buscar medicamentos`, `Registrar mi farmacia`, `Mi cuenta` y selector de tema) sin enlaces de administración. (`/search/mapa` y `/mapa` redirigen a `/search?vista=mapa`.)
2. **Given** cualquier usuario cambia manualmente el tema a `Oscuro` o `Claro`, **When** navega a otra pantalla o recarga el navegador, **Then** la elección persiste (en navegador y en perfil si tiene sesión) y todos los textos, bordes, chips, gráficos, tarjetas e ilustraciones mantienen contraste WCAG AA.
3. **Given** un dueño/trabajador entra a `/farmacias/panel` o un administrador entra a `/admin/*`, **When** carga su espacio de trabajo, **Then** visualiza un menú lateral propio colapsable con las secciones autorizadas por el servidor y, en pantallas angostas (< 1024 px), un botón accesible que abre y cierra ese menú con foco controlado y tecla `Escape`.
4. **Given** un usuario con preferencia de movimiento reducido (`prefers-reduced-motion: reduce`), **When** interactúa con botones, transiciones, esqueletos de carga o gráficos, **Then** las animaciones se reducen o desactivan sin perder claridad visual ni funcionalidad.

---

### User Story 2 - Experiencia pública clara: inicio, búsqueda fraccionada, mapa, registro y burbuja FarmaIA (Priority: P1)

Como ciudadano que busca medicamentos o farmacias, quiero buscar y comparar precios referenciales por caja, blíster o unidad, reconocer visualmente la forma farmacéutica con ilustraciones limpias, explorar farmacias en el mapa, consultar a FarmaIA desde una burbuja flotante con respuestas ordenadas y poder registrar mi farmacia en español sencillo.

**Why this priority**: Concentra el primer contacto del ciudadano y los flujos de mayor tráfico (búsqueda pública, mapa y FarmaIA).

**Independent Test**: Recorrer `/`, `/search`, `/search/mapa`, `/farmacias/solicitar` y abrir la burbuja de `FarmaIA` en claro, oscuro y celular; buscar un medicamento con venta fraccionada, comparar 2 o 3 ofertas en el gráfico de precio unitario y enviar una consulta educativa y de precios a FarmaIA.

**Acceptance Scenarios**:

1. **Given** una búsqueda pública con ofertas de distintas presentaciones (caja, blíster, unidad), **When** se muestran los resultados, **Then** cada tarjeta muestra la ilustración SVG correspondiente a su `forma_farmaceutica` (o la genérica si falta), las opciones reales publicadas con sus precios, la línea «Equivale a S/ X c/u (referencia)», distancia, horario de hoy y dirección, sin exponer cantidades privadas de stock.
2. **Given** una búsqueda con al menos 2 ofertas comparables, **When** el visitante abre la comparación de ofertas, **Then** visualiza un gráfico animado de barras horizontales comparando el precio unitario de referencia (o precio referencial cuando corresponda) generado exclusivamente con los resultados recibidos de la API, resaltando la opción más económica.
3. **Given** un visitante en cualquier página pública (`/`, `/search`, `/search/mapa`, `/farmacias/solicitar`), **When** abre la burbuja flotante de FarmaIA (que no figura en la barra superior) y consulta por un medicamento o molestia común, **Then** la respuesta se presenta ordenada: sello de «Ficha revisada» con revisor y fecha (cuando existe cita `FICHA`), bloque educativo y opciones de uso habitual, alerta diferenciada «Acude al médico» (o bloque rojo exclusivo de emergencia SAMU 106 si aplica) y tarjetas de los más baratos cerca con opciones fraccionadas y enlace a reservar.
4. **Given** un usuario revisa `/`, `/search/mapa` y `/farmacias/solicitar`, **When** lee etiquetas, avisos y títulos, **Then** no aparece ningún texto con «(Demo)», «ficticio», «TEST/DEMO» ni encabezados técnicos como «Bootstrap».

---

### User Story 3 - Cuenta, seguridad y reservas del cliente unificadas (Priority: P2)

Como cliente o usuario con cuenta, quiero iniciar sesión, crear cuenta, recuperar o cambiar mi contraseña, configurar 2FA cuando corresponda, administrar mi perfil y sesiones, aceptar invitaciones y gestionar mis reservas en una experiencia unificada, clara y con terminología consistente («contraseña» y «Mi cuenta»).

**Why this priority**: Garantiza confianza en los flujos de autenticación, seguridad y reserva del cliente sin fricciones de lenguaje ni estilo.

**Independent Test**: Completar en claro, oscuro y celular el recorrido `/identity` (acceso, restablecimiento, cambio obligatorio de contraseña temporal, 2FA QR/código, invitaciones), `/mi-perfil` (edición con toast accesible, sesiones, avisos) y `/reservations` (crear reserva eligiendo nivel caja/blíster/unidad con precio del momento y cancelar una reserva propia).

**Acceptance Scenarios**:

1. **Given** un visitante o usuario en `/identity`, **When** interactúa con registro, inicio de sesión, recuperación de contraseña, cambio temporal obligatorio o verificación 2FA, **Then** todas las pantallas usan «contraseña» (nunca «clave» de forma inconsistente), títulos claros («Mi cuenta» en lugar de «FarmaFind — Identidad») y estados de carga, error y validación accesibles.
2. **Given** un usuario autenticado en `/mi-perfil`, **When** guarda sus datos personales, solicita cambio de correo, cambia contraseña o cierra sesiones, **Then** recibe confirmación mediante toast accesible (`aria-live="polite"`) y las tarjetas mantienen jerarquía limpia en claro y oscuro.
3. **Given** un cliente que llega desde búsqueda pública a `/reservations` con una oferta fraccionada, **When** elige entre envase, fracción o unidad y cantidad, **Then** ve las opciones disponibles con su etiqueta automática, precio congelado del momento, total calculado, precio unitario de referencia y, al cancelar una reserva activa, se solicita confirmación clara antes de ejecutar la acción.

---

### User Story 4 - Panel de farmacia moderno con gráficos reales y operación en celular (Priority: P2)

Como dueño, administrador o trabajador delegado de una farmacia, quiero gestionar el resumen operativo con gráficos en vivo de mis datos, mi farmacia (datos, ubicación en mapa y horario), inventario desglosado («23 cajas + 7 tabletas»), importaciones paso a paso, cola de reservas, historial, personal y configuración desde un menú lateral ordenado y usable también en celular.

**Why this priority**: Es la herramienta diaria de trabajo de las farmacias afiliadas y concentra el mayor volumen de tablas, formularios y datos visualizables.

**Independent Test**: Ingresar como dueño y como trabajador con permisos parciales a `/farmacias/panel`; verificar que cada rol ve solo sus secciones autorizadas, comprobar todos los gráficos animados con datos reales de la API, probar tablas convertidas en tarjetas a 375 px, probar importación directa paso a paso y revocación de personal con confirmación roja.

**Acceptance Scenarios**:

1. **Given** un usuario autorizado entra a `/farmacias/panel`, **When** visualiza la sección `Resumen`, **Then** ve tarjetas KPI y gráficos animados alimentados únicamente por `GET .../reservas/resumen` y `GET .../inventario/resumen` (estado del stock con/sin stock y reservas activas pendientes/confirmadas/por vencer), ocultando automáticamente cualquier bloque cuya capacidad no posea.
2. **Given** el usuario abre `Inventario`, **When** consulta sus existencias en escritorio o celular, **Then** ve un gráfico animado de salud del stock (saludable, stock bajo, sin stock) derivado de la lista ya cargada, stock desglosado («23 cajas + 7 tabletas»), ilustración por forma farmacéutica, precios por nivel, mínimo por unidad editable (`SaleSettings`) y, en pantallas angostas, cada fila de tabla se transforma en tarjeta legible sin desplazamiento horizontal forzado.
3. **Given** el usuario abre `Importar`, **When** sube un archivo CSV/XLSX, **Then** un stepper visual lo guía por los pasos (Subir archivo → Revisar columnas → Vista previa → Confirmar), mostrando un gráfico apilado del resumen del lote (nuevos, se actualizarán, sin cambios, excluidas) y los avisos no bloqueantes con chips semánticos.
4. **Given** el usuario abre `Historial` o `Personal`, **When** revisa importaciones, reservas atendidas o trabajadores, **Then** ve gráficos de historial de importaciones recientes y reservas cerradas con datos ya devueltos por la API, y toda acción destructiva (revocar acceso de trabajador, revocar invitación) se presenta en rojo y exige confirmación explícita.

---

### User Story 5 - Panel de administración aislado con supervisión visual y acciones destructivas seguras (Priority: P2)

Como administrador o revisor de plataforma con 2FA, quiero operar desde un menú lateral propio las pantallas de solicitudes de farmacias, gestión de estado de farmacias, revisión de ubicaciones y revisión de catálogo/importaciones, con gráficos de apoyo basados en datos reales y confirmaciones rojas obligatorias en acciones irreversibles o críticas.

**Why this priority**: Protege la calidad operativa de la plataforma, elimina la contaminación visual de enlaces admin en la barra pública y previene errores humanos en decisiones críticas.

**Independent Test**: Ingresar como revisor con 2FA a `/admin/farmacias/solicitudes`, `/admin/farmacias/estado`, `/admin/farmacias/ubicaciones` y `/admin/catalogo/propuestas` (pestañas Propuestas e Importaciones); verificar menú lateral propio, gráficos con datos reales, puerta 2FA y diálogo de confirmación en rojo para rechazar, suspender y desactivar productos.

**Acceptance Scenarios**:

1. **Given** un administrador abre cualquier ruta `/admin/*`, **When** carga la vista, **Then** se muestra el menú lateral administrativo con las secciones a las que el servidor le concede acceso, manteniendo la barra pública fuera de este espacio y sin exponer jamás precios ni existencias privadas de farmacias.
2. **Given** el administrador revisa solicitudes (`/admin/farmacias/solicitudes`), estado de farmacias (`/admin/farmacias/estado`) o catálogo (`/admin/catalogo/propuestas`), **When** los datos cargan, **Then** se renderizan gráficos dinámicos con los datos ya entregados por cada endpoint (solicitudes por estado, farmacias activas vs suspendidas, propuestas pendientes por farmacia y actividad reciente de importaciones sin precios ni stock).
3. **Given** el administrador pulsa «Rechazar» (en solicitudes, ubicaciones o catálogo), «Suspender farmacia» o «Desactivar producto», **When** intenta ejecutar la acción, **Then** el botón tiene estilo destructivo rojo y abre un diálogo modal de confirmación explícito (con foco inicial seguro en «Cancelar»/«Volver») antes de enviar la petición al servidor.

---

### Edge Cases

- **Sin datos o listas vacías**: cada listado, tabla y gráfico muestra un estado vacío ilustrado con mensaje claro y acción sugerida cuando la API devuelve 0 elementos (ningún gráfico queda vacío o roto con `NaN`).
- **Errores de red, sesión expirada o permisos denegados (`401`/`403`)**: se muestran avisos claros con `role="alert"` y botón de reintento o acceso a cuenta, sin ocultar errores ni mostrar esqueletos infinitos.
- **Farmacia suspendida**: si el dueño ingresa a `/farmacias/panel` y su farmacia está `INACTIVA`, se mantiene la pantalla dedicada de farmacia suspendida con historial de auditoría y chip rojo, sin mostrar pestañas operativas.
- **Fallo de mapa o sin ubicación verificada**: si fallan las teselas de OpenStreetMap, permanecen visibles las tarjetas, direcciones textuales y botones de acción.
- **Nombres largos o cantidades grandes en celular (375 px)**: el diseño evita desbordamiento horizontal (`overflow-x`), ajusta encabezados, convierte tablas a tarjetas y mantiene objetivos táctiles ≥ 44 px.
- **Tema del sistema cambiado en vivo**: cuando el usuario tiene `Según el dispositivo`, al cambiar el tema del SO se actualizan tokens CSS y colores de los gráficos sin recargar.
- **Forma farmacéutica ausente o nueva**: cualquier valor vacío o no reconocido en `forma_farmaceutica` usa la ilustración genérica sin error.
- **Consultas de emergencia en FarmaIA**: ante `URGENCIA`, el bloque rojo de emergencia (SAMU 106) se muestra siempre solo, sin tarjetas ni opciones de producto (regla D-08 intacta).

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001 (Sistema de diseño centralizado)**: El frontend DEBE definir una única fuente de verdad de tokens visuales (`design/tokens.css`), estilos estructurados y componentes reutilizables (`design/`), eliminando estilos duplicados o colores fijos dispersos fuera de los tokens.
- **FR-002 (Paleta Arctic Cyan claro y oscuro)**: La interfaz DEBE implementar la paleta Arctic Cyan —azul `#0369A1`, cian `#38BDF8`, jade `#1F8C75`, ámbar `#EDA530`, claro `#F5F8FC`/`#FFFFFF` y oscuro `#0C1420`/`#162334`— con paridad visual pantalla por pantalla en ambos modos, arranque automático según `prefers-color-scheme` y persistencia de la preferencia del usuario.
- **FR-003 (Estética y profundidad controlada)**: La interfaz DEBE incorporar degradados suaves en botones primarios, íconos destacados, cabeceras y tarjetas destacadas, resplandores sutiles de fondo, barra superior con efecto vidrio (`backdrop-filter`), sombras escalonadas con profundidad e ilustraciones SVG con volumen, evitando saturación cromática excesiva.
- **FR-004 (Tipografía local e iconografía)**: La aplicación DEBE servir la fuente **Inter** desde los propios assets compilados (cero peticiones a Google Fonts o CDN externos), usar texto base ≥ 14 px, íconos vectoriales **Lucide** consistentes y **una sola librería de gráficos gratuita y liviana** (costo US$0).
- **FR-005 (Componentes avanzados reutilizables)**: El sistema de diseño DEBE proveer componentes accesibles reutilizables para: pestañas (`Tabs`), indicador de pasos (`Stepper`), tabla adaptable a tarjetas en celular (`ResponsiveTable`), chips de estado (`StatusBadge`, estrictamente máximo 4 colores semánticos + neutro), pantallas vacías ilustradas (`EmptyState`), esqueletos de carga (`Skeleton`), notificaciones emergentes (`Toast`), menú lateral colapsable (`Sidebar`) y diálogo modal de confirmación destructiva (`ConfirmDialog`).
- **FR-006 (Microinteracciones y movimiento reducido)**: Todas las transiciones, hover, aperturas de paneles y animaciones de gráficos DEBEN ser suaves y respetar `@media (prefers-reduced-motion: reduce)` reduciendo o desactivando el movimiento.
- **FR-007 (Gráficos dinámicos solo con datos existentes de API)**: Los gráficos animados DEBEN alimentarse exclusivamente con datos que los endpoints actuales ya devuelven, sin crear ni modificar endpoints de backend. Todo gráfico que requiera datos no entregados hoy (p. ej. histórico de precios, serie temporal de reservas en resumen o resumen multi-estado de ubicaciones) queda fuera de implementación y registrado como mejora futura en `research.md`.
- **FR-008 (Navegación separada por rol)**: La navegación pública DEBE consistir en una barra horizontal superior con 3 enlaces —`Inicio` (`/`), `Buscar medicamentos` (`/search`) y `Registrar mi farmacia` (`/farmacias/solicitar`)—, más `Mi cuenta` y `Tema`, sin mostrar opciones administrativas (`D-04` actualizada, Opción A). Las rutas antiguas `/search/mapa` y `/mapa` DEBEN redirigir a `/search?vista=mapa`, donde el visitante puede explorar farmacias verificadas sin medicamento con radio `5/10/20 km` (endpoints F07 existentes), horario semanal y enlace a OpenStreetMap. El panel de farmacia (`/farmacias/panel`) y el panel administrativo (`/admin/*`) DEBEN contar con menú lateral propio colapsable, y en pantallas angostas mostrar botón accesible de menú.
- **FR-009 (Burbuja flotante FarmaIA ordenada)**: FarmaIA DEBE vivir únicamente como burbuja flotante de chat en las páginas públicas (fuera de la barra de navegación y oculta en `/admin/*` y `/bootstrap`). Sus respuestas DEBEN estructurarse visualmente en orden claro: sello de «Ficha revisada» (cuando hay fuente `FICHA`), contenido educativo y opciones de uso habitual, alerta diferenciada «Acude al médico» (o bloque rojo exclusivo de emergencia) y tarjetas de los más baratos cerca.
- **FR-010 (Venta fraccionada visible)**: En búsqueda pública, comparación, FarmaIA, reservas e inventario propio DEBEN destacarse con claridad las opciones reales disponibles (`caja`/`frasco`/`tubo`, `blíster`/`tira`, `tableta`/`cápsula`/`unidad`), la leyenda «Equivale a S/ X c/u (referencia)» y el stock desglosado («23 cajas + 7 tabletas») sin revelar nunca cantidades privadas en vistas públicas.
- **FR-011 (Ilustración automática por forma farmacéutica)**: El sistema DEBE mapear automáticamente las 16 formas farmacéuticas de la base de datos a 11 ilustraciones SVG originales con volumen más 1 ilustración genérica de respaldo (sin fotografías externas), reutilizándolas en tarjetas de búsqueda, comparación, FarmaIA, reservas e inventario.
- **FR-012 (Lenguaje sencillo y consistente)**: Todas las pantallas DEBEN usar español sencillo y homogéneo, eliminando referencias visibles a «(Demo)», «TEST/DEMO», «ficticio» y títulos técnicos («FarmaFind — Identidad/Inventario/Reservas/Ubicación»), y unificando la terminología en «contraseña» y «Mi cuenta».
- **FR-013 (Acciones destructivas con confirmación)**: Toda acción destructiva o irreversible (suspender farmacia, rechazar solicitud/ubicación/propuesta, desactivar producto, revocar acceso/invitación de personal, cancelar reserva) DEBE distinguirse en rojo semántico y requerir confirmación explícita antes de enviar la mutación.
- **FR-014 (Accesibilidad WCAG AA y teclado)**: Todos los pares de texto/superficie y controles/bordes DEBEN cumplir WCAG 2.1 AA (≥ 4.5:1 texto normal, ≥ 3:1 texto grande/bordes/foco) en claro y oscuro, todos los objetivos táctiles interactivos DEBEN medir ≥ 44 × 44 px y cada pantalla DEBE ser 100 % operable por teclado con foco visible y orden lógico.
- **FR-015 (Exclusiones explícitas e invariantes)**: Quedan fuera el buscador `Ctrl+K`, notificaciones inexistentes en la API, cambios en `backend/` o `notifications/` y cambios en migraciones SQL. Todas las pruebas existentes (unitarias, contratos y E2E) DEBEN mantenerse en verde y se agregarán pruebas automatizadas de contraste y teclado.

### Key Entities *(UI / Visual Domain — sin cambios en modelo de BD)*

- **Design Token Set**: Conjunto único de variables CSS por tema (`light`, `dark`, `system`) que define superficies, tintas, acentos Arctic Cyan, 4 colores semánticos + neutro, degradados, sombras, radios, tipografía y espaciado.
- **Dosage Form Illustration**: Mapeo determinista de los 16 valores de `forma_farmaceutica` (`tableta`, `capsula`, `jarabe`, `suspension`, `solucion`, `gotas`, `crema`, `gel`, `unguento`, `inyectable`, `supositorio`, `ovulo`, `sobre`, `parche`, `spray`, `inhalador`) + valor vacío a 12 componentes SVG vectoriales propios adaptables al tema.
- **Chart ViewModel**: Transformación pura en frontend desde respuestas reales de la API existente hacia datasets validados para la librería de gráficos, incluyendo resumen tabular accesible para lectores de pantalla.
- **Role Navigation Shell**: Configuración visual que determina si la ruta activa renderiza la barra pública, el layout con menú lateral de farmacia o el layout con menú lateral administrativo, siempre subordinado a la autorización del servidor.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001 (Cobertura total)**: El 100 % de las 26 pantallas funcionales (59 archivos JSX) utiliza exclusivamente el nuevo sistema de diseño Arctic Cyan en modo claro y oscuro, con 0 clases visuales legadas sin migrar.
- **SC-002 (Accesibilidad verificada)**: 100 % de los pares de tokens cumplen contraste WCAG 2.1 AA en prueba automatizada en claro y oscuro; 0 violaciones `critical` o `serious` en `axe-core` en todas las pantallas públicas, cuenta, farmacia y administración en ambos temas; 100 % de objetivos interactivos ≥ 44 px; navegación completa por teclado verificada automáticamente.
- **SC-003 (Cero dependencias externas de fuentes y costo US$0)**: 0 peticiones de red a CDN externos de tipografía o íconos durante carga en navegador (verificado por prueba Playwright con bloqueo de orígenes externos) y costo adicional de US$0.
- **SC-004 (Gráficos 100 % respaldados por API actual)**: 100 % de los gráficos implementados (9 gráficos propuestos en 4 áreas) funcionan sin ningún cambio en `backend/` ni `migrations/`, respetan `prefers-reduced-motion` y degradan limpiamente ante listas vacías.
- **SC-005 (Rendimiento y peso controlado)**: El bundle de producción del frontend compila sin advertencias de dependencias rotas en React 19 + Vite 7, carga la fuente Inter local y mantiene el incremento de JavaScript de gráficos e íconos por debajo de 45 KB gzipped mediante tree-shaking y carga diferida donde aplique.
- **SC-006 (Regresión y aceptación humana)**: 100 % de las pruebas existentes del repositorio pasan en CI tras cada una de las 6 fases y Andre valida visualmente cada fase en escritorio (claro y oscuro) y celular (375 px) antes de su integración.

---

## Assumptions & Open Decisions

### Supuestos base

- La lógica de negocio, endpoints `/api/v1/*`, políticas RLS, CSRF, 2FA, Redis y límites clínicos de FarmaIA permanecen intactos.
- Los navegadores objetivo son versiones modernas de Chrome, Edge, Firefox y Safari (escritorio y móvil) con soporte para CSS custom properties, `backdrop-filter`, `<dialog>` y `prefers-color-scheme`/`prefers-reduced-motion`.
- Las rutas URL actuales (`/`, `/search`, `/search/mapa`, `/farmacias/solicitar`, `/identity`, `/mi-perfil`, `/reservations`, `/farmacias/panel`, `/admin/farmacias/solicitudes`, `/admin/farmacias/estado`, `/admin/farmacias/ubicaciones`, `/admin/catalogo/propuestas`, `/inventory`, `/ubicacion`, `/bootstrap`) se conservan para no romper enlaces ni pruebas E2E.

### Decisiones abiertas para aprobación de Andre (antes de Fase 1)

| ID | Tema | Opciones | Recomendación |
|---|---|---|---|
| **D-01** | Librería de gráficos gratuita y liviana (React 19, MIT, US$0) | **A)** `chart.js` v4 con tree-shaking (~30 KB gzipped) y wrapper propio `<ChartCanvas>` (sin `react-chartjs-2`). **B)** `recharts` v3 (SVG React 19, ~55–90 KB gzipped). **C)** SVG manual sin librería (menor interactividad). | **A** — Más liviana, animaciones fluidas, cero conflictos con React 19, lee tokens CSS y expone tabla `sr-only`. |
| **D-02** | Empaquetado local de la fuente Inter (sin CDN) | **A)** `@fontsource-variable/inter` (1 archivo variable `.woff2` ~75 KB, todos los pesos 400–800, 0 KB JS). **B)** `@fontsource/inter` estático (pesos 400/500/600/700 por separado). | **A** — Menos peticiones HTTP y mejor flexibilidad tipográfica para encabezados y cifras. |
| **D-03** | Bloque técnico «FarmaFind — Bootstrap» en la portada `/` | **A)** Retirarlo de `Home.jsx` (manteniendo intacta la ruta `/bootstrap` para F00) y actualizar `bootstrap.spec.js` y `f08/navigation.test.jsx` en Fase 2. **B)** Dejarlo oculto visualmente (`visually-hidden`) en `/` sin tocar esas 2 pruebas. | **A** — Limpia completamente `/` de texto técnico también para lectores de pantalla. |
| **D-04** | Acceso a Panel de Farmacia / Admin desde páginas públicas | **A)** Barra pública estrictamente con 4 enlaces (`Inicio`, `Buscar medicamentos`, `Farmacias`, `Registrar mi farmacia`); acceso al panel desde `Mi cuenta` (y/o píldora discreta «Mi panel» junto a `Mi cuenta`, nunca las 4 rutas admin sueltas). **B)** Mostrar un único enlace «Panel de farmacia» o «Administración» en la barra pública cuando haya sesión de ese rol. | **A** — Mantiene la barra pública 100 % limpia y libre de opciones de administración, mientras permite volver al panel en 1–2 clics. |
| **D-05** | Ubicación del gráfico comparador de precio unitario en `Buscar medicamentos` | **A)** Mostrarlo en el panel de comparación (al marcar 2–3 ofertas) **y** en una tarjeta plegable opcional en resultados cuando haya ≥ 2 ofertas comparables del mismo medicamento. **B)** Mostrarlo únicamente dentro del panel de comparación al marcar 2–3 ofertas. | **A** — Da valor visual inmediato sin saturar la lista de tarjetas. |
