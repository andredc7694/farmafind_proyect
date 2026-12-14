# Design System: FarmaFind — Arctic Cyan Healthcare SaaS

**Spec**: `037-rediseno-frontend` | **Versión**: `1.0.0-draft` | **Fecha**: 2026-12-12  
**Estética**: Minimalista Moderno Premium · Healthcare SaaS · Tecnológico e innovador · Accesible WCAG 2.1 AA en claro y oscuro.

---

## 1. Principios de diseño

1. **Claridad clínica antes que adorno**: cada pantalla prioriza precio, disponibilidad referencial, forma farmacéutica y acciones claras; los degradados y resplandores guían la vista sin saturación cromática.
2. **Paridad real entre modo claro y modo oscuro**: el modo oscuro no es una inversión automática; cada superficie, sombra, borde, gráfico e ilustración tiene valores calibrados sobre `#0C1420` y `#162334`.
3. **Una sola fuente de verdad**: todos los colores, radios, sombras, tipografía y espaciados viven en `frontend/src/design/tokens.css`. Ningún componente define hexadecimales sueltos (salvo la caja blanca `#FFFFFF` del código QR de 2FA para escaneo fiable).
4. **Semántica estricta (máximo 4 colores)**: Azul/Cian (informativo/primario), Jade (éxito/disponible/verificado), Ámbar (alerta/pendiente/stock bajo) y Rojo (peligro/error/destructivo), más gris pizarra neutro.
5. **Accesibilidad de fábrica**: texto base ≥ 14 px, objetivos táctiles ≥ 44 × 44 px, contraste AA probado automáticamente en CI y respeto total a `prefers-reduced-motion`.

---

## 2. Paleta Arctic Cyan y verificación WCAG 2.1 AA

Todos los pares siguientes fueron verificados matemáticamente con `frontend/src/design/contrast.js` (29/29 pares aprobados en claro y 29/29 en oscuro).

### Tokens de color

