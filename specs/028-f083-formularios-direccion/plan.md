# Plan 028 — F08.3 · Formularios de dirección y confirmaciones

**Spec:** [spec.md](./spec.md) · **Rama:** `feat/f083-formularios-direccion` · **Carpeta aparte:** `.cache/wt-feat-f083-formularios-direccion` · **Estado:** BORRADOR, espera aprobación.

## Resumen técnico
Cambios solo en React y CSS del frontend. Se reutilizan los datos que las pantallas ya reciben de la API; no se agregan llamadas nuevas al servidor ni campos nuevos.

## Comprobación de la Constitution (v2.0.0)
| Regla | Cumple | Cómo |
|---|---|---|
| Stack React + Vite + JSX | Sí | Solo `.jsx`, `.js` y `.css` del frontend. |
| Multi-tenant y RLS | Sí | No se toca backend ni base; el perfil se lee con el permiso de hoy (`pharmacy.profile.read`). |
| El backend autoriza todo | Sí | Las listas solo ayudan a escribir; el servidor valida como hoy (1–100 caracteres). |
| SDD con aprobación previa | Sí | Nada de código hasta aprobar spec, plan y tasks. |
| US$0 | Sí | Sin servicios nuevos; listas escritas en el código. El mapa sigue usando el mismo proveedor y el mismo consentimiento. |
| Git | Sí | Commit por lote probado, push a la rama de trabajo, sin force push. PR a `main` solo con la confirmación de Andre. |
| Carpeta aparte y DEMO | Sí | Todo en `.cache/wt-…`; revisión en la copia 3001/5174 por 127.0.0.1; nunca contra 3000/5173. |

## Archivos que se tocan
| Archivo | Cambio |
|---|---|
| `frontend/src/pharmacies/MyPharmacy.jsx` | Recibe el perfil ya leído y se lo pasa a `LocationAdmin` como sugerencia. |
| `frontend/src/pharmacies/PrivatePharmacyProfile.jsx` | Nuevo aviso opcional `onLoaded(perfil)` (sin segunda petición). |
| `frontend/src/geolocation/LocationAdmin.jsx` | Precarga (FR-001–003), estado «en revisión» con «Ver lo enviado» (FR-004/005, D-02), foco inicial del mapa. |
| `frontend/src/geolocation/PointPicker.jsx` | Abrir en el foco con zoom de calle; corregir la causa de la vista de todo el Perú (FR-006). |
| `frontend/src/geolocation/PharmacyMap.jsx` | Solo si la causa de T002 está allí (se comparte la clase `.pharmacy-map`). Si no, no se toca. |
| `frontend/src/pharmacies/PharmacyApplication.jsx` | Tarjeta, columna, ayudas, listas dependientes, estados explicados (FR-008–014). |
| `frontend/src/pharmacies/peru-address-options.js` (nuevo) | 24 departamentos + Callao y 11 provincias de Ayacucho; importa `HUAMANGA_DISTRICTS` de `search/search-places.js`. |
| `frontend/src/identity/Profile.jsx` | Estado «guardado» por tarjeta, aviso con qué cambió, desaparición a los pocos segundos (FR-015–017). |
| `frontend/src/style.css` | Mapa más grande, aviso de éxito visible, ayudas y estados; claro, oscuro y celular con los tokens existentes. |
| `frontend/tests/f083/*.test.jsx` (nuevos) | Pruebas de las tres pantallas. Se ajustan pruebas existentes solo si cambian textos (`f071/mi-farmacia`, `geolocation/location-admin`, `f081/point-picker`, `pharmacies/application-flow`, `f011-profile`). |
| `specs/028-…/` y `docs/seguimiento/ESTADO.md` | Evidencia, aprobación, aceptación y estado. |

**No se tocan:** `backend/`, `contracts/`, migraciones, `search-places.js` (solo se importa), `peru-cities.js`.

## Investigación y decisiones técnicas
- **R-01 Lista de 16 distritos:** `HUAMANGA_DISTRICTS` en [search-places.js](../../frontend/src/search/search-places.js) (ubigeo 050101–050116, ya exportada). También la usa `distance-check.js`. Se importa; no se copia.
- **R-02 Comparación sin mayúsculas ni tildes:** se reutiliza `fold` del mismo archivo.
- **R-03 Datos del perfil:** `GET /farmacias/:id/perfil` ya devuelve `direccion`, `distrito`, `provincia`; hoy lo pide `PrivatePharmacyProfile`. Para no duplicar la petición, ese componente avisa a `MyPharmacy` al cargar. Si la cuenta no tiene `pharmacy.profile.read`, no hay precarga (FR-003).
- **R-04 Ciudad precargada (D-01):** con A se usa el distrito; si coincide con la lista interna (`findCityCenter`), se escribe con su ortografía («Jesús Nazareno») para que el mapa se centre. El servidor guarda la ciudad en minúsculas, como hoy.
- **R-05 Propuesta pendiente:** `GET …/ubicacion/estado` ya devuelve `pendiente {direccion, ciudad, latitud, longitud}`. «Ver lo enviado» usa esos datos; la fuente y la referencia solo se ven en la misma visita.
- **R-06 Mapa en todo el Perú:** el código fija zoom 13–14 al abrir, así que la causa no es evidente leyendo; se reproduce primero en la copia (T002) y se anota aquí antes de corregir. Hipótesis: el contenedor del mapa se crea sin tamaño final (falta `invalidateSize`) o el foco llega después de crear el mapa.
- **R-07 Validación del servidor:** `validateApplicationInput` exige las 7 claves, texto recortado, 1–100 en departamento/provincia/distrito. Todos los nombres de las listas miden menos de 40 caracteres (el más largo: «Andrés Avelino Cáceres Dorregaray», 33).
- **R-08 Aviso accesible:** una zona `role="status"` (`aria-live="polite"`) que siempre está en la página; el texto se muestra y se quita a los D-04 segundos. Los errores usan `role="alert"` y no se quitan solos.
- **R-09 «✓ Guardado»:** cada tarjeta guarda una «foto» de lo guardado; el botón se activa solo si el formulario difiere de esa foto (o, en Contraseña y Correo, si hay algo escrito).

## Pruebas
- Unitarias de pantalla con Vitest (`vitest run frontend/tests`), primero las nuevas en rojo y luego en verde; temporizadores falsos para la desaparición del aviso.
- `npm run build --workspace @farmafind/frontend` y `npm run check`.
- E2E heredados que tocan estas pantallas (`a11y`, `f011-identity`, `f081-experience`) contra la copia 3001/5174.
- Revisión visual en la copia: claro, oscuro y 360 px, con capturas en `evidence.md`.

## Riesgos
- Cambiar textos rompe pruebas existentes: se actualizan solo los textos afectados y se anota en `evidence.md`.
- La precarga podría pisar lo escrito si el perfil llega tarde: se precarga solo con campos vacíos y una sola vez.
- Ocultar el formulario podría impedir corregir una propuesta: D-02 lo resuelve.

## Puertas
1. Aprobación de spec, plan y tasks y de D-01 a D-05 (se registra en `approval.md`).
2. PR y merge a `main`: solo con confirmación de Andre.
3. Aceptación final (última tarea): solo Andre.
