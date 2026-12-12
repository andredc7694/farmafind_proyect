# Implementation Plan: Rediseño integral del frontend (Spec 037)

**Branch**: `feat/037-rediseno-frontend` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `specs/037-rediseno-frontend/spec.md`, research & complete audit from `specs/037-rediseno-frontend/research.md`, and visual architecture from `specs/037-rediseno-frontend/design-system.md`.  
**Estado**: Etapa `037a` (solo documentación; **0 archivos de código modificados**). Pendiente aprobación de Andre antes de iniciar Fase 1.

---

## Summary

Rediseñar de forma integral las **26 pantallas funcionales** (+ `/bootstrap`, **59 archivos `.jsx`**) del frontend de FarmaFind bajo la estética **Minimalista Moderno Premium — Healthcare SaaS** con la paleta **Arctic Cyan** en modo claro (`#F5F8FC`/`#FFFFFF`) y modo oscuro (`#0C1420`/`#162334`) con paridad total. El rediseño centraliza tokens y componentes en `frontend/src/design/`, incorpora **Inter** autohospedada (`@fontsource-variable/inter`), íconos **Lucide** (`lucide-react`), gráficos dinámicos animados con **`chart.js` v4** (tree-shaken, alimentados 100 % por datos existentes de la API) y **11 + 1 ilustraciones SVG originales** por forma farmacéutica. Mantiene intactos el backend, la base de datos, los contratos OpenAPI, RLS, CSRF, 2FA, límites clínicos de FarmaIA y el presupuesto de **US$0**, entregando el trabajo en **6 fases secuenciales**, cada una con su PR, CI verde y revisión de Andre en navegador.

---

## Technical Context

**Language/Version**: JavaScript (ES Modules) + JSX sobre React `19.2.7` y Vite `7.3.8` (Node `24.17.0`, npm `11.13.0`).  
**Primary Dependencies (existentes)**: `react` `19.2.7`, `react-dom` `19.2.7`, `leaflet` `1.9.4`, `qrcode` `1.5.4`.  
**New Frontend Dependencies (US$0, sin CDN, pendientes de aprobación en Fase 1)**:
- `@fontsource-variable/inter` (OFL-1.1 — fuente Inter variable local en `.woff2`, 0 KB JS, sin CDN) — *ver D-02*.
- `lucide-react` (ISC — íconos SVG tree-shakable, compatible React 19).
- `chart.js` v4 (MIT — registro modular tree-shaken con wrapper propio `<ChartCanvas>` para React 19) — *ver D-01*.

**Storage**: Ningún cambio de almacenamiento ni BD. Se conservan las claves locales existentes (`ff-theme`, `ff-filters`, `farmafind.search.city`, `farmafind.chat.minimized`) y el campo `tema` en `PATCH /api/v1/me/profile`.  
**Testing**: Vitest `4.1.12` + `@testing-library/react` `16.3.3` + `jsdom` `31.0.0` (unitarias, componentes, contraste matemático AA, teclado) + Playwright `1.65.0` + `@axe-core/playwright` `4.14.0` (E2E, accesibilidad en claro/oscuro y móvil sobre copia aislada `3001/5174` con Redis propio).  
**Target Platform**: Navegadores modernos de escritorio (`≥ 1024px`), tableta (`768px–1023px`) y celular (`320px–767px`).  
**Project Type**: SPA web dentro del monorepo FarmaFind (`frontend/`), sin cambios en `backend/` ni `notifications/`.  
**Performance Goals**: Incremento de JS gzipped por gráficos + íconos ≤ 45 KB (tree-shaken + carga diferida si conviene); 0 peticiones a CDN externos; 0 errores de consola; animaciones a 60 fps desactivadas bajo `prefers-reduced-motion: reduce`.  
**Constraints**: 0 cambios en backend/API/BD/SQL/RLS/CSRF/2FA; costo US$0; 0 secretos; 100 % pruebas actuales en verde; trabajo exclusivo en worktree `.cache/wt-<rama>` (nunca en carpeta principal DEMO `5173/3000`).  
**Scale/Scope**: 26 pantallas funcionales (+ `/bootstrap`), 59 archivos `.jsx`, 36 módulos `.js`, 9 bloques de gráficos con datos reales, 12 ilustraciones SVG, 6 fases incrementales.