| Token CSS | Modo Claro (`:root`) | Modo Oscuro (`[data-theme='dark']` y `prefers-color-scheme: dark`) | Uso |
|---|---|---|---|
| `--canvas` | `#f5f8fc` | `#0c1420` | Fondo general de página |
| `--surface` | `#ffffff` | `#162334` | Tarjetas, paneles, barras, modales |
| `--surface-soft` | `#eef4fa` | `#1c2c42` | Sub-superficies, cabeceras de tabla, bloques secundarios |
| `--surface-elevated` | `#ffffff` | `#1e3048` | Popovers, menús desplegables, toasts |
| `--ink` | `#0f1f33` | `#eaf2fb` | Texto principal (`15.60:1` claro / `16.36:1` oscuro sobre canvas) |
| `--ink-muted` | `#475c73` | `#a6bdd6` | Texto secundario, pistas (`6.89:1` claro / `8.21:1` oscuro sobre surface) |
| `--primary` | `#0369a1` | `#38bdf8` | Acción primaria, enlaces activos, acento marca (`5.93:1` / `7.40:1`) |
| `--primary-hover` | `#02527e` | `#7dd3fc` | Hover/active en botones primarios |
| `--on-primary` | `#ffffff` | `#062033` | Texto sobre `--primary` (`5.93:1` / `7.77:1`) |
| `--cyan` | `#38bdf8` | `#38bdf8` | Resplandores, bordes acento, series secundarias de gráficos |
| `--cyan-ink` | `#0369a1` | `#7dd3fc` | Texto sobre `--cyan-tint` (`5.24:1` / `8.04:1`) |
| `--cyan-tint` | `#e0f4fe` | `#13314a` | Fondo de chip informativo / estado activo |
| `--jade` | `#1f8c75` | `#34d399` | Acento salud, gráfico positivo, íconos de éxito (`4.14:1` / `8.25:1`) |
| `--jade-dark` | `#146e5b` | `#6ee7b7` | Texto de éxito y sello «Ficha revisada» (`5.41:1` / `8.40:1` sobre `--jade-tint`) |
| `--jade-tint` | `#dff5ef` | `#123834` | Fondo de chip éxito, disponibilidad y confirmación |
| `--amber` | `#eda530` | `#f5b942` | Indicador gráfico de alerta / stock bajo / pendiente |
| `--amber-ink` | `#825200` | `#fcd37b` | Texto de advertencia y alerta «Acude al médico» (`6.04:1` / `9.48:1`) |
| `--amber-tint` | `#fef3dc` | `#3b2c12` | Fondo de chip pendiente/advertencia |
| `--danger` | `#b42318` | `#f87171` | Acciones destructivas, errores, sin stock (`6.57:1` / `5.73:1`) |
| `--danger-hover` | `#911c13` | `#fca5a5` | Hover en botones destructivos |
| `--on-danger` | `#ffffff` | `#2b0909` | Texto sobre `--danger` (`6.57:1` / `6.63:1`) |
| `--danger-tint` | `#fdecec` | `#3f191d` | Fondo de error, chip rechazado/suspendido y emergencia |
| `--neutral-bg` | `#e7eef6` | `#22334a` | Fondo de chip neutro (`Borrador`, `Cancelada`, `Sin cambios`) |
| `--neutral-ink` | `#364b63` | `#c3d5e8` | Texto de chip neutro (`7.66:1` / `8.54:1`) |
| `--line` | `#d6e3f0` | `#263a54` | Divisores sutiles y bordes de tarjetas |
| `--line-strong` | `#6a829c` | `#6d88a8` | Bordes enfatizados (`3.97:1` / `4.33:1`) |
| `--control-border` | `#6a829c` | `#6d88a8` | Bordes de inputs, selects y botones secundarios (`≥ 3:1`) |
| `--focus` | `#0369a1` | `#38bdf8` | Anillo `:focus-visible` de 3 px con `offset: 2px` |
| `--selection` | `#bae6fd` | `#1b496e` | Selección de texto (`12.52:1` / `8.36:1`) |

### Degradados suaves, vidrio y profundidad

- **Degradado primario controlado**:
  - Claro: `linear-gradient(135deg, #0369a1 0%, #0284c7 100%)` (texto `#ffffff`, contraste mínimo garantizado `≥ 4.5:1` en ambos extremos).
  - Oscuro: `linear-gradient(135deg, #38bdf8 0%, #0ea5e9 100%)` (texto `#062033`, contraste `≥ 5.9:1`).
- **Degradado marca / hero**:
  - Claro: fondo radial sutil `radial-gradient(60% 50% at 85% 15%, rgba(56, 189, 248, 0.16), transparent 70%), linear-gradient(135deg, #0b3c60 0%, #0369a1 58%, #146e5b 100%)`.
  - Oscuro: `radial-gradient(60% 50% at 85% 15%, rgba(56, 189, 248, 0.14), transparent 70%), linear-gradient(135deg, #0c1b2e 0%, #102a45 60%, #113537 100%)`.
- **Efecto vidrio en barra superior (`--glass-bg`)**:
  - Claro: `rgba(255, 255, 255, 0.84)` con `backdrop-filter: blur(14px) saturate(140%)` y borde inferior `1px solid var(--line)`.
  - Oscuro: `rgba(12, 20, 32, 0.84)` con `backdrop-filter: blur(14px) saturate(140%)` y borde inferior `1px solid var(--line)`.
- **Sombras escalonadas**:
  - `--shadow-sm`: `0 2px 8px rgba(15, 31, 51, 0.05)` (oscuro: `0 2px 10px rgba(0, 0, 0, 0.35)`).
  - `--shadow-md`: `0 10px 28px rgba(15, 31, 51, 0.08)` (oscuro: `0 12px 32px rgba(0, 0, 0, 0.48)`).
  - `--shadow-lg`: `0 20px 52px rgba(3, 105, 161, 0.14)` (oscuro: `0 24px 56px rgba(0, 0, 0, 0.62)`).

