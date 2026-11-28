# Evidencia 026 — F08.2 · Interfaz general

Rama `feat/f082-interfaz-general`. Solo frontend: sin SQL, migraciones, RLS, backend ni contratos.

## Implementación (2026-11-28) — commit `9b95678`
- T001–T003: estilos base de `main.page-stack` y `.card` (`:where()` para no pisar clases propias), formularios en columna, casillas alineadas (también en `.bootstrap`), versión móvil. `Revisar ubicaciones` (`.location-review`) queda excluida y sin cambios.
- T004–T009: `listForReview(estado)` con el parámetro existente; tarjetas, filtros (`aria-pressed`), leyenda, detalle visible con foco y todos los campos, botones «Tomar para revisar / Aprobar / Pedir corrección / Rechazar» con explicación, éxito como `status` verde. Colores de estado nuevos en `tokens.css` (claro/oscuro) con prueba de contraste AA.
- T010–T012: `PharmacySelector` oculto sin farmacias y sin parpadeo; recarga al volver a la pestaña; aviso corto en Inventario/Ubicación. Alta del segundo factor solo en `/mi-perfil` (tarjeta «Seguridad») para revisores de la plataforma (`isPlatformReviewer`); la verificación `MFA_PENDIENTE` en `/identity` no cambia.
- T013–T015: `Profile.jsx` en cinco tarjetas; sin tema; «Guardar datos» envía nombre, teléfono y avatar (avatar sin cambios de comportamiento); «Guardar avisos» aparte.
- T016–T018: `ThemeSwitcher` como ícono con lista de tres opciones (flechas, Inicio/Fin, Escape, clic fuera); fuera de «Mi cuenta».

## Pruebas ejecutadas (resultado real)
| Prueba | Resultado |
|---|---|
| Frontend completo `npx vitest run frontend/tests` | **59 archivos, 314 pruebas, 0 fallos** |
| Incluye condiciones de Andre | verificación MFA_PENDIENTE visible para cliente y dueño; trabajador con `GEO_LOCATION_REVIEW` delegado sin «Seguridad»; con tema OSCURO, guardar el nombre no envía `theme` y deja OSCURO |
| `npm run check` | correcto (344 archivos) |
| `npm run verify:contracts` | 41 operaciones (sin cambios) |
| Build del frontend | correcto |
| E2E en la copia 3001/5174 (Edge sin interfaz, `.cache/f082-copy/e2e-f082.mjs`) | **32/32**; 0 peticiones externas |
| axe (WCAG 2.1 A/AA) | sin violaciones graves en `/admin/farmacias/solicitudes` y `/mi-perfil` (claro y oscuro), `/identity` y `/farmacias/solicitar` (oscuro), `/farmacias/panel` (claro) |

Capturas en `evidencias/` (datos ficticios).

## No ejecutado
- E2E heredados `frontend/e2e/f011-identity.spec.js`, `f081-experience.spec.js` y `a11y.spec.js`: se actualizaron a los nuevos selectores pero **no se corrieron**; usan el puerto 5173 de la DEMO y fixtures que no se tocaron.
- Suites con PostgreSQL (RLS): no aplican (sin cambios de servidor ni SQL).

## Incidente
- La web de la DEMO (Vite en 5173) corre desde la carpeta principal del repositorio. Mientras edité allí (entre el commit `1751814` y el `9b95678`), la DEMO mostró por recarga en caliente la interfaz en desarrollo. Al detectarlo se hizo commit, la carpeta principal volvió a `main` (la DEMO vuelve a su código sin reiniciarse) y el trabajo siguió en un worktree aparte (`.cache/wt-f082`). La API, la base y el Redis de la DEMO no se tocaron.

## Hallazgo (límite aprobado de D-01 A)
- El administrador general del E2E F01.1 no tiene capacidades de revisión: ya no ve el alta del segundo factor en la web. El E2E ahora la hace por la API; la verificación al iniciar sesión sigue en pantalla.

## Copia temporal
- Base efímera `farmafind_f01_test_49e4a9df9d9b` (marca TEST, clúster F02.5) con roles `ff_f082c_*`; sin Redis; datos ficticios: revisor, cliente, dueño Alfa con farmacia aprobada, trabajador y cinco solicitudes en estados distintos. Pendiente borrar al terminar la revisión.