---

## Constitution Check (v3.2.0)

*GATE: Verificación pre-diseño y post-diseño contra `.specify/memory/constitution.md` v3.2.0.*

| Principio | Evaluación | Cumplimiento |
|---|---|---|
| **I. SDD con Spec Kit** | Etapa `037a` genera `spec.md`, `plan.md`, `research.md`, `design-system.md`, `tasks.md`, `quickstart.md` y checklist antes de cualquier código. | PASS |
| **II. Siete módulos permanentes** | No elimina ni fusiona módulos; mejora únicamente la presentación de sus pantallas actuales. | PASS |
| **III y XIX. FarmaIA y límites clínicos** | FarmaIA conserva exactamente su contrato v2.2, fichas revisadas, aviso fijo, emergencia SAMU 106 aislada y comparación de precios sin sustitución clínica; solo mejora su presentación ordenada en la burbuja flotante. | PASS |
| **IV. Frontend establecido** | Conserva React + Vite + JavaScript/JSX (sin migrar a TypeScript ni cambiar framework; CSS puro modular con tokens, sin adoptar Tailwind). | PASS |
| **V, VI, VII, VIII, IX, X. Backend, PostgreSQL, RLS, Redis, Outbox** | 0 cambios en backend, migraciones SQL, políticas RLS, caché Redis o notificaciones. La UI sigue siendo presentación: el servidor autoriza cada acción y el admin nunca ve precios ni existencias privadas. | PASS |
| **XI y XII. AWS y costo US$0** | 0 recursos AWS, 0 servicios de pago, 0 CDN externos. Despliegue queda fuera de alcance y requiere autorización aparte. | PASS |
| **XIII. Pruebas según riesgo** | Pruebas unitarias de tokens/contraste/componentes/teclado en cada fase + `npm run check` + `npm run build` + `axe-core` y E2E Playwright contra copia aislada `3001/5174` con Redis propio. | PASS |
| **XIV y XV. Rúbrica y continuidad** | Aporta directamente al Criterio 7 (Interfaz y experiencia de usuario: escritorio/móvil, accesibilidad, estados carga/error, farmacia activa y permisos visibles, disponibilidad/fecha referenciales). | PASS |
| **XVI, XVII, XVIII. Protección de `main`, una funcionalidad por vez, aprobación humana** | Trabajo en worktree y rama `feat/037-rediseno-frontend`; cada fase se integra solo mediante PR con merge commit, CI verde y aprobación/revisión de Andre; cero código antes de aprobar `037a`. | PASS |
| **XX. Privacidad y datos ficticios** | Sin secretos ni datos reales en repositorio o pruebas; se limpian etiquetas visibles «(Demo)»/«ficticio» de la UI sin alterar las reglas de datos de prueba en fixtures. | PASS |
| **Venta fraccionada (v3.2.0)** | Se preserva y destaca visualmente envase/fracción/unidad, precio unitario de referencia rotulado y stock desglosado `"23 cajas + 7 tabletas"`, sin inventar precios ni exponer stock privado. | PASS |

**Resultado del Gate**: **APROBADO (0 violaciones, 0 enmiendas constitucionales requeridas)**.

---

## Project Structure

### Documentation (this feature)

```text
specs/037-rediseno-frontend/
├── spec.md                    # Especificación funcional, historias P1/P2, FR-001..015, SC-001..006, D-01..05
├── research.md                # Inventario completo (26+1 pantallas, 97 archivos), librería gráficos, 9 gráficos + futuros
├── design-system.md           # Paleta Arctic Cyan verificada AA (claro/oscuro), tipografía, 4 chips, componentes y breakpoints
├── plan.md                    # Este plan técnico en 6 fases + Constitution Check + arquitectura CSS/componentes
├── tasks.md                   # Tareas numeradas T001–T048 organizadas en las 6 fases con PR y revisión de Andre
├── quickstart.md              # Guía de verificación reproducible (unitarias, contraste, teclado, E2E 3001/5174)
└── checklists/
    └── requirements.md        # Validación de calidad de spec.md
```