---

## 3. Tipografía y escala espacial

- **Familia**: `'Inter Variable', 'Inter', system-ui, -apple-system, sans-serif` (servida localmente con `@fontsource-variable/inter`; `font-variant-numeric: tabular-nums` para precios, conteos y tablas).
- **Escala tipográfica (base ≥ 14 px, cuerpo 16 px)**:
  - `--text-xs`: `0.875rem` (14 px) — metadatos, etiquetas de tabla, chips, notas (mínimo legible en toda la UI).
  - `--text-sm`: `0.9375rem` (15 px) — controles, celdas de tabla, descripciones compactas.
  - `--text-base`: `1rem` (16 px) — cuerpo de texto e inputs (evita zoom automático en iOS).
  - `--text-lg`: `1.125rem` (18 px) — subtítulos de tarjetas y leads.
  - `--text-xl`: `1.375rem` (22 px) — títulos de sección (`h2` en paneles).
  - `--text-2xl`: `clamp(1.75rem, 3vw, 2.35rem)` — títulos de página (`h1`).
  - `--text-hero`: `clamp(2.25rem, 4.6vw, 3.6rem)` — titular de portada.
- **Espaciado**: múltiplos de 4 px (`--space-1: 4px` … `--space-12: 48px`).
- **Radios**: `--radius-sm: 8px` (inputs/botones), `--radius-md: 12px` (tarjetas/tablas), `--radius-lg: 18px` (contenedores/paneles), `--radius-pill: 999px` (chips/burbuja).
- **Objetivos táctiles**: `min-height: 44px` y `min-width: 44px` (cuando es botón solo-icono) en todos los controles interactivos.

---

## 4. Mapa de 4 colores semánticos para `StatusBadge`

| Color semántico | Token fondo / texto | Estados cubiertos en toda la app |
|---|---|---|
| **1. Informativo (Azul/Cian)** | `--cyan-tint` / `--cyan-ink` | `En revisión`, `Nuevo`, `Por actualizar`, `Comparación`, `Abierto hoy` |
| **2. Éxito (Jade)** | `--jade-tint` / `--jade-dark` | `Disponible`, `Activa`, `Aprobada`, `Confirmada`, `Entregada`, `Verificada`, `Ficha revisada`, `Más barato` |
| **3. Advertencia (Ámbar)** | `--amber-tint` / `--amber-ink` | `Pendiente`, `Stock bajo`, `Por vencer`, `Por completar`, `Corrección pedida (Observada)`, `Aviso`, `Bajo mínimo`, `Acude al médico` |
| **4. Peligro (Rojo)** | `--danger-tint` / `--danger` | `Sin stock`, `Rechazada`, `Suspendida (Inactiva)`, `Expirada`, `Error`, `Emergencia`, `Desactivado` |
| *Neutro (Pizarra)* | `--neutral-bg` / `--neutral-ink` | `Borrador`, `Cancelada`, `Sin cambios`, `Reemplazada`, `Cerrado` |

> **Regla**: cada chip acompaña siempre su color con texto claro (y opcionalmente ícono Lucide de 14 px); nunca comunica estado únicamente por color.

---

## 5. Catálogo de componentes reutilizables (`frontend/src/design/`)

