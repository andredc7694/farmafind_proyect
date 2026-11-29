# Evidencia 028 — F08.3 · Formularios de dirección y confirmaciones

**Rama:** `feat/f083-formularios-direccion` · **Carpeta aparte:** `.cache/wt-feat-f083-formularios-direccion` · **Copia temporal:** API `127.0.0.1:3001` / web `http://127.0.0.1:5174` (base efímera `farmafind_f01_test_d5f9239e200f`, roles `ff_f083c_*`, nunca la DEMO 3000/5173).

## Fase 0 — Comprobación D-01, reproducción T002 y línea base T003
- **D-01 (B obligatoria):** comprobado en `backend/migrations/f07/004_public_proximity.sql` (`WHERE f.estado='ACTIVA' AND ((p_city IS NOT NULL AND p.ciudad=p_city) ...)`), `backend/src/modules/farmacias/domain/pharmacy-location.ts` (`city.toLocaleLowerCase('es')`) y `frontend/src/geolocation/NearbyPharmacies.jsx`. `p.ciudad = p_city` es igualdad exacta: guardar un distrito en `ciudad` sacaría a la farmacia de «farmacias por ciudad». Además `Huamanga` está en `PERU_PLACES` (`[-13.1588, -74.2239]`), por lo que la búsqueda limitada F07.2 (~30 km) y el aviso de distancia funcionan con `Huamanga`.
- **T002 (reproducción del mapa en 3001/5174, Edge sin interfaz, cuenta `dueno.f083@example.invalid`):**
  - Al abrir el mapa sin ciudad precargada: `1080×400 px`, `zoom 13`, centrado en Lima (`tile.openstreetmap.org/13/2342/4371.png`).
  - Al escribir `Huamanga`: `1080×400 px`, `zoom 14` (`tile.openstreetmap.org/14/4813/8795.png`), vista alejada de toda la ciudad y cerros (no zoom de calle).
  - Al escribir `JESUS NAZARENO`: `LocationAdmin.changeCity` usa `findPeruPlace` (que no incluye los 16 distritos de Huamanga), así que no recentró el mapa.
  - `PharmacyMap.jsx` no participa del problema; no se modifica.
- **T003 (línea base `npx vitest run frontend/tests`):** **59 archivos, 315/315 pruebas en verde** (178.83 s).

## Fase 1 — Mi farmacia (T004–T010)
- Precarga (D-01 B: provincia), aviso «Tu propuesta está en revisión» con «Ver lo enviado» y «Corregir la propuesta» (D-02 A), y mapa más grande centrado con zoom de calle (16) + `invalidateSize()`.
- Pruebas ejecutadas: `npx vitest run frontend/tests/f083/mi-farmacia.test.jsx frontend/tests/f071/mi-farmacia.test.jsx frontend/tests/f071/sugerencias.test.jsx frontend/tests/f072/revision-ubicaciones.test.jsx frontend/tests/geolocation/location-admin.test.jsx frontend/tests/f081/point-picker.test.jsx frontend/tests/pharmacies/private-profile.test.jsx` → **7 archivos, 51/51 en verde** (30.86 s).
- Ajustes a pruebas heredadas: `f071/sugerencias.test.jsx` (nuevo zoom 16 y centro de `findCityCenter`) y `f072/revision-ubicaciones.test.jsx` (tras enviar se oculta el formulario y «Corregir la propuesta» reabre manteniendo la protección contra duplicados).

## Fase 2 — Registrar mi farmacia (T011–T014)
- Listas en `peru-address-options.js` (25 departamentos, 11 provincias de Ayacucho, 16 distritos importados de `HUAMANGA_DISTRICTS` sin duplicar); formulario en tarjeta, columna, textos de ayuda, D-05 A y estados explicados en «Mis solicitudes».
- Pruebas ejecutadas: `npx vitest run frontend/tests/f083/registrar-farmacia.test.jsx frontend/tests/pharmacies/application-flow.test.jsx frontend/tests/pharmacies/application-return.test.jsx` → **3 archivos, 10/10 en verde** (12.86 s).

## Fase 3 — Mi perfil (T015–T016)
- Botón «✓ Guardado» («✓ Enviado» en Correo, D-03 A) desactivado hasta la siguiente edición; aviso específico por cambio en `role=status` con desaparición a los 6 s (D-04 A); errores en `role=alert` sin desaparición automática.
- Pruebas ejecutadas: `npx vitest run frontend/tests/f083/perfil-guardado.test.jsx frontend/tests/f011-profile.test.jsx` → **2 archivos, 13/13 en verde** (8.38 s).

## Fase 4 — Regresión y revisión visual (T017–T018)
- `npm run check` → **349 archivos JS, TypeScript estricto y límites modulares correctos**.
- `VITE_APP_MODE=bootstrap npm run build --workspace @farmafind/frontend` → **build correcto en 5.87 s** (113 módulos).
- `npm run verify:contracts` → **41 operaciones documentadas con ruta Express**.
- `npx vitest run frontend/tests` → **62 archivos, 329/329 pruebas en verde** (347.09 s; incluye 14 pruebas nuevas de F08.3).
- Revisión visual y funcional en la copia `http://127.0.0.1:5174` (API `127.0.0.1:3001`, Edge sin interfaz, claro/oscuro/360 px):
  - Mi farmacia: precarga `Av. Los Incas 719` y `Huamanga`; mapa `1080×544 px` con `zoom 16` centrado en Huamanga; 0 desbordes en 360 px.
  - Registrar mi farmacia: listas dependientes (25/11/16), borrador en mayúsculas y borrador fuera de lista, explicación en lenguaje sencillo en «Mis solicitudes»; 0 desbordes en 360 px.
  - Mi perfil: botón `✓ Guardado` desactivado y aviso `✓ Tu nombre se actualizó.`; 0 desbordes en 360 px.

## E2E heredados (2026-11-28, contra 5174/3001 con Redis propio 127.0.0.1:6391)
- `frontend/e2e/f011-identity.spec.js` → **6/6 en verde** (54.4 s; base efímera `farmafind_f01_test_394e75895b08` creada y borrada por el arnés).
- `frontend/e2e/f081-experience.spec.js` → **8/8 en verde** (base efímera `farmafind_f01_test_985ca62fd4de` creada y borrada por el arnés; Redis propio `127.0.0.1:6391` con `DBSIZE = 6`).
- `frontend/e2e/a11y.spec.js` → **4/4 en verde** (0 violaciones axe en las 30 pantallas en tema claro y oscuro, incluida `panel · Mi farmacia`).
- Expectativas viejas actualizadas sin quitar comprobaciones (dejadas atrás por el commit `4469ab8` que reemplazó «Datos guardados.» y «Clave cambiada. Las demás sesiones se cerraron.» por avisos específicos):
  - `frontend/e2e/f011-identity.spec.js` (líneas 187 y 194): `/Tu nombre se actualizó\./` y `/Tu contraseña se cambió y se cerraron las demás sesiones\./`.
  - `frontend/e2e/f081-experience.spec.js` (línea 169): `/Tu nombre se actualizó\./`.

## Limpieza (T019)
- Copia 3001/5174 apagada (procesos detenidos).
- Contenedor Redis de pruebas `farmafind-f083-redis` (puerto 6391) detenido y eliminado.
- Borradas solo la base `farmafind_f01_test_d5f9239e200f` y los roles `ff_f083c_auth_d5f9239e200f` y `ff_f083c_runtime_d5f9239e200f`; intactas `farmafind_f01_test_d0570879cf41` (DEMO) y `farmafind_f01_test_0e5a2f669e60` (técnica).