### Source Code (arquitectura objetivo en `frontend/src/`)

```text
frontend/
├── index.html                           # Meta theme-color claro/oscuro (#0369A1 / #0C1420) y título limpio
├── package.json                         # + @fontsource-variable/inter, lucide-react, chart.js (Fase 1)
└── src/
    ├── main.jsx                         # Importa @fontsource-variable/inter, design/index.css y rutas existentes
    ├── design/                          # ÚNICA fuente de verdad de diseño y componentes base (Fase 1)
    │   ├── index.css                    # Punto de entrada CSS: tokens -> base -> layout -> components -> screens
    │   ├── tokens.css                   # Variables Arctic Cyan (:root, [data-theme='dark'], prefers-color-scheme)
    │   ├── base.css                     # Reset accesible, Inter local, :focus-visible, reduced-motion
    │   ├── layout.css                   # Barra pública vidrio, SidebarLayout colapsable, drawer móvil, footer
    │   ├── components.css               # Primitivas, Tabs, Stepper, ResponsiveTable, StatusBadge, Skeleton, Toast, Dialog
    │   ├── screens.css                  # Estilos específicos por área (Home, Search/Leaflet, FarmaIA, Paneles)
    │   ├── contrast.js                  # Verificador matemático WCAG AA ampliado a Arctic Cyan claro/oscuro
    │   ├── Primitives.jsx               # Button, Card, KpiCard, Field, SelectField, StatusNotice, ConfirmDialog
    │   ├── StatusBadge.jsx              # Chips con máximo 4 colores semánticos + neutro y mapeo centralizado
    │   ├── Tabs.jsx                     # Pestañas WAI-ARIA con flechas/Home/End
    │   ├── Stepper.jsx                  # Indicador de pasos reutilizable
    │   ├── ResponsiveTable.jsx          # Tabla en escritorio -> tarjetas etiquetadas en celular
    │   ├── EmptyState.jsx               # Pantallas vacías con ilustración SVG contextual
    │   ├── Skeleton.jsx                 # Esqueletos de carga con soporte prefers-reduced-motion
    │   ├── Toast.jsx                    # Notificaciones accesibles con auto-cierre solo en éxito
    │   ├── SidebarLayout.jsx            # Menú lateral colapsable escritorio + cajón móvil accesible
    │   ├── charts/
    │   │   ├── ChartCanvas.jsx          # Wrapper React 19 sobre chart.js v4 (tree-shaken, tema reactivo, tabla sr-only)
    │   │   └── chart-mappers.js         # Transformaciones puras desde respuestas reales de API a datasets
    │   └── illustrations/
    │       ├── DosageFormIllustration.jsx   # Mapeo de 16 formas BD -> 11 SVG originales + 1 genérico
    │       └── BrandIllustrations.jsx       # Ilustración hero portada + ilustraciones vacías SVG con volumen
    ├── app/                             # AppShell (layout por rol), AccountMenu, ThemeSwitcher, Home, navigation.js, routes.js
    ├── assistant/                       # ChatBubble (respuesta ordenada con parser puro), chat-suggestions.js, legados estilizados
    ├── search/                          # PublicSearch (+ gráfico G-01), OfferCard (+ SVG forma + fraccionado), ResultsMap, SuggestBox, WhereDialog
    ├── geolocation/                     # NearbyPharmacies, PharmacyMap, PharmacyDirections, PointPicker, OpeningHours, LocationAdmin, LocationReview
    ├── identity/                        # IdentityApp, AuthView, PasswordReset, ForcedPasswordChange, MfaEnroll, ProfilePage, Profile, MyInvitations, PharmacySelector, StaffAdmin, MembershipAdmin
    ├── reservations/                    # ReservationsView, CreateReservation, OwnReservations, PharmacyReservations
    ├── pharmacies/                      # PharmacyDashboard, PharmacyPanel (+ Sidebar), PharmacySummary (+ G-02/G-03), MyPharmacy, PrivatePharmacyProfile, PharmacyApplication, PlatformApplications (+ G-08a), PlatformPharmacies (+ G-08b)
    └── inventory/                       # InventoryView, InventoryTable (+ G-04), ManualReview, SaleSettings, ImportPreview (+ Stepper), DirectPreviewResults (+ G-05), PreviewResults, ExclusionConfirm, ProposePending, MyProposals (+ G-06b), ImportHistory (+ G-06a), Movements, CatalogReview (+ G-09a), AdminImportsPanel (+ G-09b)
```