| Componente | Archivo | Responsabilidad y accesibilidad |
|---|---|---|
| `Button` | `Primitives.jsx` | Variantes `primary` (degradado Arctic Cyan), `secondary`, `ghost`, `danger` (rojo sólido/contorno), `sm`/`md`/`lg`, siempre `min-height: 44px`, soporte de ícono Lucide y estado `loading`. |
| `Card` / `KpiCard` | `Primitives.jsx` | Tarjeta base (`surface` + `line` + `shadow-sm`) y tarjeta KPI con ícono, cifra tabular y variación/pista. |
| `Field` / `SelectField` | `Primitives.jsx` | Etiqueta arriba, ayuda (`aria-describedby`), validación (`aria-invalid` + `role="alert"`). |
| `StatusBadge` | `StatusBadge.jsx` | Chip con los 4 tonos semánticos + neutro; mapeo centralizado de estados de reservas, solicitudes, ubicaciones, propuestas y stock. |
| `Tabs` | `Tabs.jsx` | Patrón WAI-ARIA `tablist`/`tab`/`tabpanel` con navegación por flechas (`←`/`→`/`Home`/`End`), variante píldora o subrayada. |
| `Stepper` | `Stepper.jsx` | Pasos numerados con estado `done`/`current`/`upcoming`, barra de progreso conectora (usado en Importar, Restablecer contraseña y guías de solicitud). |
| `ResponsiveTable` | `ResponsiveTable.jsx` | Tabla semántica `<table>` en escritorio (`≥ 768px`) que pasa automáticamente a lista de tarjetas etiquetadas (`data-label`) en celular (`< 768px`) sin scroll horizontal forzado. |
| `EmptyState` | `EmptyState.jsx` | Ilustración SVG liviana por contexto (búsqueda, inventario, reservas, historial, solicitudes), título, explicación y CTA opcional. |
| `Skeleton` | `Skeleton.jsx` | Esqueletos de carga (`SkeletonCard`, `SkeletonTable`, `SkeletonKpiGrid`) con shimmer suave desactivado en `prefers-reduced-motion`. |
| `Toast` | `Toast.jsx` | Notificación accesible (`role="status"` / `role="alert"`, `aria-live="polite"`), auto-cierre solo para éxitos (6 s), persistente para errores, botón cerrar ≥ 44 px. |
| `ConfirmDialog` | `Primitives.jsx` | Modal nativo `<dialog>` con variante `danger` (botón confirmar rojo, foco inicial siempre en «Cancelar»/«Volver», cierre con `Escape`). |
| `SidebarLayout` | `SidebarLayout.jsx` | Layout de 2 columnas para Farmacia y Admin: barra lateral colapsable en escritorio (`256px` ↔ `72px` con tooltips), cajón deslizable (`drawer`) con botón hamburguesa en `< 1024px`, retorno de foco y bloqueo de scroll al abrir. |
| `ChartCanvas` + `ChartCard` | `charts/ChartCanvas.jsx` | Wrapper React 19 sobre `chart.js` v4 tree-shaken, paleta Arctic Cyan sincronizada al tema, respeta `prefers-reduced-motion`, incluye `<table className="visually-hidden">` accesible y fallback seguro en `jsdom`. |
| `DosageFormIllustration` | `illustrations/DosageFormIllustration.jsx` | Selector automático que recibe `formaFarmaceutica` y devuelve una de las 11 ilustraciones SVG originales o la genérica, en tamaños `sm` (40 px), `md` (56 px) y `lg` (72 px). |

---

## 6. Arquitectura de hojas de estilo (sin duplicación)

En lugar de un único `style.css` de 447 líneas con reglas solapadas entre `.bootstrap` y `.page-stack`, los estilos se organizan en un único punto de entrada (`frontend/src/design/index.css`) importado en `main.jsx`:

```text
frontend/src/design/
├── tokens.css        # Única fuente de verdad de variables (:root, [data-theme='dark'], prefers-color-scheme)
├── base.css          # Reset accesible, tipografía Inter, :focus-visible, skip-link, reduced-motion
├── layout.css        # Barra de vidrio pública, SidebarLayout colapsable, contenedores responsivos, footer
├── components.css    # Button, Card, Tabs, Stepper, ResponsiveTable, StatusBadge, Skeleton, Toast, Dialog, ChartCard
├── screens.css       # Ajustes específicos de portada, búsqueda/mapa, burbuja FarmaIA, paneles y Leaflet
└── index.css         # Importa en orden estricto: tokens -> base -> layout -> components -> screens
```

---

## 7. Reglas de diseño para pantallas y breakpoints

