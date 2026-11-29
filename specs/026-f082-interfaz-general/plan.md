# Plan 026 — F08.2 · Interfaz general

**Spec:** `spec.md` (borrador) · **Rama:** `feat/f082-interfaz-general` · **Fecha:** 2026-11-28 · **Sin SQL.**

## Revisión constitucional
- IV (React + Vite + JSX): solo JSX y CSS. VIII (RLS y autorización): sin cambios; la UI oculta secciones por comodidad y el servidor sigue decidiendo. XIII (pruebas): unitarias de componentes + E2E de recorridos afectados + axe. XVIII: no se programa hasta aprobar spec, plan y tasks. XX: datos ficticios en la copia.
- No hay backend, contratos, caché ni base de datos: no aplican integración RLS ni carga.

## Diseño por pantalla

### Estilos base (`frontend/src/style.css`)
- `main.page-stack`: mismas reglas de caja que `.bootstrap` (ancho `min(1050px, 100% - 48px)`, margen `3rem auto`, relleno, `--surface`, `--line`, `--shadow`, radio 18 px) y `display:grid; gap`. `.page-stack .page-stack` sin marco ni margen extra (Panel de farmacia está anidado).
- `.page-stack .card`: tarjeta interna con `--surface`/`--tint-3`, borde, radio 12 px y relleno.
- Formularios dentro de `page-stack`: `display:grid`, `label` en columna, `input/select/textarea/button` con las reglas de `.bootstrap`.
- Clase común `.check-row` para casillas (flex, casilla de 1.1 rem a la izquierda). Se aplica en Mi perfil y donde hoy hay casillas con `label` en grilla.
- Regla móvil (≤ 700 px) igual a la de `.bootstrap`. `.location-review` conserva su ancho propio (se comprueba que no se rompa).

### Revisar solicitudes (`pharmacies/PlatformApplications.jsx`, `application-client.js`)
- `listForReview(estado?)` añade `&estado=` solo si se elige un filtro (parámetro ya existente).
- Diseño: cabecera + leyenda plegable `<details>` («¿Qué significa cada estado?») + barra de filtros (`aria-pressed`) + rejilla de tarjetas-botón + panel de detalle (`aside`, a la derecha en ≥ 1024 px, arriba en celular), con `ref` para mover el foco al título al abrir.
- Tabla única `stateInfo` {etiqueta, explicación, tono} y `actionInfo` {texto del botón, qué hace, tono} → evita textos repetidos.
- Mensaje con `kind` (`ok` → `role="status"` verde; `error` → `role="alert"`).

### Identidad (`identity/IdentityApp.jsx`, `PharmacySelector.jsx`, `MfaEnroll.jsx`)
- `PharmacySelector`: con `status==='ready'` y lista vacía devuelve `null` (o el aviso corto si recibe `emptyNotice`); en `loading` no pinta nada para evitar parpadeo.
- `IdentityApp`: recarga membresías al recuperar el foco (junto con `recheckSession`); pasa `emptyNotice` en Inventario y Ubicación.
- Segundo factor: `IdentityApp` consulta `applications.canReview()` y `platformLocations.canReview()` (mismos clientes que `AppShell`) y solo pinta `<MfaEnroll mode="enroll">` si alguna es verdadera. `mode="verify"` sin cambios.
- Quita el `<details>` «Mi perfil y seguridad» y pone `<a href="/mi-perfil">Mi perfil</a>`.

### Mi perfil (`identity/Profile.jsx`, `ProfilePage.jsx`)
- `Profile` se divide en cinco `<section className="card">` con encabezado: Datos personales (nombre, teléfono, avatar sin cambios), Correo, Contraseña, Mis sesiones, Avisos (dos casillas + su propio «Guardar avisos»).
- Se elimina el campo Tema y `theme` del `update` (FR-024). El estado `form` deja de incluir `theme`.
- `ProfilePage` mantiene su lógica; queda dentro de `main.page-stack` con estilos.

### Tema (`app/ThemeSwitcher.jsx`, `AccountMenu.jsx`, `AppShell.jsx`)
- `ThemeSwitcher` pasa a botón-ícono (SVG en línea, sin librerías) con `aria-haspopup`, `aria-expanded` y `aria-label="Tema: <actual>. Cambiar tema"`; lista `role="menu"` con tres `menuitemradio` (`aria-checked`). Flechas, Enter/Espacio, Escape. Reutiliza `chooseTheme` y `syncThemeFromProfile` sin cambiarlos.
- `AccountMenu` deja de importar `ThemeSwitcher`. `AppShell` lo coloca en `site-header-inner`, a la derecha, fuera de la navegación.

## Pruebas
| Capa | Qué | Archivo |
|---|---|---|
| Unitaria | estilos no aplican (jsdom), se prueban roles, textos y comportamiento | — |
| Unitaria | Revisar solicitudes: tarjetas, filtros con `estado`, detalle con todos los campos y foco, botones nuevos, éxito como `status` | `frontend/tests/pharmacies/platform-applications.test.jsx` |
| Unitaria | Selector oculto sin farmacias / visible con una / aviso en Inventario | `frontend/tests/identity/pharmacy-selector.test.jsx` + nueva `frontend/tests/f082/identity-visibility.test.jsx` |
| Unitaria | Segundo factor solo para revisores | `frontend/tests/f082/identity-visibility.test.jsx` |
| Unitaria | Mi perfil en cinco tarjetas, sin Tema, guardar no envía `theme` | `frontend/tests/f011-profile.test.jsx` |
| Unitaria | Ícono de tema: tres opciones, teclado, guarda en perfil con sesión, no aparece en «Mi cuenta» | `frontend/tests/f081/theme.test.jsx` |
| E2E (copia 3001/5174) | ajustar `a11y`, `f011-identity`, `f081-experience` a los nuevos selectores; recorrido de revisor | `frontend/e2e/*.spec.js` |
| Accesibilidad | axe en `/mi-perfil`, `/identity`, `/admin/farmacias/solicitudes`, `/farmacias/solicitar` | E2E existente de a11y |
| Regresión | `npm run check`, frontend completo, contratos | — |

## Riesgos
- Selectores de E2E heredados que buscan «Tema» o «Mi perfil y seguridad» → se actualizan en la misma tarea.
- Estilos globales nuevos podrían afectar `page-stack` anidados → regla específica y revisión visual de Panel de farmacia y Revisar ubicaciones.
- D-01 A: una cuenta de plataforma sin capacidad de revisión no ve el alta del segundo factor (sin pantallas hoy; el servidor no cambia).

## Entorno
Copia temporal con `scripts/copy/start-copy.mjs` (3001/5174, base TEST efímera, datos ficticios: cliente, dueño con farmacia, revisor con solicitudes en varios estados). Nunca la DEMO.