**Structure Decision**: Se preserva exactamente la organización por módulos de dominio existente (`app`, `assistant`, `search`, `geolocation`, `identity`, `reservations`, `pharmacies`, `inventory`, `shared`) para evitar cambios masivos de rutas de importación que rompan pruebas, y se consolida todo el sistema visual en `frontend/src/design/` reemplazando el `style.css` monolítico sin dejar estilos duplicados.

---

## Estrategia de ejecución en 6 fases (con puertas de PR, CI y revisión de Andre)

Cada fase se trabaja en rama propia a partir de `main` actualizado (en worktree `.cache/wt-<rama>`), pasa su suite de pruebas + `npm run check` + `npm run build`, se revisa visualmente por Andre en el navegador (claro, oscuro y móvil) y se integra por PR con **merge commit** y CI verde antes de abrir la fase siguiente:

1. **Fase 1 — Sistema de diseño y estructura global** (`feat/037-f1-design-system`):
   - Dependencias (`@fontsource-variable/inter`, `lucide-react`, `chart.js`), tokens Arctic Cyan claro/oscuro, `contrast.js`, hojas modulares `design/*.css`, componentes avanzados (`Primitives`, `StatusBadge`, `Tabs`, `Stepper`, `ResponsiveTable`, `EmptyState`, `Skeleton`, `Toast`, `SidebarLayout`), `ChartCanvas` + `chart-mappers`, 11+1 ilustraciones SVG, `AppShell` con barra pública de vidrio (4 enlaces) y separación de rutas `/farmacias/panel` y `/admin/*`, `AccountMenu`, `ThemeSwitcher`, base de `ChatBubble` y pruebas unitarias de contraste, componentes, navegación y teclado.
2. **Fase 2 — Parte pública** (`feat/037-f2-publico`):
   - `Home.jsx`, `PublicSearch.jsx` + `OfferCard.jsx` + `ResultsMap.jsx` + `SuggestBox.jsx` + `WhereDialog.jsx` + gráfico `G-01`, `NearbyPharmacies.jsx` + `PharmacyMap.jsx` + `PharmacyDirections.jsx` + `PublicOpeningHours`, `PharmacyApplication.jsx` (sin textos ficticios/demo), `ChatBubble.jsx` con parser puro para sello «Ficha revisada», opciones de uso habitual, alerta «Acude al médico» y tarjetas de los más baratos cerca.
3. **Fase 3 — Cuenta y reservas del cliente** (`feat/037-f3-cuenta`):
   - `IdentityApp.jsx`, `AuthView.jsx`, `PasswordReset.jsx` (stepper 2 pasos), `ForcedPasswordChange.jsx`, `MfaEnroll.jsx` (QR seguro en modo oscuro), `ProfilePage.jsx` + `Profile.jsx` (toasts + terminología «contraseña»), `MyInvitations.jsx`, `PharmacySelector.jsx`, `ReservationsView.jsx` + `CreateReservation.jsx` (venta fraccionada visible) + `OwnReservations.jsx` (confirmación roja al cancelar).