| Breakpoint | Ancho | Comportamiento estructural |
|---|---|---|
| **Móvil** | `320px – 767px` | Barra pública compacta con botón menú; Sidebar convertido en cajón modal; tablas pasan a tarjetas; formularios en 1 columna; burbuja FarmaIA como hoja inferior (`80dvh`); botones de acción ancho completo cuando corresponda. |
| **Tableta** | `768px – 1023px` | Grillas de 2 columnas; tablas visibles con columnas prioritarias; Sidebar accesible vía botón cajón; vista Lista/Mapa apilada o alternable. |
| **Escritorio** | `≥ 1024px` | Barra pública horizontal de vidrio (`max-width: 1240px`); Sidebar persistente y colapsable en Farmacia y Admin; vista dividida en `PublicSearch` (Lista + Mapa sticky) y en paneles maestro-detalle de Admin; FarmaIA como panel lateral `420px`. |

---

## 8. Reglas de modo oscuro (revisión pantalla por pantalla)

1. Nunca usar `#FFFFFF` puro como fondo de tarjeta en modo oscuro: usar `#162334` (`--surface`) sobre `#0C1420` (`--canvas`), con bordes `#263A54` (`--line`) para separación limpia sin halos duros.
2. En el mapa de OpenStreetMap (Leaflet), aplicar atenuación sutil en modo oscuro al contenedor de teselas (`filter: brightness(0.88) contrast(1.06)`) manteniendo popups y marcadores `.ff-marker` con tokens `--surface`/`--ink` sin inversión de color.
3. En el QR de 2FA (`MfaEnroll.jsx`), mantener siempre fondo blanco puro `#FFFFFF` y módulos `#000000` con margen quiet-zone de 4 módulos para garantizar lectura por cualquier cámara en modo oscuro.
4. En `ChartCanvas`, actualizar automáticamente colores de rejilla (`--line`), etiquetas (`--ink-muted`), tooltips (`--surface-elevated`, `--ink`) y series (`--primary`, `--cyan`, `--jade`, `--amber`, `--danger`) al cambiar tema.

## 9. Patrón de formularios internos (base para Fase 5)

- En páginas de panel, usar secciones de dos columnas: icono, título y explicación a la izquierda; campos y controles a la derecha. En pantallas angostas, apilar las columnas. No anidar tarjetas dentro de tarjetas.
- Para opciones booleanas ya existentes en el contrato, usar interruptores con etiqueta de estado y foco visible. No crear opciones de producto nuevas para completar el diseño.
- Guardar el valor inicial y mostrar una barra fija «Tienes cambios sin guardar» solo cuando el formulario está modificado. La barra ofrece «Descartar» y «Guardar cambios»; descartar restaura los valores iniciales. Mantener validaciones y llamadas existentes.
- El patrón se aplica a perfil privado, configuración, precio mínimo por unidad y ajustes de reservas. Claro y oscuro usan exclusivamente los tokens de superficie, borde, tinta y estado ya definidos.
- Texto de formularios y tablas: mínimo 14 px; acciones táctiles: mínimo 44 px.

## 10. Acento oficial de FarmaIA

Decisión de Andre (2026-12-13): el violeta de Inicio se queda como color de acento de FarmaIA (aprobado en el PR #63). Es un acento de marca, no un quinto color semántico: no comunica estados.

| Token CSS | Modo Claro | Modo Oscuro y sistema oscuro | Uso |
|---|---|---|---|
| `--farmaia-accent` | `#7c3aed` | `#c4b5fd` | Icono de FarmaIA en accesos rápidos; icono y borde del paso 3 de «Cómo funciona» |
| `--farmaia-accent-tint` | `#f1ebfe` | `#333e63` | Fondo de esos iconos |

El contraste del acento sobre su fondo y sobre `--surface-elevated` es de al menos 4.5:1 en ambos modos; lo verifica `frontend/tests/f081/contrast.test.js`. La burbuja conserva sus colores actuales.
