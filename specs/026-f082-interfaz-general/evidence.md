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

## E2E heredados (2026-11-28) — resultado final
| Suite | Resultado |
|---|---|
| `frontend/e2e/f011-identity.spec.js` | **6/6** |
| `frontend/e2e/f081-experience.spec.js` | **8/8** |
| `frontend/e2e/a11y.spec.js` | **4/4**, sin violaciones graves |

- Entorno: API 3001 y web 5174, nunca 3000/5173; bases TEST efímeras creadas y borradas por cada arnés en el clúster F02.5 (lista de bases y roles idéntica antes y después); Redis de pruebas propio en 127.0.0.1:6391 (con claves escritas: la búsqueda pasó por caché), eliminado al terminar; el Redis de la DEMO (56379) no se usó. Windows con Edge sin interfaz, **no** el contenedor Linux original.
- Configuración nueva (commit `28a17d9`): `E2E_BASE_URL`, `E2E_API_PORT`, `E2E_WEB_ORIGIN`, `E2E_ADMIN_DATABASE_URL` y `E2E_REDIS_URL`; sin ellas todo sigue como antes. El validador del backend no se tocó: solo el arnés acepta el Redis alternativo.

### Primeras corridas (con fallos)
- `f011`: 5/6 (selector «Esta sesión» ambiguo, introducido al llevar la prueba a `/mi-perfil`). `f081` y `a11y` no arrancaban: el validador solo admite el Redis 56379.
- Un intento de la opción D no llegó a usar el Redis de pruebas por un error en el lanzador temporal; se repitió.

### Expectativas cambiadas (ninguna comprobación quitada)
| Antes | Ahora | La dejó vieja | Commit del arreglo |
|---|---|---|---|
| `getByText('Esta sesión')` | «Esta sesión —» dentro de la lista de sesiones | F08.2 (`9b95678`, botón «Cerrar esta sesión» en `/mi-perfil`) | `8a9b205` |
| Enlace «Ver farmacias en el mapa» en resultados | Botón «Ver en el mapa» | F03.1 (`9814ea0`) | `03e2b57` |
| Casilla «Recordar estos filtros» visible directamente | Se abre antes el panel «Filtros» | F03.1 (`9814ea0`, el panel dejó de venir abierto) | `03e2b57` |
| Primera sugerencia «Compara el precio de » | «¿Dónde está más barato » | F06.2 (`ae1e6ec`) | `03e2b57` |
| «Paracetamol» responde precios directamente | El asistente pregunta la presentación; se elige 500 mg y se comprueban precios y ausencia de existencias; contadores ajustados (respuesta 4 y botón «(4)») | F06.2 (`ae1e6ec`) | `03e2b57` |

### Prueba intermitente
- «teclado y móvil» falló una vez (el foco no llegó a «Saltar al contenido»). Se añadió la espera del buscador antes del primer Tab (`03e2b57`): **5 de 5** seguidas y verde en la suite completa. La causa (Tab antes de dibujar la página) es una inferencia.

## No ejecutado
- Suites con PostgreSQL (RLS): no aplican (sin cambios de servidor ni SQL).

## Aceptación
- Aceptado por Andre el 2026-11-28 tras revisión visual en la copia 3001/5174 con las cuentas cliente, dueño, trabajador y revisor.

## Incidente
- La web de la DEMO (Vite en 5173) corre desde la carpeta principal del repositorio. Mientras edité allí (entre el commit `1751814` y el `9b95678`), la DEMO mostró por recarga en caliente la interfaz en desarrollo. Al detectarlo se hizo commit, la carpeta principal volvió a `main` (la DEMO vuelve a su código sin reiniciarse) y el trabajo siguió en un worktree aparte (`.cache/wt-f082`). La API, la base y el Redis de la DEMO no se tocaron.

## Hallazgo (límite aprobado de D-01 A)
- El administrador general del E2E F01.1 no tiene capacidades de revisión: ya no ve el alta del segundo factor en la web. El E2E ahora la hace por la API; la verificación al iniciar sesión sigue en pantalla.

## Copia temporal
- Base efímera `farmafind_f01_test_49e4a9df9d9b` (marca TEST, clúster F02.5) con roles `ff_f082c_*`; sin Redis; datos ficticios: revisor, cliente, dueño Alfa con farmacia aprobada, trabajador y cinco solicitudes en estados distintos. Pendiente borrar al terminar la revisión.