4. **Fase 4 — Panel de farmacia** (`feat/037-f4-panel-farmacia`):
   - `PharmacyDashboard.jsx` + `PharmacyPanel.jsx` con `SidebarLayout` colapsable por capacidades y vista suspendida, `PharmacySummary.jsx` (`G-02` y `G-03`), `MyPharmacy.jsx` + `PrivatePharmacyProfile.jsx` + `LocationAdmin.jsx` + `PointPicker.jsx` + `OpeningHoursEditor`, `InventoryView.jsx` + `InventoryTable.jsx` (`G-04` + tabla→tarjetas + SVG forma + desglose fraccionado) + `ManualReview.jsx` + `SaleSettings.jsx`, `ImportPreview.jsx` (`Stepper`) + `DirectPreviewResults.jsx` (`G-05`) + `PreviewResults.jsx` + `ExclusionConfirm.jsx` + `ProposePending.jsx` + `MyProposals.jsx` (`G-06b`), `PharmacyReservations.jsx` (`G-07`), `ImportHistory.jsx` (`G-06a`) + `Movements.jsx`, `StaffAdmin.jsx` + `MembershipAdmin.jsx` (confirmación roja) y `PickupSettings`.
5. **Fase 5 — Panel de administración** (`feat/037-f5-panel-admin`):
   - Shell lateral administrativo unificado para `/admin/*` (sin barra pública), `PlatformApplications.jsx` (`G-08a` + confirmación roja Rechazar + limpieza textos TEST), `PlatformPharmacies.jsx` (`G-08b` + confirmación roja Suspender), `LocationReview.jsx` (confirmación roja Rechazar), `CatalogReview.jsx` (`G-09a` + muestra aleatoria + confirmación roja Rechazar) y `AdminImportsPanel.jsx` (`G-09b` sin precios/stock + confirmación roja Desactivar producto).
6. **Fase 6 — Pulido final, ambos modos, celular y rendimiento** (`feat/037-f6-pulido-final`):
   - Eliminación definitiva de cualquier regla muerta heredada de `style.css`; auditoría pantalla por pantalla en claro y oscuro + 375 px + tableta; verificación `prefers-reduced-motion`; ampliación de `frontend/e2e/a11y.spec.js` (contraste `axe-core` en público, cuenta, farmacia y admin en ambos temas + teclado + 0 peticiones CDN); medición real de bundle Vite; E2E completo contra copia aislada `3001/5174` con Redis propio; registro de `evidence.md` y `acceptance.md`.

---

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| `chart.js` en entorno `jsdom` (pruebas Vitest sin soporte Canvas 2D) | `<ChartCanvas>` detecta ausencia de contexto 2D (`!canvas.getContext('2d')`) y omite instanciar Chart sin lanzar error, conservando siempre el resumen y la `<table className="visually-hidden">` verificables en pruebas unitarias. |
| Ruptura de pruebas existentes por cambio de textos («clave»→«contraseña», «ficticio», título técnico) o menú público | Cada fase ejecuta la suite completa de `frontend/tests/` y actualiza únicamente las aserciones de texto/navegación aprobadas explícitamente en esta spec, sin relajar ninguna prueba de permisos, RLS o negocio. |
| Regresión de contraste en modo oscuro al introducir degradados o vidrio | `contrast.test.js` valida todos los pares de `tokens.css` en Vitest (claro y oscuro) y `a11y.spec.js` ejecuta `axe-core` en navegador real para ambos modos en las 4 áreas. |
| Desfase entre barra pública y menús laterales en pantallas angostas | `SidebarLayout` implementa gestión explícita de foco (`aria-expanded`, `Escape` cierra, foco retorna al botón) verificada con pruebas de teclado en Fase 1 y Fase 6. |
| Exposición accidental de precios/stock en gráficos administrativos | Los mappers de `G-08` y `G-09` consumen únicamente campos ya expuestos por `/api/v1/platform/*` y `/api/v1/plataforma/catalogo/*` (estados y conteos de catálogo), y se mantienen las pruebas de aislamiento existentes. |

---

## Complexity Tracking

Sin violaciones constitucionales. Las 3 dependencias nuevas de frontend (`@fontsource-variable/inter`, `lucide-react`, `chart.js`) son gratuitas (US$0), de licencia permisiva, tree-shakable y responden directamente a requisitos expresos aprobados por Andre (Inter local sin CDN, íconos Lucide y una sola librería de gráficos gratuita y liviana).
