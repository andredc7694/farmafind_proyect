# Estado del proyecto FarmaFind

## Mejoras de uso · paso 2 (servidor), en revisión · 2026-12-20

- Rama `feat/mejoras-uso-backend` (árbol fuera del repositorio). Sin merge ni despliegue.
- Invitación de personal: también a correos sin cuenta (migración `f01/019`, aditiva); envía correo (farmacia y pasos, sin tokens) después de confirmar, como los demás correos de cuenta; la pantalla dice qué pasó. Una invitación por correo solo se ve y acepta con ese correo verificado.
- FarmaIA: saludo, gracias, quién es y cómo usar FarmaFind con respuestas cortas, sin gastar cuota de Gemini; otros temas, respuesta corta. Se quitó el texto «Modo DEMO». Reglas de seguridad sin cambios.
- Historial del chat: se borra también si la sesión caduca o cambia el usuario.
- Verificación: `check`, `build`, contratos y `test:coverage` (184 archivos, 1101 correctas y 1 omitida). RLS en contenedores desechables sin puertos publicados: F01 154/154, F02 29, F03 11, F07 9, F04 40, F05 4, F025 y asistente 5/5. E2E: f011 6/6 y f081 8/8. Sin revisión visual humana.
- Sin cambios de variables de entorno: Gemini ya estaba activo.
- Riesgo previo no cambiado, para decidir: una cuenta que ya existe con el correo invitado puede aceptar la invitación aunque no lo haya verificado.

## Mejoras de uso · paso 1 desplegado en producción · 2026-12-20

- PR #84 fusionado (`525245c`). Andre autorizó el despliegue y **confirmó en el navegador** que producción funciona. La carpeta principal (DEMO) se actualizó con `git pull --ff-only`.
- CI de main: el trabajo de PostgreSQL falló en la primera ejecución al migrar (`Connection terminated unexpectedly`, antes de cualquier prueba) y pasó al repetirlo. Posible carrera con el arranque del contenedor en `ci.yml`; pendiente de corregir.
- Respaldo previo `farmafind-pre-mejoras1-20261220.dump` verificado con `pg_restore --list` (1322 líneas) y copia local con SHA-256 coincidente: `c7052a58000e2bed5176f3cf1232f76f55c74ce7fe730dd444f1a6c5e90f3079`.
- Solo se reconstruyó y recreó nginx; los otros cinco servicios no se reiniciaron. Sin migraciones ni cambios de entorno. Vuelta atrás: `git checkout b25529b` y recrear nginx.
- Humo: `/` y `/search` 200 con gzip y `no-cache`; `/assets/*` `immutable`; `/health` `ok`; configuración de nginx válida.

## Mejoras de uso · paso 1 (pantallas), en revisión · 2026-12-20

- Rama `feat/mejoras-uso-frontend` (árbol fuera del repositorio), desde `a70e7a1`. Solo frontend, pruebas y documentos. Encargo de Andre tras usar la web.
- Hecho: casilla del código de cambio de correo en Mi perfil (también con el correo actual verificado) y «Reenviar código», que vuelve al formulario y pide la contraseña otra vez; «Reservar» en cada fila de la comparación; entrada directa tras iniciar sesión; historial de FarmaIA en `sessionStorage`; ficha corta con «Ver ficha completa»; aviso de datos personales.
- Borrado (sin otros usos, comprobado con `rg`): `PharmacySelector.jsx` y su prueba, la tarjeta «Sesión activa» de `AuthView` y los modos `inventoryMode`/`locationMode` de `IdentityApp` (esas rutas ya redirigen al panel).
- Verificación: `check` (424 archivos JS), `build` y `test:coverage` (183 archivos, 1097 correctas y 1 omitida). E2E en entorno desechable: f011 6/6, f041 4/4, a11y 4/4, f081 8/8 en la repetición (la primera corrida falló en el caso 7 con la pantalla en blanco, fallo intermitente ya anotado). Sin revisión visual humana.
- **Aprobado por Andre el 2026-12-20** (PR #84, commit `2199b41`): autorizó el merge commit y, con el CI de main en verde, el despliegue de frontend.
- Añadido por Andre al paso 2: borrar el historial del chat también cuando la sesión caduca o cambia el usuario, no solo al cerrar sesión.
- Decidido por Andre para el paso 2: invitación a correo sin cuenta guardada por correo (migración y pruebas de aislamiento); envío como los demás correos de cuenta; quitar el texto fijo «Modo DEMO» cuando Gemini está activo; categoría «saludo»; aviso claro en la pantalla de invitar.
- Paso 0 (solo lectura en producción): Gemini ya está activo; `mode: bootstrap` de `/health` es una etiqueta fija en `backend/src/bootstrap/health.ts`, no un modo de funcionamiento.

## Despliegue de nginx con gzip y caché · 2026-12-15

- Andre autorizó el despliegue y confirmó la revisión en el navegador. Commit desplegado: `b25529be440fc6d6b00ee7253f4f59c3bde404af` (PR #82); nginx inició a las 02:23:02 (America/Lima). Solo nginx se reconstruyó y recreó con `--force-recreate --no-deps`; los seis servicios quedaron saludables y los otros cinco conservaron sus tiempos de ejecución de 5 o 6 días.
- Respaldo previo `pg_dump -Fc` verificado con `pg_restore --list` (código 0) y copia privada con SHA-256 coincidente: `6ef7c2f1df047fee27dd7194dc5d779811afd589ef7ba24e5c7a198cc07a881f`. Configuración anterior respaldada en el servidor; sin migraciones ni cambios de entorno. Las últimas 20 líneas de nginx mostraron configuración válida y arranque sin errores.
- Salidas reales de `curl.exe` desde PowerShell, con `Accept-Encoding: gzip` (15/12/2026):

```http
GET /: cabeceras consultadas con HEAD
HTTP/1.1 200 OK
Server: nginx/1.27.5
Date: Tue, 15 Dec 2026 07:23:19 GMT
Content-Type: text/html
Last-Modified: Tue, 15 Dec 2026 06:36:32 GMT
Connection: keep-alive
Vary: Accept-Encoding
ETag: W/"6b20dff0-30f"
Strict-Transport-Security: max-age=31536000
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Cache-Control: no-cache
Content-Encoding: gzip

HEAD /search
HTTP/1.1 200 OK
Server: nginx/1.27.5
Date: Tue, 15 Dec 2026 07:23:28 GMT
Content-Type: text/html
Last-Modified: Tue, 15 Dec 2026 06:36:32 GMT
Connection: keep-alive
Vary: Accept-Encoding
ETag: W/"6b20dff0-30f"
Strict-Transport-Security: max-age=31536000
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Cache-Control: no-cache
Content-Encoding: gzip

HEAD /assets/index-CanUxEU9.js
HTTP/1.1 200 OK
Server: nginx/1.27.5
Date: Tue, 15 Dec 2026 07:23:41 GMT
Content-Type: application/javascript
Last-Modified: Tue, 15 Dec 2026 06:36:32 GMT
Connection: keep-alive
Vary: Accept-Encoding
ETag: W/"6b20dff0-99ec0"
Strict-Transport-Security: max-age=31536000
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Cache-Control: public, max-age=31536000, immutable
Content-Encoding: gzip

GET https://api.farmafind.click/health
HTTP/1.1 200 OK
Server: nginx/1.27.5
Date: Tue, 15 Dec 2026 07:23:48 GMT
Content-Type: application/json; charset=utf-8
Content-Length: 60
Connection: keep-alive
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), camera=(), microphone=()
Vary: Origin
Cache-Control: no-store
ETag: W/"3c-E14FmxkdNMQuGdN05Ao4OL7xsMo"

{"service":"farmafind-api","status":"ok","mode":"bootstrap"}
```


## Rendimiento · nginx con gzip y caché · 2026-12-15

- Rama `perf/nginx-gzip-cache` (partiendo de `main` 32bc12d). Solo `deploy/nginx/production.conf`; sin cambios de código de la aplicación. Posteriormente desplegado en producción y confirmado por Andre; ver registro superior.
- Antes: la configuración no tenía gzip ni reglas de caché. Ahora: gzip (HTML, CSS, JS, SVG, JSON estático) solo en `farmafind.click`; `/assets/*` con `public, max-age=31536000, immutable`; `index.html` (incluida la ruta de reserva de la SPA, p. ej. `/search`) con `no-cache`. Encabezados de seguridad y HTTPS sin cambios.
- Decisión sobre la API: **sin compresión** (`gzip off` en `api.farmafind.click`). `GET /auth/csrf` devuelve el token CSRF en el cuerpo JSON, por lo que comprimirla expone a BREACH.
- Pruebas ejecutadas (Docker Compose propio `ff-nginxtest`, puertos 18443/18444, certificado autofirmado temporal, API simulada; todo borrado al terminar): `nginx -t` correcto; con `Accept-Encoding: gzip` aparece `Content-Encoding: gzip` en `/`, `/search`, JS y CSS; assets con caché larga; `/` y `/search` con `no-cache`; los tres encabezados de seguridad idénticos a la configuración anterior; la API no devuelve `Content-Encoding`.
- Comandos de despliegue (manual, tras el merge; en `/opt/farmafind` de Lightsail, usuario `ubuntu`):
  1. Respaldo y commit actual: `cp deploy/nginx/production.conf ~/production.conf.bak-$(date +%Y%m%d-%H%M)` y `git rev-parse HEAD` (anotar el hash).
  2. `git pull --ff-only origin main`
  3. `sudo docker compose --env-file .env.production -f compose.production.yaml build nginx` y luego `sudo docker compose --env-file .env.production -f compose.production.yaml up -d --force-recreate --no-deps nginx`. El `--force-recreate` es obligatorio: `run-nginx.sh` copia la configuración solo al arrancar, y si la imagen no cambia, sin esa opción nginx no se reinicia y la configuración nueva no se aplica.
  4. Verificar con `curl -I -H "Accept-Encoding: gzip"` sobre `https://farmafind.click/`, `/search` y un archivo de `/assets/` (gzip; `no-cache` en las dos primeras; `immutable` en el asset) y sobre `https://api.farmafind.click/health` (sin `content-encoding`).
  5. Vuelta atrás: `git checkout <commit anterior anotado>` y `sudo docker compose --env-file .env.production -f compose.production.yaml up -d --force-recreate --no-deps nginx`. No usar `git reset --hard`. Para volver a seguir `main` después: `git checkout main`.
- Los archivos fuera de `/assets` (p. ej. el CSV de plantilla) quedan sin `Cache-Control`, como antes. `bootstrap-http.conf` y `local-http.conf` no se modificaron.

## Spec 037 · Despliegue de la corrección del mapa · 2026-12-15

- Andre autorizó el despliegue y confirmó el resultado en el navegador. Frontend desplegado: `39436af396b17192a75e2c0695f2ac32614fe456` (PR #80); nginx inició a las 01:36:43 del 15/12/2026 (America/Lima). La aceptación final `T048` sigue pendiente.
- Respaldo previo `pg_dump -Fc` verificado con `pg_restore --list` (1.322 líneas) y copia local con SHA-256 coincidente: `7d4041fecb738cf1408ef16435ddbab053a161ebbb38bd7edbfdc0d07a01fdeb`.
- Solo se reconstruyó y recreó nginx. Los seis servicios quedaron saludables; API 1, API 2, notifications, PostgreSQL y Redis conservaron tiempos de ejecución de 5 o 6 días. Sin migraciones ni cambios de entorno.
- Pruebas de humo: frontend HTTPS 200, archivo JavaScript de la nueva compilación 200, API `/health` con estado `ok` y registros recientes de nginx sin errores graves. La compilación mantuvo el aviso del bundle JavaScript superior a 500 kB.
- DEMO actualizada por fast-forward y copia manual de revisión detenida sin borrar contenedores ni datos, tras la confirmación de Andre.


## Spec 037 · Corrección del mapa de búsqueda (PR #80) · 2026-12-15

- Andre aprobó visualmente el commit `b0e6150` en la copia de revisión y autorizó la integración con merge commit. Rama `fix/037-mapa-busqueda`. Solo frontend.
- Qué se corrigió: `invalidateSize()` con `ResizeObserver` (se desconecta al desmontar) en el mapa de la barra lateral, la vista «Mapa», las páginas de farmacia y el selector de punto; las etiquetas de precio que chocan se apilan hacia arriba (sin librerías nuevas).
- Pruebas ejecutadas: suite completa con cobertura (frontend: 183 archivos, 1096 aprobadas y 1 omitida), `npm run check` y `npm run build` correctos; prueba nueva `frontend/tests/f031/mapa-tamano-etiquetas.test.jsx`.
- Desplegado posteriormente en producción y confirmado por Andre; ver registro superior.

## Spec 037 · Despliegue de búsqueda a producción · 2026-12-15

- Andre autorizó el despliegue y confirmó la revisión en el navegador, con el defecto del mapa indicado abajo. Frontend desplegado: `f4ab0c2e447e3e059e3b5276768039e6c4bf13be` (PR #78); nginx inició a las 00:35:47 del 15/12/2026 (America/Lima).
- Respaldo previo `pg_dump -Fc` verificado con `pg_restore --list` (1.322 líneas) y copia local con SHA-256 coincidente: `515545f2dd1b82f6fe7bf255a92114ecdd70fac2be1fe2f95ab49cfad13c8df4`.
- Solo se reconstruyó y recreó nginx. Los seis servicios quedaron saludables; API 1, API 2, notifications, PostgreSQL y Redis conservaron tiempos de ejecución de 5 o 6 días. Sin migraciones ni cambios de entorno.
- Pruebas de humo: frontend HTTPS 200, archivo JavaScript de la nueva compilación 200, API `/health` con estado `ok` y registros recientes de nginx sin errores graves.
- Pendiente: la compilación advierte que el bundle JavaScript principal supera 500 kB.
- La observación del mapa de este despliegue se corrigió en el PR #80 y Andre confirmó el despliegue posterior.


## Spec 037 · Búsqueda v2 · aprobada · 2026-12-14

- Rama `feat/037-busqueda-v2` (árbol fuera del repositorio). Las dos etapas en un solo PR: tarjeta compacta, lista con «Mostrar 20 más», barra de precio de dos manijas, bandeja y diálogo de comparación. Solo frontend.
- Verificación real en `specs/037-rediseno-frontend/evidence.md`, sección 21: `check`, `build` y `test:coverage` (182 archivos, 1092 correctas y 1 omitida); E2E de búsqueda y reserva en verde en varias corridas.
- Decisiones de Andre (2026-12-14): «También en: …» se queda por ahora; se retira el gráfico plegado; comparación con máximo 3 y aviso; estilos sin uso a una limpieza aparte (`T059`). La copia de revisión tiene 30 ofertas ficticias en 3 boticas de prueba.
- **Aprobación visual de Andre el 2026-12-14:** PR #78, commit `899e840`; autorizó el merge commit. Sin despliegue. `T048` sigue pendiente.

## Spec 037 · Despliegue de frontend a producción · 2026-12-14

- Andre autorizó el despliegue y confirmó en el navegador que producción funciona con el rediseño. El frontend desplegado corresponde a `4dadc9bb62980411678c06697c10605dd0b3d94f`; nginx inició el 14/12/2026 a las 20:09:46 (America/Lima).
- Respaldo previo `pg_dump -Fc` verificado con `pg_restore --list` y copia local con SHA-256 coincidente: `8255d57d2b8c734cd58b074598b2cd9aec932829ad741c28bd8f0a11b7f00506`.
- Solo se reconstruyó y recreó nginx. API 1, API 2, notifications, PostgreSQL y Redis conservaron sus tiempos de inicio; los seis servicios quedaron saludables. Sin migraciones ni cambios de entorno.
- Pruebas de humo: frontend HTTPS 200 y archivo de la compilación nueva accesible; API HTTPS válida, raíz 404 y `/health` con estado `ok`; sin errores graves en las últimas 30 líneas de nginx. La compilación informó una vulnerabilidad crítica de dependencias y avisos de versión y tamaño del bundle; no se aplicó `npm audit fix`.
- Pendientes para un segundo despliegue: aceptación humana final `T048` y resto de la Fase 6b.


## Spec 037 · E2E previas al despliegue · 2026-12-14

- Rama `test/037-e2e-predespliegue`. E2E en entorno desechable propio; detalle en `specs/037-rediseno-frontend/evidence.md`, sección 20.
- Los 40 casos pasaron con el código actual, repartidos en varias corridas (no en una sola); los 3 que faltaban se corrieron aparte. Además, 2 fallos conocidos marcados.
- Corregidos en frontend: `/reservations` sin sesión no permitía entrar; nombre accesible del botón del menú lateral.
- Historial de importación directa y guardado de perfiles de columnas: ya ocurren igual en producción (`71c9768`), anotados en «Pendientes técnicos». Sin despliegue.
- **Aprobación visual de Andre el 2026-12-14:** PR #76, commit `be3d7a3`. E2E: 40/40 casos en verde, repartidos en varias corridas (no en una sola), más 2 fallos conocidos que ya existen en producción (`71c9768`). `T048` sigue pendiente.

## Spec 037 · Fase 6a completada · 2026-12-13

- Rama `chore/037-fase6a-limpieza`: tres vistas sin ruta con sus pruebas y 48 reglas CSS sin uso. CSS compilado de 143.926 a 139.049 bytes.
- Verificación real en `evidence.md`, sección 19: `check`, `build` y `test:coverage` (180 archivos, 1085 correctas y 1 omitida). Sin revisión visual ni E2E.
- `style.css` borrado. Andre aprobó visualmente el PR #75 (commit `154eba8`); el borrado posterior se verificó con pruebas y build.
- Fase 6a completada (PR #70, #73, #74 y #75). Quedan para la Fase 6b: `browser-public.mjs`, `assistant-client.js`, los verificadores antiguos y la prueba intermitente de `f081/panel.test.jsx`. `T048` sigue pendiente.

## Spec 037 · Fase 6a, áreas Administración y Cuenta, aprobadas · 2026-12-13

- Rama `feat/037-fase6a-admin-cuenta` (worktree fuera del repositorio). Solo frontend: textos al pasar el cursor, confirmación en las acciones masivas del catálogo, cargas sin saltos, fechas legibles, sesiones con FarmaIA abierta y avisos veraces.
- Verificación real en `specs/037-rediseno-frontend/evidence.md`, sección 18: `check` y `build` correctos; `test:coverage` 184 archivos, 1103 correctas y 1 omitida. Sin revisión visual ni E2E.
- Decisiones de Andre sobre el PR #74: el UUID de «Ya existe» se queda (mejora anotada en pendientes técnicos) y al responder la última invitación la sección sigue abierta, con su resultado.
- Andre aprobó visualmente el PR #74 el 2026-12-13 (commit `8471144`); la corrección posterior de la última invitación quedó verificada solo con pruebas. Sigue la limpieza final (PR B). `T048` sigue pendiente.

## Spec 037 · Aprobaciones visuales de los PR #69 y #70 · 2026-12-13

- Andre revisó en la copia local de revisión y aprobó: PR #69 (Mi cuenta como hub, barra superior sin «Mis reservas», commit `9bcbd0b`) y PR #70 (Fase 6a, área Público, commit `e84d835`, merge `4a4ea1c`, CI de `main` en verde). Ambos integrados en `main`.
- Pendientes: las demás áreas de la Fase 6a y la aceptación humana final de la Spec 037 (`T048`). Sin despliegue.
- Rama `docs/037-aprobaciones-69-70`: solo documentación.

## Pendientes técnicos


- **Error conocido de backend (ya en producción, `71c9768`; este despliegue no lo empeora):** el historial de una importación directa muestra 0 agregados o actualizados y no «Qué cambió». Los movimientos se guardan como «Importación directa <id>» (`direct-import-repository.ts:244`) y el historial busca «Importación <id>» (`import-repository.ts:150-168`). El inventario sí se actualiza.
- Importación: no hay forma de guardar un perfil de columnas nuevo desde la pantalla (ya ocurría en producción `71c9768`).
- Navegación sin recarga completa en los paneles (no hay router cliente; cada enlace del menú lateral recarga la página). Evaluar después de la Fase 6.
- Bundle JS principal supera 500 kB; revisar en la Fase 6b (división de código).
- Catálogo: reemplazar el campo de identificador interno (UUID) de 'Ya existe' por un buscador de productos. Requiere su propio diseño.
- E2E y verificadores antiguos que aún abren `/assistant` o `/assistant/conversation`, redirigidas desde el PR #68: `frontend/tests/assistant/f061.spec.js`, `scripts/integration/browser-local.mjs`, `scripts/demo/smoke.mjs`, `scripts/f08/run-f061-regression-linux.mjs`, `scripts/f061/run-browser-linux.mjs` y `scripts/f025/browser-public.mjs`. Revisar en la Fase 6b.
- `frontend/src/assistant/assistant-client.js` sin uso y prueba intermitente en `f081/panel.test.jsx` («el trabajador ve solo sus tareas»). Fase 6b.

## Observación de cuenta en carga · 2026-12-13

- La barra y el desplegable mostraban navegación calculada con el actor intermedio mientras faltaban permisos. Ahora usan placeholders hasta completar la carga; Mis reservas se restringe a clientes/solicitantes en la barra, el menú y Mi perfil. Pruebas focalizadas **43/43**; `npm run test:coverage` **181 archivos, 1.074 aprobadas y 1 omitida** (frontend 79/79, 418/418); `npm run check` **OK (415 archivos)**; build frontend **OK** con aviso de chunk JS >500 kB. CI remoto de `f8c9283`: **4/4 checks en verde**.

## Spec 037 · Hub de Mi cuenta · ajuste visual admin en curso · 2026-12-13

- Rama `feat/037-mi-cuenta-hub`, clon temporal aislado desde `main` `e51ed817`. Perfil convertido en centro de cuenta con menú agrupado, datos disponibles, invitaciones existentes y accesos según membresías/capacidades. Menú desplegable simplificado; el Panel solo aparece para membresías de farmacia y Administración abre su primer enlace autorizado. Sin cambios API, backend, datos, permisos, lógica de guardado ni SQL.
- Corrección posterior al primer CI: dos fallos de invitaciones eran una regresión por callback por defecto inestable, corregida con un callback estable; las expectativas antiguas de pestañas y acceso desde `/identity` se actualizaron al menú vertical y al enlace condicionado por membresía. Pruebas afectadas **3 archivos, 23/23**. `npm run test:coverage`: **181/181 archivos, 1.069 aprobadas y 1 omitida**, incluido frontend **79/79, 413/413**. `npm run check` **OK** (415 archivos JS); build frontend **OK** (aviso informativo de chunk principal >500 kB). CI remoto de las correcciones pendiente; sin Playwright, E2E o revisión visual automática.
- Fecha de creación de cuenta no disponible en el DTO de perfil y omitida; contador de reservas omitido. La causa del Nombre vacío en reviewer.037 no se puede atribuir a precarga frontend: el formulario toma `displayName` de `/api/v1/me/profile`, pero no se consultó la fila de la copia.
- PR #69 ya abierto. La carpeta de revisión `.cache/wt-review-037-fase5c-tanda-b` estaba limpia y se cambió a esta rama, conservando la rama anterior; tras el primer cambio HTTPS `127.0.0.1:5443` devolvió «conexión inesperada de recepción». No se reinició el backend ni se tocó PostgreSQL/Redis. Tras cada push se hará `git pull` allí y se verificará HTTPS de nuevo.
- Revisión de Andre: hipótesis confirmada; durante la carga, AppShell confundía permisos pendientes con una lista autorizada vacía. Ahora mantiene el shell lateral con skeleton hasta terminar las consultas; solo lo oculta al completar la carga sin accesos. Los enlaces laterales son `<a href>` y hacen recarga completa; no hay router cliente en el proyecto, por lo que no se amplía el enrutamiento. Pruebas: caso específico **6/6**; `test:coverage` **181 archivos, 1.070 aprobadas y 1 omitida** (frontend 79/79, 414/414), `check` **OK** (415 JS) y build frontend **OK** (aviso informativo de chunk >500 kB). CI del nuevo commit pendiente.

## Spec 037 · Fase 6a, área Panel de farmacia, aprobada · 2026-12-13

- Rama `feat/037-fase6a-panel` (worktree fuera del repositorio). Solo frontend: interruptores de permisos, textos al pasar el cursor, chips, menú lateral y burbuja FarmaIA, gráficos a 14 px y textos del panel.
- Verificación real en `specs/037-rediseno-frontend/evidence.md`, sección 17: `test:coverage` 183 archivos, 1098 correctas y 1 omitida (última corrida). E2E no ejecutado.
- Andre aprobó visualmente el PR #73 el 2026-12-13 en la copia local de revisión (commit `8046974`). `T048` y las demás áreas siguen pendientes.

## Spec 037 · Fase 6a, área Público, en revisión · 2026-12-13

- Rama `feat/037-fase6a-publico` (worktree fuera del repositorio), commit `797c1e7`. Solo frontend: burbuja FarmaIA sin cubrir contenido, mapa, textos al pasar el cursor, tema «Según el dispositivo» en oscuro, campos de «¿Dónde buscas?» y letra mínima de 14 px.
- Verificación real en `specs/037-rediseno-frontend/evidence.md`, sección 16. Sin revisión visual ni E2E; revisión de Andre pendiente.
- Decisiones de Andre del 2026-12-13 aplicadas: el violeta queda como acento de FarmaIA (tokens), filtros disponibles en la vista de lista en celular, botón de FarmaIA en franja propia bajo 1024 px, worktrees fuera del repositorio (CLAUDE.md). Las vistas del asistente sin ruta se borran en la limpieza final (T059).

## Spec 037 · Corrección pública, tanda B en revisión · 2026-12-13

- Rama `feat/037-publica-tanda-b`: burbuja FarmaIA según la maqueta aprobada (cabecera, respuesta de ficha ordenada, sugerencias en fila, aviso legal completo en «Más información», hoja inferior en celular) y página de presentación de «Registrar mi farmacia» sin sesión. Solo frontend.
- Omitido por falta de datos: aviso por correo de reservas (no se envía), tarjetas en fichas de síntoma, distancia en tarjetas de ficha de medicamento.
- Verificación real: **151/151 pruebas** afectadas, `npm run check` OK y build `VITE_APP_MODE=bootstrap` OK. Sin revisión visual ni E2E; revisión de Andre pendiente.

## Spec 037 · Fase 5c en revisión · 2026-12-13

- Rama `feat/037-fase5c-admin`, T039–T040: catálogo administrativo con puerta 2FA estilizada, pestañas Propuestas/Importaciones, gráficos G-09a y G-09b (solo conteos), tablas con detalle lateral, muestra aleatoria destacada y confirmación roja antes de rechazar ficha o lote y de desactivar un producto. Sin cambios de API, permisos, validaciones, backend ni SQL.
- `ChartCanvas` recibe las mismas líneas de ejes enteros que el PR #63, para no generar conflicto.
- Decisión de Andre: la pestaña se llama «Propuestas históricas» y se abre primero «Importaciones». El E2E `f022-catalog` se ajusta en la Fase 6b.
- Verificación real: **32/32 pruebas** afectadas, `npm run check` OK (411 archivos JS y TypeScript estricto) y build `VITE_APP_MODE=bootstrap` OK. Sin revisión visual ni E2E; revisión de Andre pendiente.


## Tanda pública A aprobada · 2026-12-13

- Andre aprobó el PR #63 tras revisar la copia y autorizó su integración por merge commit.


## Ajustes de niveles e Inicio · 2026-12-13

- Andre revisó la copia y pidió selección local de niveles con mejor precio por unidad y reserva preseleccionada, además de centrar secciones y pasos de Inicio. Implementado en la rama del PR #63; pendiente de revisión humana en claro, oscuro y móvil.
- Verificación real: 30/30 pruebas afectadas, prueba específica de selección de precio 2/2, `npm run check` y build correctos; sin revisión visual automática.

## Ajustes de Inicio, búsqueda y reserva · 2026-12-13

- Andre revisó Inicio y Búsqueda sin aprobarlos y solicitó ajustes de estilo, mapa, tarjetas y selección de niveles. Se actualizó la interfaz y el enlace con nivel de venta; revisión humana pendiente.
- Verificación real: 36/36 pruebas afectadas, `npm run check` y build correctos; sin revisión visual automática. La Botica Fraccionada E2E carece de GEO_LOCATION_PROPOSE para su dueño; no se cambió su permiso ni se decidió la otra propuesta.

## Inicio: correcciones solicitadas por Andre · 2026-12-13

- Andre no aprobó la presentación de Inicio y solicitó alinear las secciones, corregir cabecera, controles, accesos, pasos, farmacias cercanas y pie. Implementado en la rama del PR #63; revisión visual humana pendiente en claro, oscuro y móvil.
- Verificación: 25/25 pruebas afectadas, `npm run check` y build correctos. Sin revisión visual automática.

## Corrección pública, tanda A · 2026-12-13

- Rama `feat/037-publica-tanda-a`: contención de gráficos y ejes enteros para conteos; portada con búsqueda, accesos, pasos, mapa a petición, reservas propias y bloque para farmacias; búsqueda con más buscados, cabecera y resultados adaptables.
- Verificación real: 59/59 pruebas afectadas, `npm run check` y build correctos. Sin revisión visual automática; pendiente CI y revisión de Andre.
- El selector de ubicación de Inicio alimenta el mapa de portada; para la búsqueda se elige otra vez. Los filtros no existentes y las pestañas de modos independientes no se agregaron.
## Estabilidad RLS F05 aprobada · 2026-12-13

- Andre aprobó el PR #64. La prueba usa la disponibilidad de PostgreSQL redondeada al milisegundo siguiente para evitar que el reloj simulado preceda al evento; se conservan las aserciones de recuperación y concurrencia.
- Validación real: cinco ejecuciones de RLS F05 en CI correctas (5/5). La inestabilidad de `notifications.rls.test.ts` queda resuelta; integración mediante merge commit autorizada.

## Fase 5b aprobada por Andre · 2026-12-13

- Rama `feat/037-fase5b-admin`, T037–T038: gráfico y tarjetas de estado, tabla adaptable con detalle y línea de tiempo; confirmación roja al suspender, normal al reactivar y roja al rechazar ubicaciones. Filtros e historial de ubicaciones con avisos de distancia en ámbar. Sin cambios de negocio, API, permisos, backend ni SQL.
- Verificación real: **17/17 pruebas** afectadas, `npm run check` OK (410 archivos JS y TypeScript estricto), build `VITE_APP_MODE=bootstrap` OK. La copia HTTPS sirve la rama 5b y su API responde; sin revisión visual automática ni E2E.
- Andre aprobó T037 y T038 el 2026-12-13 tras revisar el PR #62 en la copia.

## Fase 5a aprobada y Fase 5b autorizada · 2026-12-12

- Andre aprobó T035 y T036 tras revisar el PR #61 en la copia local. Autorizó su integración por merge commit, el fast-forward de main y la Fase 5b limitada a T037 y T038, conservando la base y claves de la copia HTTPS.

## Spec 037 · Fase 5a en revisión · 2026-12-12

- Rama `feat/037-fase5a-admin`: menú administrativo existente con `SidebarLayout` en todas las rutas administrativas y enlaces filtrados por capacidades; Solicitudes presenta gráfico diferido con datos de la lista, tabla adaptable, detalle y confirmación roja antes de rechazar. Sin cambios de backend, permisos, validaciones ni SQL.
- Verificación local: Solicitudes **10/10**; navegación **26/26**; `npm run check` OK (410 archivos JS y TypeScript estricto); build `VITE_APP_MODE=bootstrap` OK. Las pruebas de jsdom informan que canvas no está implementado; el gráfico conserva su respaldo accesible. Revisión visual humana pendiente.
- Copia `3001/5174`, PostgreSQL `55432`: frontend actualizado; contraseña de la cuenta administradora de prueba renovada y guardada en `.cache`. La API existente se inició sin habilitar las rutas de solicitudes y devuelve 404; faltan los datos de prueba de estados y su revisión en navegador. Se conserva la copia sin reiniciar Docker.
- Nueva verificación solicitada por Andre: navegación y solicitudes **14/14**, incluyendo contraer, expandir y abrir/cerrar el cajón; `npm run check` y build correctos. El modo de producción exige HTTPS y cookies seguras. La copia actual mantiene solo en memoria las claves de acceso a la base y de MFA, por lo que reiniciarla requiere resolver primero su conservación.

## Correcciones de Fases 2 y 3 aprobadas · 2026-12-12

- Andre aprobó el PR #60 tras revisarlo en la copia local y autorizó su integración por merge commit. Autoriza Fase 5a (T035–T036) conservando la copia aislada existente.

## Corrección de Fases 2 y 3 · 2026-12-12

- **Fase 4 aprobada e integrada.** T034 aprobada por Andre el 2026-12-12. PR #59 integrado con merge commit `f9625d7` y CI 4/4 en verde. Carpeta principal actualizada por fast-forward y copia de Fase 4 retirada.
- Andre autorizó T049–T054. Rama `fix/037-correcciones-fases-2-3` desde `main` actualizado. Inventario separa movimientos de presentaciones homónimas por ID (`addaa46`).
- T050–T053 implementadas: Acceso con pestañas, verificación de seis casillas, perfil por secciones con sesiones en tabla, Mis reservas con acceso desde todas las cuentas y formulario desde una oferta. La operación de farmacia se enlaza al panel.
- Verificación local: 73 pruebas dirigidas en verde, comprobación estática correcta, build Vite correcto y recorrido Chrome con 11 capturas en claro, oscuro y 375 px. Copia en 5174 con API en 3001, PostgreSQL en 55432 y Redis propio en 16389. Se verificaron dos reservas del cliente, las tres opciones de venta, la cuenta dueña y la cuenta de plataforma con 2FA. Revisión de Andre pendiente (T054).

## Ajuste de duración del Horario incluido en la aprobación de Andre · 2026-12-12

- En la rama `feat/037-fase4-panel-farmacia`, PR #59 sin merge: el Horario calcula duraciones en minutos enteros y presenta un único formato (`13 h`, `5 h 5 min`, `0 h`, `70 h 5 min`) en filas, vista semanal y total. Las columnas de duración tienen ancho reservado para no invadir el botón de copiar ni partirse en la vista semanal. Guardado y validaciones sin cambios.
- Verificación del ajuste: suite frontend completa **74/74 archivos, 385/385 pruebas**, prueba de Horario **12/12**, E2E Chrome **1/1** en la copia aislada `3001/5174`, `npm run check` OK (409 archivos JS) y build `VITE_APP_MODE=bootstrap` OK. El horario 09:00–14:05 se guardó en la copia con sesión normal del dueño y, tras recargar, muestra `5 h 5 min` y total `70 h 5 min`.

## Fase 4b corregida y aprobada por Andre · 2026-12-12

- En la rama `feat/037-fase4-panel-farmacia`, PR #59 sin merge: se unificó la identidad del menú lateral; ubicación tiene un solo estado, línea de tiempo compacta y pin limpio; horario usa filas por día y tarjetas bajo 1100 px; «Volver» cierra la confirmación de cancelar solicitud. Sin cambios de negocio, API, backend, SQL ni permisos.
- Verificación local: frontend **74/74 archivos y 384/384 pruebas**, `npm run check` OK (409 archivos JS), build OK con `VITE_APP_MODE=bootstrap`, E2E **1/1** en copia aislada `3001/5174`. Chrome revisado en claro, oscuro y celular, sin desbordamiento horizontal a 1280 ni 390 px. Revisión visual completada por Andre el 2026-12-12.

## Ajuste previo a aprobación de Fase 4 · 2026-12-12

- En `feat/037-fase4-panel-farmacia`, PR #59 sin merge: paneles de farmacia y admin con ancho disponible hasta 1600 px; Inventario en cinco columnas y detalle lateral accesible con stock, precios, mínimo y movimientos; tabla a tarjetas bajo 1100 px y sin desbordamiento a 1280 px.
- Verificación real del commit `8331994`: frontend **73/73 archivos, 377/377 pruebas**; `npm run check` OK (407 JS + TypeScript); build OK; Playwright de ancho a 1280/1099 px **1/1** en copia aislada `3001/5174`. PostgreSQL efímero 18.6 con **82 migraciones**, 10 productos y 4 usuarios; Redis propio `16389` responde. CI de PR #59 **4/4 en verde**; PR abierto y `CLEAN`, sin merge. Revisión visual aprobada por Andre el 2026-12-12 (`T034`).

## Spec 037 — Rediseño integral del frontend (Fases 1, 2 y 3 APROBADAS e integradas; Fase 4 APROBADA por Andre) · 2026-12-12

- **Fases 1, 2 y 3 integradas (`main` `bed5b57`, PR #56, PR #57 y PR #58):** `T001`–`T025` aprobadas por Andre el `2026-12-12`, integradas por merge commit con CI verde y carpeta principal en fast-forward.
- **Fase 4 implementada (`T026`–`T033`, rama `feat/037-fase4-panel-farmacia`):** panel de farmacia rediseñado con `SidebarLayout` colapsable por capacidades, Opción 2 verificada sin pérdida de acceso (`DUENO`/`ADMINISTRADOR`/`TRABAJADOR`: `/inventory` → `/farmacias/panel?seccion=inventario`, `/ubicacion` → `/farmacias/panel?seccion=farmacia` y enlace «Ir a mi panel de farmacia» en `/identity`), 6 gráficos dinámicos diferidos (`G-02`–`G-07`), `ResponsiveTable` → tarjetas en celular, desglose fraccionado e ilustraciones SVG, `Stepper` de 4 pasos en importación y 3 pasos en solicitud, retiro de banner TEST/DEMO en `LocationAdmin`, terminología «contraseña temporal» con botón copiar y `ConfirmDialog` rojo en «Falta física» y revocaciones de personal. `0` cambios en backend, API, permisos, validaciones ni SQL.
- **Verificación real Fase 4 (`specs/037-rediseno-frontend/evidence.md`):** `npm run check` OK (`407` archivos JS + TS estricto), `check:architecture --integrated` `0` violaciones, `check:config` `35/35`, contratos OpenAPI 5/5 OK, build Vite OK (`index.js` `173.29 kB` gzip + `ChartCanvas` lazy `62.22 kB` gzip, `index.css` `20.10 kB` gzip) y suite frontend completa **73/73 archivos (376/376 pruebas)** en verde.
- **T034 aprobada por Andre el `2026-12-12`:** revisó la Fase 4b con todas sus correcciones y aprobó la Fase 4 completa. Autorizó integrar el PR #59 por merge commit y cerrar la copia aislada.

## Spec 036 — Venta por envase, fracción y unidad (Etapas 036b y 036c ACEPTADAS en T036; sin despliegue a producción) · 2026-12-09

- **Integración en `main`:** Etapa `036b` (PR #53, `b2daf50`) y Etapa `036c` (PR #54, `a6d2262`, CI 4/4 verde).
- **Aceptación humana `T036` (`specs/036-venta-fraccionada/acceptance.md`):** **ACEPTADO** por Andre el `2026-12-09` en copia local aislada (`3001/5174`, `FAR001`/`FAR002`/cliente; copia apagada y eliminada al cerrar). Validados: importación con avisos, inventario desglosado, edición manual, mínimo por unidad, búsqueda con opciones de ambas farmacias, reserva de blíster, entrega con descuento exacto y FarmaIA.
- **Aprobación `036c` registrada (`specs/036-venta-fraccionada/approval.md`):** Andre aprobó Etapa `036c` con los 2 SQL verificados por SHA-256 (LF): `backend/migrations/f03/005_public_search_fractional.sql` (`2BCA4B54…38EFE`) y `backend/migrations/f07/013_search_fractional_location.sql` (`D5FC654A…37F01`), registradas en `scripts/db/migrate-all.mjs` (**82 migraciones**).
- **Implementación `036c` (`T017`–`T035`):** reservas por nivel (`ENVASE`/`FRACCION`/`UNIDAD`, `f04.reserve_stock_level`, idempotencia con `saleLevel`, precio congelado), búsqueda pública fraccionada + caché Redis `farmafind:f03:v4:` + `GET /busquedas/ofertas/:pharmacyId/:medicationId/opciones`, comparación de FarmaIA ordenada por `precioUnitarioRefCentavos` (sin tocar `fichas-aprobadas.json`, `clinical-policy.ts` ni `ficha-safety-linter.ts`) y pantallas en español sencillo (importación con avisos no bloqueantes, inventario desglosado, edición manual, mínimo por farmacia, tarjetas de búsqueda, selector de nivel en reservas y tarjetas de FarmaIA).
- **Verificación real (`specs/036-venta-fraccionada/evidence.md`):** `npm run check` OK (`387` archivos JS + TS estricto), `check:architecture --integrated` `0` violaciones, `npm run build` OK, contratos OpenAPI 4/4 OK, `f02:unit` **35/35**, `f03:unit` **37/37**, `f04:unit+api` **73/73**, FarmaIA Spec 035 (`f061:unit+api`) **189/189**, frontend unitario completo **70/70 archivos (354/354 pruebas)**, RLS + concurrencia multinivel + guardia `T014b` + actualización `77 -> 82` + regresión Spec 034/F02.2/F03/F04 en PG 18.6 efímero **8/8 archivos (39/39 pruebas, 0 omitidas)**, y E2E Playwright aislado en `3001/5174` con Redis efímero propio (`16389`) **1/1 pasado (`30.7 s`, 82 migraciones, Gate 6 = `0`)**.
- **Ensayo `T015` sobre respaldo fresco de producción (`2026-12-09`, solo lectura en producción):** `pg_dump -Fc` (`1 113 406` bytes, SHA-256 `69ABDF2F…087C996`, `1 283` TOC, fuera del repo) restaurado en PG 18.6 efímero (`ff_migrator` no-superusuario). `--dry-run` mostró exactamente 5 pendientes (`f02/011`, `f03/005`, `f04/012`, `f07/013`, `f025/020`) y 5 TEST excluidas; aplicación con **Gate 6 = `0`** (72 funciones), **5/5 aserciones = `0` diff** (`FARMA_7` + `FARMA YES`, `1 100` filas, `73 989` envases -> `3 290 567` u. base, `1` comprometido -> `20` u. base) y suspensión de farmacia de prueba liberando `210 -> 0` u. base con `500` físico intacto. Base efímera destruida.
- **Pendiente (sin despliegue a producción):** autorización expresa de Andre para ejecutar el despliegue conjunto `036b + 036c` en Lightsail.

### Resumen histórico Etapa `036b` (PR #53, `b2daf50`) · 2026-12-09

- **Rama y worktree:** `feat/036-venta-fraccionada` en `.cache/wt-036-venta-fraccionada` desde `main` (`567ff14`).
- **Aprobación registrada (`specs/036-venta-fraccionada/approval.md`):** Andre aprobó `D-01`–`D-05 = A`, la enmienda `v3.2.0` y Etapa `036b` con los 3 SQL verificados por SHA-256 (LF): `f02/011_fractional_inventory.sql`, `f04/012_fractional_reservations.sql` y `f025/020_fractional_suspension.sql` (`f03_005` y `f07_013` quedan pendientes para `036c`).
- **Gobernanza y migraciones aplicadas en el repo:** `.specify/memory/constitution.md` en `v3.2.0` (`2026-12-09`); las 3 migraciones copiadas literalmente y registradas en `scripts/db/migrate-all.mjs` (80 migraciones), `inventario/infrastructure/migrate.ts`, `farmacias/infrastructure/migrate-f025.ts` y `migrate-all.test.mjs` (**8/8**).
- **Implementación `036b` (`T001`–`T016`):** reglas puras compartidas (`fractional-rules.ts`), detector de sinónimos + política solo-encabezado, los 9 escritores/lectores de stock unificados en unidades base (importación directa y por conciliación, revisión manual desglosada, `replaceLegacy`, `list`/`summary`/`movements`, `GET/PUT .../configuracion-venta` con RLS `D-01 = A`, `PgExpirationWorker`, `f04.reserve_stock`/`close_reservation_stock` y `f025.suspend_pharmacy`).
- **Verificación real (`specs/036-venta-fraccionada/evidence.md`):** `npm run check` OK (`382` archivos JS + TS estricto), `check:architecture --integrated` `0` violaciones, `npm run build` OK, contratos OpenAPI OK, `f02:unit` **35/35**, Spec 034a/F02.1/F02.2 **41/41**, `f04` unit+api+migrations **78/78**, FarmaIA Spec 035 (`f061` unit+api) **186/186**, `T014` RLS+concurrencia+conversión **6/6**, guardia `T014b` **3/3**, `direct-import.rls` **5/5**, regresión RLS F02/F02.2/F04 **31/31**. Ensayo `T015` en base efímera desde el `pg_dump` local más reciente (`farmafind_f01_test_d0570879cf41-antes-f02920261130.dump`, 5 farmacias, 2 545 filas): **5/5 aserciones OK (`0` diferencias), Gate 6 = `0`, y suspensión de farmacia de prueba liberando `210 -> 0` `unidades_base` con `cantidad_fisica = 500` intacta**.
- **Pendiente (sin despliegue a producción):** Etapa `036c` (aprobación de `f03_005` y `f07_013`, reservas por nivel, búsqueda pública v4, FarmaIA y frontend + E2E + aceptación humana) y repetir ensayo `T015` sobre `pg_dump` fresco de producción antes del despliegue conjunto `036b + 036c` con autorización aparte.

## Spec 035 — FarmaIA con fichas revisadas (Etapa 2 implementada y verificada; 0 SQL nuevo) · 2026-12-08

- **Rama y worktree:** `feat/035-farmaia-fichas` en `.cache/wt-035-farmaia-fichas` desde `main` (`c3f765e`).
- **Aprobación registrada (`specs/035-farmaia-fichas/approval.md`):** Andre aprobó el 2026-12-08 la propuesta `v3.1.0` corregida (`a3ae707`), `D-01..D-04 = A`, `D-05 = B` y Etapa 2 (`T001`–`T024`) con PR, CI en verde y merge a `main` (sin despliegue ni cambios en `.env.production`).
- **Gobernanza aplicada:** `.specify/memory/constitution.md` actualizada a `v3.1.0` (`2026-12-08`). **0 SQL nuevo** (`D-01 = A`); `backend/src/modules/asistente-ia/data/fichas-aprobadas.json` cargado con **36 fichas aprobadas reales** (`26` medicamentos + `10` síntomas, `0` rechazadas; revisado por `Q.F. Carlos Mendoza Quispe - CQFP 24815`, fecha `2026-12-08`; el Excel permanece fuera del repositorio).
- **Implementación (`T001`–`T023`):** política clínica de 3 niveles (`URGENT`/`REFUSE`/`ALLOW`, bloqueando dosis, diagnóstico, combinar medicamentos, embarazo/lactancia, niños/bebés, sustitución, tratamiento personal y prompt injection), chequeo automático sobre fichas y texto ampliado (permitiendo `"fuera del alcance de los niños"` en almacenamiento y bloqueando `"apto para niños"` / `"dáselo a tu hijo"`), comparador de misma presentación más económica desde BD sin `"Por completar"` ni `INACTIVO`, flujo de 26 borradores + 8 síntomas y adaptador `.xlsx` (`@excel.js/exceljs`) sin crear roles nuevos, concurrencia Gemini tope `2`/instancia + cuota diaria Redis + redacción acotada con post-chequeo y fallback literal, `ConverseAssistant` v2.2 y `ChatBubble.jsx` con `revisadoPor` y aviso fijo actualizado.
- **Excel de borradores generado fuera del repo:** `C:\Users\andre\Documents\FarmaFind\farmaia-borradores-fichas-035.xlsx` (`26` medicamentos + `8` síntomas, `0` bloqueados, `0` publicados en catálogo).
- **Verificación real (`specs/035-farmaia-fichas/evidence.md`):** `npm run check` OK (`382` archivos JS + TS estricto), `check:architecture --integrated` `0` violaciones, `npm run build` OK, contratos OpenAPI 4/4 OK, asistente backend + frontend **35/35 archivos (270/270 pruebas)**, `backend/tests/shared` **3/3**.
- **Pendiente de autorización aparte:** aceptación humana (`acceptance.md`) y despliegue a producción (sin tocar `.env.production` ni activar facturación).

## Spec 034 — Importación directa al inventario (034a + 034b implementados y verificados) · 2026-12-08

- **Rama y worktree:** `feat/034-importacion-directa` en `.cache/wt-034-importacion-directa` desde `main` (`a191280`).
- **Aprobaciones registradas (`specs/034-importacion-directa/approval.md`):**
  - `034a` (`T001`–`T014`) aceptado por Andre (`D-01` solo encabezado en columnas sensibles + `mock` por defecto + cuota Redis `50`/día `import_ai`; `D-02` `DUENO` siempre y `ADMINISTRADOR`/`TRABAJADOR` con `inventory.import.confirm`; `D-03` presentación `<forma o envase> x <unidades>`).
  - `034b` (`T015`–`T029`), enmienda constitucional `v3.0.0` y ambas migraciones SQL aprobados expresamente por Andre el 2026-12-08, incluyendo Opción A (`ADD COLUMN IF NOT EXISTS principio_activo text` en `f02/010`, propuesta commit `3ba2f22`).
- **Gobernanza y migraciones aplicadas en el repositorio (sin tocar producción ni `.env.production`):**
  - `.specify/memory/constitution.md` actualizada a `v3.0.0` (fecha `2026-12-08`).
  - `backend/migrations/f02/010_direct_import.sql` (copia literal, SHA-256 LF `9303C5A774C59254F09702F6F4EBFE7D9EB7B16CCB92E118D99F3A9495AC0820`).
  - `backend/migrations/f04/011_reserve_active_medication.sql` (copia literal, SHA-256 LF `7F77615C6D267D6C36F8843A89C62E0AB11AD560557DE21BFEDEB77BBDA2275E`).
  - Registradas en `scripts/db/migrate-all.mjs` (77 migraciones cerradas), `backend/src/modules/inventario/infrastructure/migrate.ts` y `tests/bootstrap/migrate-all.test.mjs`.
- **Implementación `034a` + `034b`:**
  - Normalización OOXML + valor guardado de fórmulas (`xlsx-normalizer.ts`, `file-parser.ts`), detector determinista con 3 obligatorios y limpieza automática, consejero opcional Gemini apagado por defecto (`mock`, US$0).
  - Importación directa atómica e idempotente (`domain/direct-import.ts`, `application/direct-import.ts`, `infrastructure/direct-import-repository.ts`, `import-router.ts`): vista previa solo lectura con 4 estados (`Nuevo`, `Se actualizará`, `Sin cambios`, `Excluida` con motivo), confirmación explícita de exclusiones, tope 1 000 nuevos/lote, conflicto de reservas intacto, `"Por completar"` oculto en búsqueda pública hasta autocompletarse, conservación de propuestas F02.2 e invalidación de caché post-commit.
  - Panel administrativo (`application/admin-catalog-imports.ts`, `infrastructure/admin-imports-repository.ts`, `admin-imports-router.ts`, `AdminImportsPanel.jsx`, `CatalogReview.jsx`): listado de importaciones y productos nuevos sin precios ni stock (exige 2FA) y acción `"Desactivar producto"` con motivo auditado que bloquea búsqueda pública, reservas nuevas (`f04/011`) y reactivación al reimportar.
- **Verificación real ejecutada:**
  - `tsc --noEmit` OK, `check:architecture --integrated` 0 violaciones, build Vite OK.
  - PostgreSQL efímero desde base vacía con las 77 migraciones en orden de CI + Gate 6 (`0` violaciones): `direct-import.rls.test.ts` **5/5** (incluyendo `FAR001` sintético 1 000 filas, matriz de roles D-02, idempotencia, conflicto de reservas, `"Por completar"` + búsqueda pública y desactivación admin + `f04.reserve_stock`), `f022-rls.test.ts` **3/3**.
  - Suites unitarias y frontend afectadas (incluyendo `direct-import.unit.test.ts`, `direct-import-034b.test.jsx`, `inventory-interaction.test.jsx`, `migrate-all.test.mjs` y regresión `f021`/`f022`/`034a`): todas en verde.
- **Pendiente de autorización aparte:** despliegue a producción (aplicar `f02/010` y `f04/011` en producción tras respaldo y sin tocar `.env.production` hasta autorización expresa de Andre).

## Corrección de parsers JSON compartidos · 2026-12-01

- Rama `fix/json-router-scope`: los parsers JSON y sus manejadores de error de 18 routers se acotaron a sus rutas de escritura. Se conservaron los límites y mensajes existentes; no se modificó SQL ni la base de datos.
- Verificación local: compilación TypeScript del backend correcta; 22 suites HTTP, 188/188 pruebas correctas. La regresión cubre un lote de propuestas de ~60 KB tras un router de 8 KB y el rechazo de cuerpos grandes en la ruta propia de ese router. Pendientes: push, PR, CI y despliegue.

## Corrección CORS de solicitudes de farmacia · 2026-12-01

- Rama `fix/cors-idempotency-key`: Express permite `Idempotency-Key` en el preflight del origen configurado. Revisión de `frontend/src`: las cabeceras de petición son `Content-Type`, `X-CSRF-Token` e `Idempotency-Key`; las dos primeras ya estaban permitidas. No se cambió nginx, el origen, SQL ni la base de datos.
- Verificación local: compilación TypeScript del backend correcta; `production-runtime.unit.test.ts` 4/4, incluido OPTIONS de envío de solicitud. Pendientes: push, PR, CI, despliegue y curl de producción.

## Diagnóstico SES de producción · 2026-12-01

- Rama `fix/ses-diagnostico`: prueba puntual desde `api-1` con el mismo adaptador SESv2 devolvió HTTP 403 (`The security token included in the request is invalid`). La región y el remitente coinciden; la clave ID y la secreta configuradas no tienen la forma esperada y no hay token de sesión. No se mostraron ni modificaron credenciales.
- Se añadió registro seguro del motivo de caída (`HTTP_<estado>`, `QuotaDenied` o `TransportError`) sin destinatario, código ni secretos. Compilación backend correcta; prueba unitaria SES 5/5.
- Pendiente: reemplazar credenciales AWS inválidas fuera del repositorio y sin modificar `.env.production` en esta rama; sin ese paso no se puede afirmar entrega SES. PR y despliegue aún no realizados.

## Corrección de correo SES en producción · 2026-12-01

- Rama `fix/correo-ses-produccion`: la composición de identidad selecciona la entrega de correo aun sin buzón local y comparte el mismo adaptador entre recuperación y perfil. El respaldo sin buzón solo registra la falta de entrega sin destinatarios ni códigos; TEST/DEMO conserva el buzón simulado.
- Verificación local: compilación TypeScript del backend correcta; `ses-email-delivery.unit.test.ts` 4/4. Pendientes: push, PR, CI, integración y despliegue autorizado; sin SQL ni cambios en bases.

## Despliegue Lightsail · 2026-12-01

- `main` `1ab75a2` clonado en `/opt/farmafind`; entorno privado creado con permisos 600 y secretos generados en la instancia. SQL operativo verificado con SHA-256 `C4BBEF1D2BD61538FA8CA026EF509E76AC426FDA2412DC6D0A051D0CDA64AC18` y aplicado con copia temporal retirada.
- Certificado Let's Encrypt para raíz, `www` y `api` emitido (vence 2027-03-01); timer de renovación activo. El registro de Certbot indica renovación simulada correcta en el segundo intento, aunque la conexión SSH de esa prueba quedó abierta y se cerró manualmente.
- Migración de producción: 70 aplicadas, 5 de TEST excluidas. Primer administrador creado con contraseña inicial solo en `/root/farmafind-admin.txt` (600). Seis servicios Docker healthy, incluidas dos API. Desde la PC: web y `/health` 200 por HTTPS, HTTP 301 a HTTPS, certificado válido para los tres nombres, puertos 5432 y 6379 no accesibles.
- Correcciones operativas de nginx: retirado BOM UTF-8 de `bootstrap-http.conf` y añadido `/healthz` HTTP en `production.conf`; ambas comprobadas en la instancia. El respaldo inicial falló porque el rol de ejecución no puede leer `f01.schema_migrations`; **respaldo periódico aún no programado**. Resolver el acceso de backup sin exponer credenciales administrativas a los procesos de la aplicación y comprobar una copia real antes de programarla.

**Fecha:** 2026-12-01 · **Rama de trabajo:** `fix/lightsail-nginx` desde `main` (`1ab75a2`) · **Último PR integrado en `main`:** PR #38 (`1ab75a2`, paquete de despliegue Lightsail).

## Incremento vigente — Spec 033 (2026-12-01)
- **Rama:** `feat/despliegue-lightsail` en `.cache/wt-feat-despliegue-lightsail`. Andre aprobó spec, plan y tareas; después aprobó el cambio a Lightsail en Ohio (`us-east-2`) con nginx sirviendo React y balanceando dos API, y Let's Encrypt para raíz, `www` y `api`.
- **Implementación:** T001–T010 completadas; Dockerfiles, Compose, nginx, scripts, ejemplo de entorno y guía local están listos. Sin cambios de lógica de negocio ni recursos AWS creados. El SQL operativo del rol migrador mantiene SHA-256 `C4BBEF1D2BD61538FA8CA026EF509E76AC426FDA2412DC6D0A051D0CDA64AC18`; se aplicó solo a la base aislada `ff033test` con aprobación expresa, nunca a AWS ni a las DEMO.
- **Verificación:** build Compose de las tres imágenes correcto; frontend unitario 340/340; pruebas de configuración 35/35. En ensayo HTTP por 18833, API `/health` respondió 200 y PostgreSQL registró 70 migraciones; todos los servicios reportaron healthy. Solo nginx publicó puertos. Contenedores, volúmenes y redes propios del ensayo retirados; imágenes conservadas. No se usaron puertos DEMO.
- **Pendiente:** revisión de Andre antes de cualquier despliegue real y antes de aplicar el SQL operativo fuera del ensayo. `npm ci` mostró un hallazgo de severidad crítica en auditoría de dependencias; no se modificó el árbol de dependencias, queda por identificar y revisar antes de producción. Commit local realizado; sin push ni PR.
- **Siguiente número libre de spec en esta rama:** **034**.

## Resumen actual (2026-11-28)
- **Aceptados e integrados en `main` (PR #4 a #27):** F02.1 (#4), F01.1 (#5, #14), F04.1 (#6), F08.1 (#7), F01.2 (#8), Revisión integrada TEST/DEMO (#9), CI GitHub Actions (#10), enmienda F02.1/T046 (#11), burbuja asistente F06.1 (#12), F025-FR-029 (#13), F07.1 (#15), F03.1 (#16), F03.2 (#17), F07.2 (#18), F06.2 (#19), Sprint 2 validación (#21, #22), fix CI F08.1 (#23), F08.2 (#24), F01.3 (#25, #26) y **F08.3 (#27)**.
- **F02.5:** **ACEPTADO CON OBSERVACIONES** (PR #20, `b0557d5`, alcance TEST/DEMO). T046, T057 y T063 marcadas. Siguen pendientes las 2806 filas excluidas de importación (pasan a la spec 020) y **F025-RF23** (aplazada al paso 3 del plan hacia el despliegue).
- **Sin aceptar:** **F06.1** (T030 y T044 pendientes, sin fuente clínica con revisor). **F08 (spec 011)** quedó cerrada como **SUPERSEDIDA por F08.1 (#7), F08.2 (#24) y F08.3 (#27)** (aprobado por Andre el 2026-11-28).
- **Spec 020 (paso 2 del plan, ACEPTADA CON OBSERVACIONES el 2026-11-29):** `feat/f022-identidad-producto-catalogo` al día con `main` `4e82cbd`. Plan, T001–T025, 4 SQL y D-13/D-14/D-15 = A aprobados el 2026-11-29. Observaciones O-1 y O-2 corregidas (`dd01afe`) y hallazgo E2E del asistente resuelto (`4001a64`, `ab6c946`, Opción A + caso mixto + seguro contra bucles, 152/152 unitarias). Pruebas: RLS F01 149/149, F02/F02.2 33/33, F03 9/9, F04 37/37, F07 9/9, F03.2 35/35, F07.2 15/15, frontend 335/335, contratos 80/80, `check` 358 archivos, E2E **21/21** (`a11y` 4/4, `f081-experience` 8/8, `f022-catalog` 3/3, `f011-identity` 6/6). Aceptación registrada en `acceptance.md` (T023); listo para PR hacia `main` y preparación T005 de la DEMO (T007 queda pendiente de autorización aparte).
- **Siguiente número libre de spec:** **030** (`029` = F09.0 base de datos para producción, cerrada e integrada en PR #30).
- **Spec 029 (paso 3 del plan — CERRADO, PR #30, merge `8a0262b` el 2026-11-29):** Base de datos para uso real (6 SQL aprobados, migrador único idempotente con `pg_try_advisory_lock`, bootstrap offline del primer admin, respaldo local cifrado/restauración D-07 y pantallas/API/E2E de suspensión/reactivación F025-RF23). **Pendiente:** aplicar a la DEMO con `pg_dump` previo; la cuenta revisora deberá activar 2FA. **Siguiente:** paso 5 (APIs reales con interruptor y respaldo simulado).
- **Pendiente menor (CI):** `frontend/tests/f081/panel.test.jsx:49` es inestable (falta `waitFor`).
- **Excepción de seguridad `SEC-EXC-DEV-2026-001`:** **RESUELTA** (aprobado por Andre el 2026-11-28; aviso `GHSA-fc5q-39xc-vjpf` retirado oficialmente el `2026-11-18T15:38:56Z`; `npm audit` en 0 vulnerabilidades en todo el proyecto y workspaces; evidencia en `docs/evidencias/integration/ghsa-fc5q-39xc-vjpf-2026-11-28.json`).
- **Decisiones de Andre para el despliegue:** Andre decidió usar **APIs reales de IA (Gemini), mapas y correo (SES) al menor costo**, con interruptor, límite de gasto y respaldo simulado, y **comprar un dominio**. Hasta llegar a cada puerta de gasto y aprobación, sigue vigente el límite de US$0 y no se crea ningún recurso de pago ni de AWS.

## Plan hacia el despliegue
1. **Higiene** (documentos al día, revisión de excepción de seguridad `SEC-EXC-DEV-2026-001` y auditoría de entorno).
2. **Spec 020** (identidad de producto/catálogo con laboratorio/marca y actualización contra `main`).
3. **Base de datos para uso real** (Gate 6, guardias solo-TEST de `f025` con migraciones nuevas, migrador único, `F025-RF23`).
4. **Funcionamiento en internet** (HTTPS, cookies seguras, CORS, `trust proxy`, límite de peticiones en Redis, sin flags ni carteles TEST).
5. **Conexión con servicios reales** de correo (SES), mapas e IA (Gemini), con interruptor, límite de gasto y respaldo simulado.
6. **Ensayo general local** (verificación integral previa a la nube).
7. **Compra del dominio** (decisión de Andre).
8. **AWS manual con autorización por recurso** (F09).
9. **Pruebas finales y entrega**.

## Pasos de Spec Kit por incremento
| Incremento | specify | clarify | plan | tasks | analyze | implement | converge | acceptance |
|---|---|---|---|---|---|---|---|---|
| 013 F02.1 | ✔ | ✔ | ✔ | ✔ 55/55 (con enmienda) | — | ✔ | — | ✔ ACEPTO 2026-11-23 (#4, #11) |
| 014 F01.1 | ✔ 2026-11-23 | ✔ 5 resp. | ✔ D-06=A | ✔ 58/58 | ✔ | ✔ lotes 1–7 | ✔ | ✔ ACEPTO 2026-11-24 (#5, #14) |
| 015 F04.1 | ✔ 2026-11-24 | ✔ D-01..03=A | ✔ | ✔ 19/19 | ✔ | ✔ | ✔ | ✔ ACEPTO 2026-11-24 (#6) |
| 016 F08.1 | ✔ 2026-11-24 | ✔ D-01..04=A | ✔ | ✔ 22/22 | ✔ | ✔ | ✔ | ✔ ACEPTO 2026-11-24 (#7, #23) |
| 017 F01.2 | ✔ 2026-11-24 | ✔ | ✔ | ✔ 12/12 | ✔ | ✔ | ✔ | ✔ ACEPTO 2026-11-24 (#8) |
| 018 Rev. integrada | ✔ 2026-11-24 | ✔ | ✔ | ✔ 12/12 | ✔ | ✔ | ✔ | ✔ ACEPTO 2026-11-25 (#9) |
| 019 CI GitHub Actions | ✔ 2026-11-25 | ✔ D-01..04=A | ✔ | ✔ 11/11 | ✔ | ✔ | ✔ | ✔ ACEPTO 2026-11-25 (#10) |
| 020 F02.2 Catálogo | ✔ en rama | ✔ | ✔ 2026-11-29 (P-01=A, D-13..15=A) | ✔ 23/25 (T005 DEMO y T007 aparte pendientes) | — | ✔ backend + pantallas + E2E 21/21 | — | ✔ ACEPTO CON OBS. 2026-11-29 |
| 021 F07.1 Mi farmacia | ✔ 2026-11-26 | ✔ D-01..06=A | ✔ | ✔ 31/31 | ✔ | ✔ | ✔ | ✔ ACEPTO 2026-11-26 (#15) |
| 022 F03.1 Búsqueda/mapa | ✔ 2026-11-26 | ✔ D-01..08=A, E-01=A | ✔ | ✔ 18/18 | ✔ | ✔ | — | ✔ ACEPTO CON OBS. 2026-11-26 (#16) |
| 023 F03.2 Texto completo | ✔ 2026-11-27 | ✔ D-01..05=A | ✔ (v2) | ✔ 15/15 | ✔ | ✔ | — | ✔ ACEPTO 2026-11-27 (#17) |
| 024 F07.2 Rev. ubicaciones | ✔ 2026-11-27 | ✔ D-01..06=A | ✔ | ✔ 15/15 | ✔ | ✔ | ✔ | ✔ ACEPTO 2026-11-27 (#18) |
| 025 F06.2 Asistente | ✔ 2026-11-27 | ✔ D-01..10=A | ✔ | ✔ 17/17 | ✔ | ✔ | ✔ | ✔ ACEPTO 2026-11-27 (#19) |
| 026 F08.2 Interfaz gral. | ✔ 2026-11-28 | ✔ D-01/02=A, D-03=B | ✔ | ✔ 22/22 | ✔ | ✔ | — | ✔ ACEPTO 2026-11-28 (#24) |
| 027 F01.3 Quitar avatar | ✔ 2026-11-28 | ✔ D-01=400 | ✔ | ✔ 14/14 | ✔ | ✔ | — | ✔ ACEPTO 2026-11-28 (#25, #26) |
| 028 F08.3 Formularios dir. | ✔ 2026-11-28 | ✔ D-01..05 | ✔ | ✔ 20/20 | ✔ | ✔ | — | ✔ ACEPTO 2026-11-28 (#27) |
| 029 F09.0 BD producción | ✔ 2026-11-29 | ✔ D-01..08 (6 SQL aprobados) | ✔ 2026-11-29 | ✔ 13/13 | — | ✔ Etapa 2A+2B | — | ✔ ACEPTO 2026-11-29 (#30) |
| 034 Importación directa | ✔ 034a+034b | ✔ D-01..04 | ✔ 034a+034b | 27/29 (prod. pend.) | — | ✔ 034a+034b | — | 034a ACEPTADO · 034b en PR/CI |
| 035 FarmaIA fichas | ✔ 2026-12-08 | ✔ D-01..04=A, D-05=B | ✔ 2026-12-08 | 23/24 (acept. y prod. pend.) | — | ✔ Etapa 2 (0 SQL) | — | PR/CI en curso (prod. pend.) |
| 036 Venta fraccionada | ✔ 036a rev.2 | ✔ D-01..05=A | ✔ 036a rev.2 | 38/38 (`036b`+`036c`+`T036` ✔) | — | ✔ `036b` (#53) + `036c` (#54) | — | ✔ ACEPTADO 2026-12-09 (prod. pend.) |
| 037 Rediseño frontend | ✔ 037a borrador | ⏳ D-01..05 | ✔ 037a borrador | 0/48 (6 fases, pend. aprob.) | — | — | — | Pendiente aprobación `037a` |

## Estado de las funcionalidades
| Fase | Estado |
|---|---|
| F00–F05, F06, F07 | Tareas técnicas completas; F07 con aceptación humana registrada (2026-11-18). |
| F06.1 | 45/47 (T030, T044 pendientes; sin fuente clínica con revisor). **No aceptada.** Burbuja de chat integrada (#12); Gemini apagado (MOCK). |
| F08 (spec 011) | 32/32 técnicas; **SUPERSEDIDA por F08.1 (#7), F08.2 (#24) y F08.3 (#27)** (cierre aprobado por Andre el 2026-11-28; no aceptada por separado). |
| F02.5 | **ACEPTADO CON OBSERVACIONES** (PR #20, `b0557d5`, alcance TEST/DEMO). T046, T057 y T063 marcadas. F025-RF23 aplazada al paso 3; filas excluidas en importación pasan a la spec 020. |
| F02.1 | **Aceptada** (PR #4, enmienda PR #11, alcance TEST/DEMO). |
| F01.1 | **Aceptada** (PR #5; mejora usuario visible PR #14, alcance TEST/DEMO). |
| F04.1 | **Aceptada** (PR #6, alcance TEST/DEMO). |
| F08.1 | **Aceptada** (PR #7; fix CI PR #23, alcance TEST/DEMO). |
| F01.2 | **Aceptada** (PR #8, alcance TEST/DEMO). |
| Revisión integrada (018) | **Aceptada** (PR #9, alcance TEST/DEMO). Omisiones actualizadas el 2026-11-28. |
| CI GitHub Actions (019) | **Aceptado** (PR #10; cobertura PR #21). Pendiente activar protección de rama (D-03). |
| F07.1 | **Aceptada** (PR #15, alcance TEST/DEMO). |
| F03.1 | **Aceptada con observaciones** (PR #16; observación de búsqueda con texto completo resuelta en F03.2). |
| F03.2 | **Aceptada** (PR #17, v2 optimizada, alcance TEST/DEMO). |
| F07.2 | **Aceptada** (PR #18, alcance TEST/DEMO). |
| F06.2 | **Aceptada** (PR #19, MOCK, alcance TEST/DEMO). |
| Sprint 2 (IS-488) | **Integrado** (PR #21, #22: cobertura 57,78 %, Swagger UI, Postman 48/48, k6 y documento de entrega). |
| F08.2 | **Aceptada** (PR #24, solo frontend, alcance TEST/DEMO). |
| F01.3 | **Aceptada** (PR #25 y cierre docs PR #26; `f01/017` aplicada en la DEMO). |
| F08.3 | **Aceptada** (PR #27, solo frontend, alcance TEST/DEMO). |
| F09 (AWS), F10 | Fuera de alcance hasta los pasos 7–9 del plan hacia el despliegue. F09 solo manual con autorización por recurso. |

## Git
- **`main` actualizado:** `689c2a2` (`Merge pull request #27 from andredc7694/feat/f083-formularios-direccion`), sincronizado con `origin/main`.
- **PRs integrados en `main`:** #2 a #27 (PR #1 `feat/f02-catalogo-inventario` quedó histórico/abierto).
- **Rama actual de trabajo:** `chore/higiene-pre-f09` desde `main` `689c2a2`, trabajada exclusivamente en `.cache/wt-chore-higiene-pre-f09`.
- **Reglas vigentes:** nunca force push, nunca secretos, nunca editar la carpeta principal (sirve la DEMO 3000/5173); PR y merge a `main` solo con confirmación de Andre.

## Nota de entorno
- Desde Git Bash, `vitest` puede fallar («reading 'config'») por la letra de unidad `c:` vs `C:`. Ejecutar pruebas desde PowerShell.
- **`gh` (GitHub CLI) sí está instalado** (`gh 2.105.0`) con sesión activa (`andredc7694`, protocolo HTTPS).
- Todo trabajo en ramas se realiza en worktrees bajo `.cache/wt-<rama>`; antes de retirar un worktree con uniones a `node_modules`, retirar primero solo esas uniones.

---

## Historial de decisiones y avances (histórico, 2026-11-23 a 2026-11-28)
> Registro cronológico histórico conservado sin borrados. Para el estado vigente, consultar las secciones superiores.

### Decisiones menores tomadas por Claude (para revisión de Andre)
- 2026-11-23 · F01.1 lote 5: el administrador general **sin** factor activo recibe sesión normal para poder enrolarse; `/platform/**` queda cerrado en la base de datos hasta verificar el código. (Reversible; alternativa: sesión restringida a «enrolar».)
- 2026-11-23 · F01.1 lote 5: la prueba heredada `bootstrap-authorization.rls.test.ts` se ajustó para que sus sesiones de administrador nazcan con segundo factor verificado.
- 2026-11-23 · F01.1 lote 4: reemisión de clave temporal solo para cuentas con alias creadas por esa farmacia; el límite de intentos por IP se comparte tras una misma IP (NAT), aceptable en TEST.
- 2026-11-23 · F01.1 lote 6: el perfil usa funciones definer con el rol de autenticación y deriva siempre al usuario de la sesión; cambiar el correo no cierra otras sesiones (cambiar la clave sí).
- 2026-11-23 · F01.1 lote 7: se añadió auditoría `ELEVATION_DENIED` a las denegaciones de gestión de personal (la matriz de seguridad la pedía); se retiró el 429 de `POST …/staff` del contrato (no implementado, ver convergence.md).
- 2026-11-24 · F04.1: Andre aprobó la spec sin elegir A/B/C; apliqué mis recomendaciones D-01=A (sin horario semanal), D-02=A (CSV sin datos del cliente), D-03=A (sondeo 30 s). Revisables.
- 2026-11-24 · F04.1: cierre técnico (T001–T018). Regresión F01–F05 verde salvo `f05:rls` no reejecutado; E2E 4/4; DEMO local encendida en http://127.0.0.1:5173/reservations; esperando aceptación.
- 2026-11-24 · F04.1 ACEPTADA por Andre («acepto»); DEMO apagada y fixture eliminado; PR a main.
- 2026-11-24 · F04.1 integrada en main (PR #6, merge commit). Rama activa feat/f081-experiencia-integrada; spec 016 en borrador (MEJ-011 y sugerencias 3/4/11 fuera por F02.5 sin aceptar y datos/licencias).
- 2026-11-24 · F08.1: Andre aprobó la spec sin elegir A/B/C; apliqué D-01..D-04 = A (alcance por lotes sin MEJ-011; sugerencias 3/4/11 diferidas; tema en perfil o navegador; mapa F07 con punto a mano). Revisables.
- 2026-11-24 · F08.1 cierre técnico (T001–T021): regresión F01–F05/F06.1/frontend 208/208 verde (detalle en `specs/016-f081-experiencia-integrada/evidence.md`), E2E 7/7; `f05:rls` no reejecutado. Contrato del resumen de inventario corregido a 404. Andre decidió H-1 = A como incremento aparte (después de F08.1, SDD completo); mientras tanto rige C (trabajadores sin cifras, mensaje honesto en pantalla). Decisión menor: «Importar» e «Inventario» comparten vista filtrada por capacidades.
- 2026-11-24 · F08.1 ACEPTADA por Andre («acepto»); DEMO apagada, fixture eliminado, contenedores detenidos; PR a main.
- 2026-11-24 · F01.2 (spec 017) en borrador, rama feat/f012-delegacion-trabajadores; espera aprobación de Andre.
- 2026-11-24 · F01.2: spec, plan y tasks aprobados; implementación T001–T011 verificada (evidence.md): regresión verde, matriz RLS trabajador +6, E2E 7/7. DEMO encendida, espera aceptación.
- 2026-11-24 · F01.2 ACEPTADA por Andre («acepto»); DEMO apagada, fixture eliminado; PR a main.
- 2026-11-24 · Orden 6 del roadmap (revisión integrada TEST/DEMO): spec 018 en borrador, rama feat/integral-revision-test-demo; espera aprobación.
- 2026-11-24 · Revisión integrada (spec 018): T001–T011 verificadas (regresión, E2E cruzado, axe, k6, matrices MEJ 19/19 y rúbrica 16/16 sin puntajes, omisiones); 1 hallazgo serio de accesibilidad corregido; DEMO integrada encendida, espera aceptación de Andre.
- 2026-11-25 · Revisión integrada: decisiones menores — se aplicaron migraciones pendientes a fixtures TEST persistentes marcadas (F01 demo, F02, F03, F04, F07), se refrescaron sesiones F07, se ajustaron selectores de E2E heredados por cambios de F04.1/F08.1, y la carga F04 usó la prueba AC05 en el clúster F025 (el script original apuntaba a la base persistente). Omisiones en `specs/018-revision-integrada-test-demo/omissions.md`.
- 2026-11-25 · Revisión integrada (spec 018) ACEPTADA por Andre («ACEPTO»); DEMO apagada, fixture eliminado; PR a main.
- 2026-11-25 · CI GitHub Actions (spec 019): spec en borrador, rama feat/ci-github-actions; espera aprobación de Andre.

## Recordatorios y pendientes (2026-11-25)
**Aceptados e integrados en `main`:** F02.1, F01.1, F04.1, F08.1, F01.2 y la revisión integrada TEST/DEMO (PR #4–#9). F02.5 sigue **sin aceptar**.
1. **SEC-EXC-DEV-2026-001 vence el 2026-12-17.** Propuesta (sin aplicar) en `docs/evidencias/integration/security-exception-review-proposal.md`: hoy `npm audit` da 0 vulnerabilidades; recomendación A = cerrarla tras confirmar el aviso oficial.
2. **Pendientes de `specs/018-revision-integrada-test-demo/omissions.md`:** MEJ-011 (asistente de solicitud), sugerencias 3, 4 y 11, resto de MEJ-002 fuera de la importación, E2E heredado `f04` (fixture persistente con 404) y F06.1 T030/T044. Opciones de prioridad en el mensaje de entrega.
3. **F02.5:** T046 aceptada el 2026-11-25; quedan T057 y T063, verificaciones humanas (guía en `specs/012-f025-incorporacion-farmacias/closure-guide.md`). **Bloqueo técnico:** la protección de hashes del SQL aprobado falla al arrancar la DEMO (CRLF de Windows y `012_public_pharmacy_projection.sql` no coincide con el hash aprobado). F025-RF23 (suspensión de farmacias) sigue aplazada.
4. **No iniciar** F09 (AWS), DNS/CDN ni recursos de pago sin autorización expresa de Andre.
5. **CI GitHub Actions:** aceptado e integrado (PR #10); pendiente la propuesta de protección de rama.
- 2026-11-25 · CI GitHub Actions (spec 019): spec aprobada (D-01..D-04 = A); plan, research y tasks (11) creados, esperan aprobación.
- 2026-11-25 · Andre eligió prioridad P1 (primero F02.5; excepción SEC-EXC-DEV-2026-001 en paralelo). La propuesta de la excepción se conserva SIN aplicar; la decide Andre antes del 2026-12-17.
- 2026-11-25 · CI GitHub Actions (spec 019): implementado T001–T010; 2 jobs verdes (static-unit y postgres-rls F01/F02/F03), prueba negativa en rojo, 1 hallazgo real de portabilidad corregido (bootstrap.mjs). Espera aceptación de Andre (T011).
- 2026-11-25 · CI GitHub Actions (spec 019) ACEPTADO por Andre («ACEPTO»); PR a main. Pendiente propuesta D-03 (protección de rama).
- 2026-11-25 · F02.5: hash de 012 actualizado con permiso de Andre tras comprobar equivalencia con la versión instalada (manual y técnica; sin diferencias de permisos/RLS/grants); comparación normaliza CRLF; .gitattributes *.sql eol=lf. DEMO de F02.5 encendida en http://127.0.0.1:5173/ esperando T046, T057, T063 de Andre (no marcadas).
- 2026-11-25 · F02.5 T046 NO APROBADA por Andre: farma.xlsx (3 hojas) da error genérico y no propone hoja/encabezado/mapeo (F021-FR-001–004, SC-001, MEJ-002). Diagnóstico entregado; corrección sin iniciar, espera aprobación. T057/T063 sin marcar.
- 2026-11-25 · Enmienda F02.1 (importación en un paso + detector por contenido) implementada y probada (T039–T043). F02.5 T046 pendiente de que Andre la repita; T057/T063 sin marcar. Nota: archivo del usuario con 1 hoja; catálogo sin laboratorio genera duplicados.
- 2026-11-25 · Enmienda F02.1: avisos agrupados (T045) y catálogo de la DEMO cargado desde el archivo ficticio de Andre solo en TEST (517 productos; tarea T047 de F02.1). Spec 020 (identidad con laboratorio/marca y propuesta de productos) en preparación. F02.5 T046/T057/T063 sin marcar.
- 2026-11-25 · Spec 020: Andre aprobó las 22 tasks (sin implementar todavía). Integración de la enmienda F02.1: opción A (PR de `feat/f025-cierre-verificacion` solo con ajustes de pantalla hechos, veredicto de T046 y PR MERGEABLE/CLEAN con CI en verde).
- 2026-11-25 · Enmienda F02.1, pantallas del panel (T048–T052) implementadas y probadas en `feat/f025-cierre-verificacion`: inventario con nombres, importar en un paso, historial claro y movimientos. Regresión verde (detalle en evidence.md). Decisiones menores revisables: «Stock bajo» = 1 a 5 disponibles; Historial con vistas «Atendidas / Importaciones / Movimientos»; no se guarda el nombre del archivo.
- **F02.5 sigue SIN ACEPTAR:** T046 (veredicto pendiente), T057 y T063 pendientes; F025-RF23 aplazada. Integrar esta rama en `main` no la acepta.
- 2026-11-25 · Enmienda F02.1 (FR-026–029, T053–T056): exclusión explícita de duplicadas/pendientes e historial detallado, sin migración ni cambios de RLS/permisos; probado con el archivo ficticio original (517 importadas, 583 excluidas; 582 de ellas con precio o stock distinto). DEMO lista para repetir T046. Nombre de archivo: no se guarda (A). F02.5 sigue SIN ACEPTAR: T046, T057, T063.
- 2026-11-25 · Búsqueda pública vacía (F021-SC-006): causa = catálogo TEST sin principio activo (script de carga); corregido y verificado en la DEMO sin cambiar contratos, reglas F03, RLS ni permisos.
- 2026-11-25 · Menú por rol y «Farmacias cercanas» fuera de los menús (enmienda F08.1): **MEJ-003 parcial, MEJ-007 paso inicial; ninguna completa**. Integración de búsqueda, precios y cercanía pendiente (F08.1/F03).
- 2026-11-25 · T046: veredicto pendiente. Sin autorización para PR/fusión a main ni para implementar la spec 020. F02.5 sigue SIN ACEPTAR (T046, T057, T063).

## Cambios pedidos por Andre pendientes de su orden (no empezar sin ella)
- 2026-11-25 · (Detectado por Claude, por decidir) Spec 020: al aprobar un producto nuevo debe exigirse su principio activo; si no, no aparece en la búsqueda pública.
- 2026-11-25 · (Por confirmar con Andre) Dos mensajes anteriores sobre el menú que no llegaron a la conversación: contrastar con la tabla de la enmienda F08.1.
- 2026-11-25 · **Lote «asistente y filtros» (pedido por Andre; va después de integrar `feat/f025-cierre-verificacion`, en rama propia desde `main`; enmienda F06.1/F08.1; partes de MEJ-009 y MEJ-010, sin declararlas completas). Sin empezar.**
  1. Quitar «FarmaFind AI» del menú y «Asistente» del pie; el asistente queda solo como burbuja; la ruta antigua redirige a la búsqueda.
  2. Burbuja: chat (usuario a la derecha, asistente a la izquierda), encabezado con icono, bienvenida con preguntas sugeridas (comparar precios, farmacia cercana, qué información da), aviso de salud una sola vez y fijo abajo, «Minimizar» como icono, desplazamiento al último mensaje, indicador «escribiendo», buen aspecto en celular, tema claro/oscuro y accesibilidad (foco, lector de pantalla).
  3. Enter envía y Shift+Enter salta de línea en computadora; en táctil Enter salta de línea y se envía con el botón; respetar composición IME.
  4. Intenciones sin IA externa (MOCK, US$0, Gemini apagado): saludo, qué información muestra (nombre, concentración, presentación, precio referencial, farmacias, disponibilidad referencial), comparar precios solo con ofertas públicas F03, farmacias cercanas, sin ofertas; rechazo clínico amable que sugiera al químico farmacéutico; nunca stock privado ni datos de otra farmacia. Verificar con «Aciclovir», «Paracetamol» y «hola».
  5. Buscar medicamentos → «Filtros de precio y orden»: quitar el cuadro gris suelto sobre «Recordar estos filtros».
  - Condiciones: no tocar RLS, permisos ni límites de F06; pruebas de navegador (Enter, Shift+Enter, burbuja, menú) y regresión aplicable; no marcar T057 ni T063.
- 2026-11-25 · **T046 ACEPTADA por Andre** (salvedad: 583 filas excluidas pendientes hasta la spec 020). Autorizada la integración de `feat/f025-cierre-verificacion` a `main`; después, lote del asistente y luego spec 020, sin alterar datos ni esquema de la DEMO F02.5 (base TEST separada).
- **F02.5 SIGUE SIN ACEPTAR:** T057 y T063 pendientes (solo Andre); F025-RF23 aplazada. Integrar la rama en `main` no la acepta.
- 2026-11-25 · F02.2 (spec 020): identidad con laboratorio/marca y propuestas de productos; spec en borrador en feat/f022-identidad-producto-catalogo; espera aprobación (D-01..D-05). Depende de integrar la enmienda F02.1.
- 2026-11-25 · F02.2 (spec 020): spec APROBADA por Andre (D-01..D-05 = A; lote con revisión de muestra); plan, research, data-model, contrato y quickstart creados; espera aprobación del plan. Implementación tras integrar la enmienda F02.1.
- 2026-11-25 · F02.2 (spec 020): plan APROBADO por Andre; tasks (22) creadas, esperan aprobación. f025/016 = A (por defecto).
- 2026-11-25 · F02.2 (spec 020): TASKS APROBADAS por Andre (22). Sin implementar: espera la integración de la enmienda F02.1.
- 2026-11-26 · Spec 020, T001: enmienda F02.1 confirmada en main (PR #11, f270bbf) y rama actualizada.
- 2026-11-26 · PR #11 fusionado en main (`f270bbf`); F02.5 sigue SIN ACEPTAR (T057, T063).
- 2026-11-26 · Lote del asistente virtual implementado y probado en `feat/f061-asistente-burbuja` (enmienda F06.1/F08.1; partes de MEJ-009 y MEJ-010, sin declararlas completas). **Pendiente de revisión y aceptación de Andre; sin PR.**
- 2026-11-26 · Spec 020: autorizada su implementación después del lote. Aviso a Andre: las bases TEST son separadas, pero las pruebas de base de datos y navegador usan el mismo puerto que la DEMO F02.5; hay que apagarla mientras corren.
- 2026-11-26 · **Lote del asistente virtual ACEPTADO por Andre** (probado en su DEMO); autorizada su integración a `main`. F02.5 sigue SIN ACEPTAR (T057, T063).
- 2026-11-26 · Spec 020: Andre elige la opción A. Se continúa solo cuando termine T057 y T063 o avise de un rato sin usar la DEMO; mientras tanto no apagarla ni modificarla.
- 2026-11-26 · Regla de Andre: las próximas correcciones se registran como pendientes con fecha, cada una por separado; no se empiezan sin su orden y cada una aprobada va en su propia rama.
- 2026-11-26 · **Hallazgo:** los propietarios activados por F02.5 no reciben `membership.manage` (no ven «Personal»). Andre ordena corregirlo como enmienda F025-FR-029 en `fix/f025-propietario-gestiona-personal`, antes de T057. Plan y borrador SQL `f025/016` (sin ejecutar) **pendientes de su aprobación**; requiere una política RLS de alta nueva, limitada a esa capacidad (aviso dado).
- 2026-11-26 · Observación pendiente, sin orden: HUAMANFAR tampoco tiene `pharmacy.profile.read/write` (la 014; probablemente se activó antes).
- 2026-11-26 · F025-FR-029: Andre aprueba el SQL 016 en lo esencial y pide ampliar la reparación a `pharmacy.profile.read/write`. Ampliación hecha (sin políticas nuevas); hash final `2667F615…27AE` registrado. Pruebas TEST en verde (SQL, navegador, F01.1, spec 017). **Pendiente: aprobación del bloque ampliado; después, aplicar a la DEMO (T069).** No aplicada a la DEMO.
- 2026-11-26 · F025-FR-029: **Andre aprueba el bloque ampliado del SQL 016** (`9d978c2`, hash `2667F615…27AE`). Autoriza aplicarlo a su DEMO y la integración a main. **F02.5 sigue SIN ACEPTAR** (T057 y T063 sin marcar).
- 2026-11-26 · Mejora de «Personal» aprobada por Andre (usuario para entrar visible y aviso de nombre parecido a usuario) en `feat/f011-personal-usuario-visible`; solo frontend. Pendiente de su revisión en la DEMO.
- 2026-11-26 · Forma de trabajo reiterada por Andre: cada corrección se registra como pendiente con fecha y no se empieza sin su orden; cada cambio aprobado va en su rama, con PR y fusión solo si está MERGEABLE y CLEAN, con CI en verde, sin secretos y con la regresión aplicable aprobada.
- 2026-11-26 · **Mejora «usuario visible» de Personal ACEPTADA por Andre**; autorizada su integración a `main`. F02.5 sigue SIN ACEPTAR (T057 y T063 sin marcar); spec 020 en opción A.
- 2026-11-26 · **Pedido de Andre:** incremento nuevo «Mi farmacia: datos, ubicación y horario» (F07.1, parte de MEJ-006 y RF21; MEJ-006 no completa). Incluye pestaña «Mi farmacia», revisión de ubicaciones y direcciones por el administrador de plataforma, `GEO_LOCATION_PROPOSE` para propietarios nuevos y reparados (SQL a revisar antes), horario P2 y acceso visible a «Mi perfil».
- 2026-11-26 · F07.1 en `feat/f071-mi-farmacia`, `specs/021-f071-mi-farmacia/spec.md` (*specify*). **Pendiente de aprobación de Andre** y de las decisiones D-01 a D-05. No se toca la DEMO ni lo aprobado de F07. F02.5 sigue SIN ACEPTAR (T057 y T063 sin marcar); spec 020 en opción A.
- 2026-11-26 · F07.1: **spec aprobada por Andre** («apruebo»). D-01 a D-05 y T057 con la opción A recomendada, pendientes de confirmar. Plan, research, data-model, contrato y quickstart listos; borrador SQL `f025/017` (permiso GEO_LOCATION_PROPOSE, hash `CC87C988…1B9A`) sin registrar ni ejecutar. **Pendiente: aprobación del plan y del SQL.** Los SQL de F07 (`f07/007`, `f07/008`) se escribirán tras esa aprobación porque F07 aplica su carpeta sola.
- 2026-11-26 · F07.1: **plan y SQL `f025/017` aprobados por Andre**; D-01 a D-05 y T057 confirmadas en A. Hash de la 017 registrado en `migrate-f025.ts` (ninguna migración ni hash aprobado editado). `tasks.md` generado: **pendiente de su aprobación**. El SQL de `f07/007` y `f07/008` se mostrará completo antes de escribirlo en migraciones.
- 2026-11-26 · T057 (opción A): Andre hace ahora el recorrido de cinco farmacias **sin el mapa**; registrada la omisión conocida «ubicación en mapa pendiente de F07.1». Mientras tanto: no apagar, reiniciar ni modificar su DEMO ni usar sus puertos. Spec 020 usará `f025/018`.
- 2026-11-26 · F07.1: **tasks aprobadas** por Andre. T001–T002 hechas: SQL `f07/007` y `f07/008` en `specs/021-f071-mi-farmacia/sql-review/` con matriz de pruebas, **sin ejecutar, pendiente de su revisión (T003)**. Aviso: dos políticas nuevas de solo lectura en tablas F01 para el rol interno `f071_policy`; ninguna política de F07 ni restricción de F025 tocada.
- 2026-11-26 · F07.1: **SQL `f07/007` y `f07/008` aprobados por Andre**; T003 hecha. Se ejecutan solo en bases TEST efímeras y marcadas, nunca en `farmafind_f01_test`. Lista cerrada de migraciones F07 con hashes para 007 y 008. El administrador de la DEMO tiene `ADMINISTRADOR_PLATAFORMA`. Siguiente: servidor y pantalla sin puertos (T004–T011). T018 (concesión en la DEMO) pendiente de autorización expresa.
- 2026-11-26 · F07.1: T004–T011 hechas sin usar los puertos de la DEMO. Servidor: revisión de plataforma, estado e historial, límites del Perú y horario. Pantalla: «Mi farmacia», «Revisar ubicaciones», horario público y `/mi-perfil`. Pruebas: backend geolocalización 45, frontend 246/246, `check` y build correctos. Corregido un `check` fallido que se había anotado como correcto (regla de Redis y contratos). **Pendiente: T012–T016 con base de datos y navegador, después de T057**; T018 (concesión en la DEMO) espera autorización expresa.
- 2026-11-26 · F07.1: **copia temporal de revisión visual** autorizada por Andre en http://localhost:5174 (API 127.0.0.1:3001), rama feat/f071-mi-farmacia, con una base TEST efímera nueva (farmafind_f01_test_0627f4917a55) en el servidor 55431 y datos ficticios (dueño, farmacia aprobada y administrador con revisión de ubicaciones). Sin Redis compartido (la copia apunta a un Redis inexistente), sin tocar la DEMO (3000/5173), su base ni farmafind_f01_test. Configuración temporal solo en .cache (fuera de git). No demuestra nada de HUAMANFAR. Al terminar Andre: apagar la copia y borrar solo su base efímera y sus dos roles de conexión.
- 2026-11-26 · **Pedido de Andre (pendiente, sin empezar):** mejora del formulario «Proponer dirección y ubicación» de F07.1: «Buscar en el mapa» con Nominatim (OSM) a través del servidor, búsqueda inversa al mover el marcador, respaldo con lista interna de ciudades del Perú, fuente automática, evidencia opcional, coordenadas en «avanzado», orden visual, interruptor para apagar el servicio y pruebas simuladas. **Detenido:** el plan aprobado de F07 y la spec aprobada de F07.1 excluyen expresamente la geocodificación externa; la Constitution no lo prohíbe. Requiere enmienda aprobada por Andre antes de programar. No exige cambiar los SQL 007 ni 008.
- 2026-11-26 · F07.1: **enmienda «sugerencia de dirección y ubicación» aprobada por Andre (A)**: F071-FR-013 a FR-016 y T020 a T025 registrados; decisión R-06 (Nominatim gratuito, solo este formulario, interruptor apagado por defecto fuera de TEST/DEMO, revisión en F09). En implementación.
- 2026-11-26 · F07.1 enmienda: T020–T023 y T025 hechas (sugerencia de dirección con Nominatim solo en el formulario, límite 1/s, caché, interruptor; respaldo de ciudades; formulario ordenado; burbuja como icono en pantallas estrechas). Pruebas simuladas: backend 55, frontend 253, `check` y build correctos. En la copia temporal para la revisión de Andre (T024). DEMO y su Redis intactos.
- 2026-11-26 · **Mejora pendiente (para después de T063; no se toca F02.5 mientras está en aceptación):** «Usar la misma ayuda de dirección y mapa en el formulario de registro de farmacia». Hoy «Registrar mi farmacia» pide la dirección solo como texto (dirección, departamento, provincia y distrito), sin punto en el mapa. Sin empezar hasta orden de Andre.
- 2026-11-26 · F07.1: **T024 conforme por Andre** (formulario de dirección y ubicación revisado en la copia temporal).
- 2026-11-26 · **Pedido de Andre:** historial de decisiones en «Revisar ubicaciones» (filtro y paginación) y formulario de decisión ordenado. Requiere las políticas nuevas `f07/009` (borrador fuera de migraciones, hash `21B8A3F6…45BF`) y la enmienda F071-FR-017/018 con D-06: **propuesta presentada, pendiente de aprobación**. Sin código del historial todavía.
- 2026-11-26 · Mejora pendiente ampliada (después de T063, sin empezar): además de la ayuda de dirección y mapa en el registro, que «Mi farmacia» traiga llenos el departamento, la provincia, el distrito y la dirección del registro y centre el mapa en ese distrito.
- 2026-11-26 · Pendiente de investigar (no bloquea): una corrida del frontend reportó 52 archivos y 250 pruebas, sin fallos, en lugar de 53/253; al repetirla dio 53/253.
- 2026-11-26 · F07.1: **enmienda del historial aprobada por Andre** (FR-017/018, D-06 A, SQL `f07/009`). T026–T027 hechas: 009 copiada sin cambios y registrada con su hash. En implementación (T028–T031).
- 2026-11-26 · F07.1: **historial de «Revisar ubicaciones» (enmienda D-06 A y SQL 009 aprobados)** T026–T031 hechas.
  - Pruebas: backend geolocalización 59 en verde y 15 omitidas; frontend 256/256; `check` correcto.
  - Matriz H1 a H8: 18/18 en la base efímera de la copia, con transacción revertida.
  - Se ve en la copia (5174) con datos ficticios.
  - Docker Desktop se había detenido. Con permiso de Andre se encendieron solo los contenedores f025-postgres y f03-search-redis, sin reiniciar la DEMO.
  - Sin PR.
  - Pendientes: T012–T019 tras T057; apagar la copia cuando Andre lo diga; corrida del frontend por investigar. T057 y T063 sin marcar, F02.5 sin aceptar y spec 020 en opción A.
- 2026-11-26 · F07.1: Andre dio por bueno el historial. Se ajustó el estilo de «Revisar ubicaciones» (margen y botones del filtro), comprobado en la copia.
  - DEMO revisada en solo lectura: los datos están intactos. HUAMANFAR tiene 518 productos de inventario y la búsqueda pública funciona.
  - **Copia temporal apagada.** Se borraron solo su base efímera y sus dos roles.
  - El resto de F07.1 (T012–T019, la autorización de T018, el reinicio final y la comprobación de HUAMANFAR) espera a que Andre termine T057.
  - Sin PR. T057 y T063 sin marcar, F02.5 sin aceptar y spec 020 en opción A.
- 2026-11-26 · Andre da por conforme el ajuste visual y el cierre de la copia. Confirma que la tercera propuesta aprobada en la copia («esta bien la direccion») la aprobó él durante su revisión.
- 2026-11-26 · **Corrección pendiente (sin empezar, espera orden de Andre):** revisar el margen de «Revisar solicitudes» (`/admin/farmacias/solicitudes`) y «Mi perfil» (`/mi-perfil`) para que tengan el mismo estilo que «Revisar ubicaciones». Irá en su propia rama cuando se apruebe.
- 2026-11-26 · Andre todavía no hará T057; antes enviará más correcciones del sistema. Cada corrección se registra como pendiente al llegar y solo se trabaja lo que él ordene. No tocar la DEMO ni sus puertos sin avisar. T057 y T063 sin marcar, F02.5 sin aceptar y spec 020 en opción A.
- 2026-11-26 · **Cambio de plan de Andre:** pospone T057 y autoriza usar su DEMO para terminar F07.1. Antes de apagarla o reiniciarla hay que avisarle, y T018 solo se ejecuta con su autorización después de que vea el comando.
  - T012–T017 hechas en bases efímeras del clúster F02.5, ya borradas:
    - 017: 51/51.
    - Matriz RLS: 46/46.
    - E2E: 11/11, sin servicios externos.
    - Regresión del CI en verde; F07 con base de datos: 23 correctas; suites aplicables de F02.5 correctas.
    - Revisión de seguridad de las migraciones correcta.
  - Foto «antes» de la DEMO, en solo lectura: HUAMANFAR con 518 de inventario, 4 importaciones, 0 reservas, 4 usuarios y 2 membresías; el dueño tiene 12 capacidades, sin GEO_LOCATION_PROPOSE.
  - **Pendiente:** autorización de Andre para el reinicio y para T018; después, la aceptación (T019) y el PR.
  - La corrección de márgenes sigue pendiente y fuera de este PR. T057 y T063 sin marcar, F02.5 sin aceptar, spec 020 en opción A.
- 2026-11-26 · F07.1 **T018 hecha** con la autorización de Andre:
  - Copia de seguridad previa: `.cache/f025-docker/backups/…antes-f071_20261126.dump`, de 594 522 bytes.
  - Reinicio con f07/007–009 y f025/017 solo en las bases TEST marcadas.
  - Concesión de revisión ACTIVA para el revisor de la DEMO.
  - HUAMANFAR intacto: 518 de inventario, 4 usuarios y 2 membresías. Su dueño tiene ahora GEO_LOCATION_PROPOSE.
  - `farmafind_f01_test` no se tocó.
  - La carpeta principal está separada de la rama en `a7c5f01` y sirve la DEMO.
  - **Pendiente:** aceptación de Andre (T019) y, después, el PR.
- 2026-11-26 · **F07.1 ACEPTADA por Andre** (T019), tras probarla en su DEMO con HUAMANFAR y el revisor. Registrada en `acceptance.md` y en `approval.md`. Siguiente paso: PR y merge a main con las condiciones de siempre.
- 2026-11-26 · **Pendientes registrados, sin empezar (solo con orden de Andre):**
  - Márgenes de «Revisar solicitudes» y «Mi perfil».
  - Ayuda de dirección y mapa en el registro de farmacia, y que «Mi farmacia» traiga llenos el departamento, la provincia, el distrito y la dirección (después de T063).
  - Investigar la corrida del frontend que dio 52 archivos y 250 pruebas.
  - Andre enviará más mejoras: registrarlas como pendientes al llegar.
  - T057 y T063 sin marcar, F02.5 sin aceptar y spec 020 en opción A.
- 2026-11-26 · **F07.1 integrada en main:** PR #15, merge commit `264469c`, con CI en verde, MERGEABLE y CLEAN, sin secretos y con la rama conservada. La carpeta principal quedó en `main` actualizado; la DEMO no se reinició porque solo cambiaron documentos.
- 2026-11-26 · Andre confirma el merge de F07.1. **Nuevo incremento F03.1, «Búsqueda simplificada y mapa interactivo»** (MEJ-007/008), en la rama `feat/f031-busqueda-mapa` (desde `264469c`), con la spec `specs/022-f031-busqueda-mapa/`. Fase *specify*: **pendiente de su aprobación**; no se programa antes.
- 2026-11-26 · F03.1: **spec aprobada por Andre** con D-01 a D-08 en A.
  - Condiciones: `farmacia.ubicacion` solo para farmacias verificadas y `null` en el resto; contrato y validador de la caché actualizados; prueba de que las entradas viejas de la caché se descartan.
  - Siguiente: plan y tasks para su aprobación.
- 2026-11-26 · F03.1: plan, research, data-model, contrato enmendado (`specs/022/contracts`, 0.2.0; la 004 no se toca), quickstart y tasks (T001–T018) listos. **Pendiente de la aprobación de Andre** antes de programar.
- 2026-11-26 · F03.1: **plan y tasks aprobados por Andre**. Empieza la implementación (T001 en adelante).
- 2026-11-26 · F03.1: T001–T011 hechas.
  - Servidor: `farmacia.ubicacion` y caché.
  - Pantalla: buscador simplificado, «¿Dónde buscas?», tarjetas, mapa conectado y estilos.
  - Pruebas: frontend 266/266, búsqueda backend 36, `check` y build correctos.
  - Siguiente: T012–T016 (base efímera, copia 3001/5174, E2E y regresión).
- 2026-11-26 · F03.1: T012–T015 hechas.
  - Pruebas: base de datos 8/8, E2E en la copia 20/20 sin llamadas externas reales y regresión en verde.
  - El E2E destapó 3 fallos, ya corregidos: texto alternativo de los marcadores, contraste y lista de sugerencias.
  - La copia 3001/5174 está encendida para T016.
- 2026-11-26 · F03.1, revisión de Andre en la copia:
  - Hechos: filtro de lugares al escribir (sin tildes), mapa «Elegir el punto» centrado en Huamanga y casilla alineada. Frontend 271/271, `check` correcto.
  - **Enmienda E-01 propuesta** (16 distritos de Huamanga verificados con el ubigeo INEI, resto del Perú desactivado por configuración, sin duplicados; «Mi farmacia» no cambia). Pendiente de su aprobación.
- 2026-11-26 · F03.1: **E-01 aprobada (opción A) e implementada**: 16 distritos de Huamanga por defecto, el resto del Perú desactivado por configuración y sin duplicados. «Mi farmacia» no cambia.
  - Campo de lugar: lista completa al enfocar, filtro por cualquier parte sin tildes y aviso «No encontramos ese distrito».
  - Pruebas: frontend 277/277; E2E en la copia 20/20.
  - Consulta de Andre: el 0 de «paracetamol 500 mg tabletas x 10» se debe a que la búsqueda compara el texto completo con el nombre o el principio activo, y la sugerencia «presentación» de F08.1 propone ese texto largo. No se cambió; queda para decidir.
- 2026-11-26 · **F03.1 ACEPTADA CON OBSERVACIONES por Andre** (T018), registrada en `acceptance.md` y `approval.md`. Siguiente: PR y merge a `main` con las condiciones de siempre.
- 2026-11-26 · **Corrección pendiente PRIORITARIA, sin empezar:** la búsqueda debe encontrar resultados cuando el texto junta nombre, concentración y presentación (por ejemplo, «paracetamol 500 mg tabletas x 10»), y ninguna sugerencia del buscador debe llevar a una búsqueda vacía.
- 2026-11-26 · **Para F09, antes de cualquier despliegue real:**
  - revisar la configuración `geolocationTest` (también controla si la búsqueda entrega coordenadas);
  - revisar el alcance de lugares `VITE_SEARCH_PLACES_SCOPE` (por defecto `huamanga`);
  - revisar el uso de las imágenes de OpenStreetMap: términos, límites y proveedor para producción.
- 2026-11-26 · **Pendientes, sin empezar:**
  - Búsqueda con texto completo (prioritaria).
  - Márgenes de «Revisar solicitudes» y «Mi perfil».
  - Ayuda de dirección en el registro (después de T063).
  - Corrida de pruebas por investigar.
  - T057 y T063 sin marcar, F02.5 sin aceptar y spec 020 en opción A.
- 2026-11-26 · F03.1: copia temporal apagada.
  - Se borraron solo su base `farmafind_f01_test_6b49fe963285` y sus dos roles.
  - La DEMO, revisada en solo lectura, está idéntica a la foto tomada después de T018 (HUAMANFAR con 518 productos de inventario, 4 usuarios y 2 membresías), y su Redis responde.
- 2026-11-26 · **F03.1 integrada en main:** PR #16 con merge commit `288d72a`. Se cumplieron las condiciones: CI en verde, MERGEABLE, CLEAN, sin secretos y la rama conservada.
- 2026-11-26 · **DEMO actualizada a F03.1** con la autorización de Andre (opción A):
  - Copia previa `.cache/f025-docker/backups/farmafind_f01_test_d0570879cf41_antes-f031_20261126.dump`: 621 855 bytes y 59 tablas de datos.
  - La carpeta principal está en `main` `288d72a`. Se reinició con `demo-stop.ps1` y `demo-run.ps1`; no se aplicaron migraciones nuevas.
  - Verificaciones del arranque: verify-rls 46, application-commands 51 y F04 RLS 37/37.
  - 3000/health, 5173 y 5173/api/v1/auth/csrf responden 200.
  - Revisión en solo lectura, idéntica a la foto tomada después de T018: HUAMANFAR activa con 518 productos de inventario, 4 importaciones, 0 reservas, 4 usuarios y 2 membresías. El dueño tiene 13 capacidades, con GEO_LOCATION_PROPOSE. La concesión del revisor está ACTIVA.
  - La búsqueda devuelve `farmacia.ubicacion` (null mientras HUAMANFAR no esté verificada).
  - `farmafind_f01_test` no se tocó: su contenedor está apagado y en el clúster F02.5 no existe una base con ese nombre.
- 2026-11-26 · Con la autorización de Andre se borró la base de pruebas de T012 `farmafind_f01_test_c8f90caa7c42` y su usuario técnico `f07_test_runtime_c8f90caa7c42`. Antes se comprobó que tenía la marca TEST efímera, que no era la DEMO ni `farmafind_f01_test` y que no tenía conexiones abiertas.
- 2026-11-26 · Andre probó F03.1 en su DEMO: propuso y aprobó la ubicación de HUAMANFAR, que ya aparece en el mapa de la búsqueda. Todo conforme. En espera de su orden; no se empieza nada.
- 2026-11-27 · **F03.2 — Búsqueda con texto completo** (corrección prioritaria pedida por Andre). Rama `feat/f032-busqueda-texto-completo` creada desde `main` `288d72a`; spec en `specs/023-f032-busqueda-texto-completo/`.
  - Paso Spec Kit: **specify**. Spec redactada; espera la aprobación de Andre (decisiones D-01 a D-05). No se programa ni se aplica SQL antes.
  - Sin cambios en la DEMO, su base ni su Redis.
- 2026-11-27 · F03.2: **spec aprobada por Andre** (commit `e4c6116`, D-01 a D-05 en A). Condiciones en `approval.md` (SQL antes de aplicar; base de medición solo en el servidor de pruebas, sin puertos nuevos ni datos fuera de `.cache`, y borrada al terminar).
  - Agregado a su pedido F032-FR-013: ayuda «Escribe también el nombre del medicamento…» cuando solo se escribe presentación o concentración. No exige otra enmienda.
  - Paso Spec Kit: **plan y tasks** redactados con el SQL propuesto en `specs/023-f032-busqueda-texto-completo/sql/`; esperan aprobación. Nada aplicado.
  - Observación: la DEMO estaba apagada al revisar (contenedores detenidos hace ~14 h, sin intervención mía). No se encendió.
- 2026-11-27 · F03.2: **plan y tasks aprobados por Andre** (commit `6d90f9d`). SQL aprobado con correcciones: `concat_ws` en `hay_nombre`/`hay_todo` y mayúsculas con tilde en `translate`; más pruebas (sin presentación o concentración, «ÁCIDO»/«Ácido»/«acido» y palabras cortas). Borrador corregido (`1b2e100`) con nuevos SHA-256 en `approval.md`; espera su visto bueno antes de copiarse a `backend/migrations`.
  - Autoriza encender el contenedor de pruebas (T011) y la DEMO con `demo-run.ps1`, sin aplicar nada de F03.2 en su base.
- 2026-11-27 · **DEMO reencendida** con la autorización de Andre (estaba apagada; contenedores detenidos sin intervención):
  - Copia previa `.cache/f025-docker/backups/farmafind_f01_test_d0570879cf41_antes-arranque-f032_20261127.dump`: 621 855 bytes y 59 tablas de datos. Se encendió solo PostgreSQL para la copia y se volvió a dejar como estaba.
  - Se limpió el registro de procesos viejo con `demo-stop.ps1` (los dos procesos ya no existían; no se detuvo nada ajeno) y se arrancó con `demo-run.ps1`. Sin migraciones nuevas; verificaciones 46/46, 51 y F04 37/37; 3000, 5173 y csrf responden 200.
  - Revisión en solo lectura: idéntica a la foto posterior a F03.1 (518 productos de inventario, 4 importaciones, 0 reservas, 4 usuarios, 2 membresías). **Nada de F03.2 aplicado en su base.**
- 2026-11-27 · F03.2, backend (sin SQL copiado todavía):
  - `domain/search-terms.ts` (limpieza, palabras/tokens, singular, relleno, una letra fuera, falta de nombre); caso de uso con `coincidencia` (EXACTA/APROXIMADA/NINGUNA/FALTA_NOMBRE), solo exactos si existen, caché `v2`; repositorio y sugerencias con la función nueva.
  - Hallazgos en pruebas: «para» no puede descartarse como relleno si es la única palabra (comienzo de «paracetamol»); la sugerencia armaba «null» si faltaba una parte (corregido). En la base, concentración y presentación son `NOT NULL` (F02 002), así que un producto sin ellas no puede existir; `concat_ws` queda como protección.
  - Pruebas: `f032-full-text.test.ts` 20/20 (incluye «toda sugerencia lleva a ≥ 1 resultado» en memoria); backend completo 646 pasan, 2 fallos de entorno conocidos de F06.1.
- 2026-11-27 · F03.2: **visto bueno de Andre al SQL** (hashes `374AEED7…D922` y `C5F0D8F9…873B`, commit `1b2e100`). Copiado sin cambios a `backend/migrations` y registrado en las listas cerradas (`F07_APPROVED` y la nueva `F03_APPROVED`).
  - Base efímera: **sin errores** al aplicarlo; verificación con PostgreSQL real 35/35; base borrada; DEMO intacta y sin F03.2.
  - T001–T010 hechas (backend, contrato 0.3.0, pantalla). Pruebas: backend 645 pasan + 2 fallos de entorno conocidos (F06.1); frontend 282/282; `check` correcto.
  - Siguiente: medición T011 y copia temporal 3001/5174.
- 2026-11-27 · F03.2, T011 (medición con 518 productos, base restaurada desde la copia de seguridad, **ya borrada**): p95 máximo 27.44 ms (cumple ≤ 100 ms) pero hasta 10.64× la búsqueda actual (no cumple «≤ 2×»). Según D-05 se presenta enmienda a Andre; no se cambia SQL sin su aprobación.
  - Observación: en los datos reales las presentaciones dicen «caja x N» / «frasco», por eso «… tabletas» y «… capsulas» dan APROXIMADA (con aviso), como pide la spec.
- 2026-11-27 · F03.2, T013: **copia temporal encendida** (3001/5174, base efímera con datos ficticios, sin Redis compartido ni servicios externos). E2E correcta, axe sin violaciones graves y 0 llamadas externas reales. Espera revisión de Andre.
- 2026-11-27 · F03.2, velocidad (opción A de Andre): v2 «catálogo primero» en los borradores `sql/` (hashes `FDCBBD7F…E5BB` y `005D52E1…3F6D`). Resultados **idénticos** a la v1 en 120 casos con 518 y 5180 ofertas (0 diferencias de filas y orden). p95 de la v2 ≤ 16 ms con 518 y con 5180 ofertas (la v1 llegaba a 218 ms con 5180). Base de medición borrada. Espera visto bueno; los archivos de `backend/migrations` siguen en v1.
  - La Constitution permite corregir `f03/003` y `f07/010` porque no están en `main` ni en la DEMO; el cambio de hash queda registrado en `approval.md`.
  - **Mejora futura (sin empezar):** opción C, guardar el texto limpio en el catálogo, a evaluar junto con la spec 020.
- 2026-11-27 · F03.2: **v2 aprobada y en `backend/migrations`** (hashes `FDCBBD7F…E5BB` y `005D52E1…3F6D`; la v1 se reemplazó porque nunca llegó a `main` ni a la DEMO). PostgreSQL real 35/35; comparación v1/v2 sin diferencias (120 casos, 518 y 5180 ofertas; peor p95 v2 10.45 / 19.43 ms); regresión: backend 646 pasan + 2 fallos de entorno conocidos, frontend 282/282, `check` correcto. Bases efímeras borradas; DEMO sin cambios.
- 2026-11-27 · F03.2: copia temporal **recreada con la v2** (base `farmafind_f01_test_1285f97c8984`; la anterior y sus dos usuarios técnicos se borraron). E2E igual que con la v1, axe sin violaciones graves y 0 llamadas externas reales. Lista para la revisión de Andre.
- 2026-11-27 · **F03.2 ACEPTADA por Andre** (v2 optimizada), registrada en `acceptance.md` y `approval.md`. T001–T015 marcadas con evidencia.
  - Copia temporal apagada; borradas solo su base y sus dos usuarios técnicos. DEMO revisada en solo lectura: idéntica y sin F03.2.
  - Siguiente: PR y merge a `main`; luego aviso a Andre antes de reiniciar la DEMO (copia de seguridad, `f03/003` y `f07/010` solo en bases TEST marcadas).
  - Pendientes sin empezar: márgenes, ayuda de dirección en el registro (después de T063), corrida de pruebas por investigar, opción C (con la spec 020). T057 y T063 sin marcar, F02.5 sin aceptar, spec 020 en opción A.
- 2026-11-27 · **F03.2 integrada en main:** PR #17 con merge commit `3ad229a` (CI 4/4 en verde, MERGEABLE, CLEAN, sin secretos, rama conservada, sin force push).
- 2026-11-27 · **DEMO actualizada a F03.2** con la autorización de Andre:
  - Copia previa `.cache/f025-docker/backups/farmafind_f01_test_d0570879cf41_antes-f032_20261127.dump`: 621 855 bytes y 59 tablas de datos.
  - Carpeta principal en `main` `3ad229a`, backend compilado; reinicio con `demo-stop.ps1` y `demo-run.ps1`. `f03/003` y `f07/010` se aplicaron solo en las dos bases TEST marcadas de la DEMO (`…d0570879cf41` y la técnica `…0e5a2f669e60`); `farmafind_f01_test` apagada y sin tocar.
  - Verificaciones del arranque 46/46, 51 y F04 37/37; 3000, 5173 y csrf responden 200.
  - Solo lectura: datos idénticos a la foto previa (518 productos de inventario, 4 importaciones, 0 reservas, 4 usuarios, 2 membresías). Búsqueda nueva activa («paracetamol 500» → EXACTA; «tabletas» → FALTA_NOMBRE; «ÁCIDO» → EXACTA).
  - HUAMANFAR salía sin ubicación en la búsqueda: en la base de la DEMO su ubicación estaba PENDIENTE y sin coordenadas, con 0 propuestas y 0 auditorías (igual en las copias del 26/11 22:49 y del 27/11 12:56 y en la base técnica). La búsqueda anterior tampoco daba coordenadas, así que no lo causó F03.2.
  - **Aclaración de Andre (27/11): no fue una pérdida de datos.** La propuesta y la aprobación del 26/11 las hizo en la copia temporal (5174), no en su DEMO. **Corrige** la línea del 2026-11-26 que decía «Andre probó F03.1 en su DEMO: propuso y aprobó la ubicación de HUAMANFAR»: fue en la copia temporal.
  - Opción A: Andre repite la propuesta y la aprobación en su DEMO (5173); después se comprueba en solo lectura que quedó guardada y que HUAMANFAR aparece en el mapa.
- 2026-11-27 · Cuenta `mica@farma.find` (DEMO, diagnóstico en solo lectura a pedido de Andre): activa, normal, sin farmacia ni alias. No pudo entrar por 2 contraseñas que no coincidieron y luego por el límite de 5 fallos en 15 minutos desde la misma IP (sumados con 3 fallos de `jose`). Repetir «Crear cuenta» con un correo existente responde igual pero no cambia la contraseña (anti-enumeración). Sin cambios. Mejora posible, sin empezar: aclarar ese mensaje.
- 2026-11-27 · **Pendiente, sin empezar (pedido de Andre):** mejora del asistente: entender preguntas naturales como «¿en qué farmacia el ibuprofeno está más barato?» sin IA externa, responder con tarjetas compactas (las 3 más baratas y «Ver todas en Buscar medicamentos») y verse más grande e interactivo en computadora.
- 2026-11-27 · **F07.2 — Revisión de ubicaciones (corrección)**: rama `feat/f072-revision-ubicaciones` desde `main` `3ad229a`; spec en `specs/024-f072-revision-ubicaciones/`. Paso Spec Kit: **specify**, espera aprobación. Sin cambios en la DEMO.
  - Hallazgos en solo lectura de la DEMO: STUART-FAR tiene la propuesta de 17:33:42 PENDIENTE y la de 17:33:46 aprobada (mismas coordenadas). La ubicación aprobada de HUAMANFAR (-17,195; -70,936) coincide con el centro de Moquegua, a unos 500 km de Ayacucho.
- 2026-11-27 · F07.2: **spec aprobada por Andre** (commit `f602f95`, D-01 a D-06 en A). Condiciones: «Reemplazada» igual para dueño y revisor con prueba del caso real; STUART-FAR sin borrar ni modificar, comprobada en solo lectura tras actualizar la DEMO; HUAMANFAR la corrige Andre después.
  - Paso Spec Kit: **plan y tasks** redactados (15 tareas, **sin SQL**); esperan aprobación. DEMO sin cambios.
- 2026-11-27 · F07.2: **plan y tasks aprobados por Andre** (commit `c85dab4`); agrega el mensaje orientador cuando «Buscar en el mapa» no encuentra la dirección en la ciudad. Paso Spec Kit: **implement**.
- 2026-11-27 · F07.2 implementada (T001–T012 y T014): regla única de «Reemplazada», envío único (pantalla y servidor), búsqueda limitada con centro y mensaje orientador, aviso de distancia y filtro «Reemplazadas». **Sin SQL.**
  - Pruebas: backend 666 pasan + 2 fallos de entorno conocidos (F06.1); frontend 295/295; `check` y contratos correctos; PostgreSQL real F07.2 15/15 (incluida la igualdad dueño/revisor y dos envíos simultáneos) y F03.2 35/35; bases efímeras borradas.
  - Copia temporal 3001/5174 encendida con datos ficticios; E2E correcta, axe sin violaciones graves, 0 llamadas externas. Espera revisión de Andre. DEMO sin cambios.
- 2026-11-27 · **F07.2 ACEPTADA por Andre**, registrada en `acceptance.md` y `approval.md`. Copia temporal apagada y borrada (base y dos usuarios técnicos); DEMO intacta. Siguiente: PR y merge; luego aviso antes de actualizar la DEMO (copia de seguridad y comprobación de STUART-FAR en solo lectura).
- 2026-11-27 · **F07.2 integrada en main:** PR #18 con merge commit `66c5f96` (CI 4/4 en verde, MERGEABLE, CLEAN, sin secretos, rama conservada, sin force push).
- 2026-11-27 · Corrección de la línea del 2026-11-26 «Andre probó F03.1 en su DEMO: propuso y aprobó la ubicación de HUAMANFAR»: fue en la copia temporal (5174), no en la DEMO. No hubo pérdida de datos.
- 2026-11-27 · **DEMO actualizada a F07.2** con la autorización de Andre:
  - Copia previa `.cache/f025-docker/backups/farmafind_f01_test_d0570879cf41_antes-f072_20261127.dump`: 735 186 bytes y 59 tablas de datos.
  - Carpeta principal en `main` `66c5f96`, backend compilado; reinicio con `demo-stop.ps1` y `demo-run.ps1`; sin migraciones nuevas. Verificaciones 46/46, 51 y F04 37/37; 3000, 5173 y csrf responden 200.
  - Solo lectura: datos idénticos a la foto previa (1015 productos de inventario, 6 usuarios, 3 membresías, 1 reserva). Las 3 propuestas conservan sus huellas y siguen las mismas 5 auditorías.
  - **STUART-FAR, propuesta de 17:33:42:** huella `e0522b3879d8ef84df36dd68274795c3` igual a la de antes (PENDIENTE, versión 1, sin revisor: no se borró ni se modificó). Con el SQL de F07.2: «Pendientes» vacío; filtro «Reemplazadas» la muestra como «Reemplazada» (motivo «Se envió una propuesta más reciente», 17:33:46); el historial del dueño muestra lo mismo.
  - Siguiente: Andre corrige la ubicación de HUAMANFAR.
- 2026-11-27 · **Pendientes para una segunda etapa del asistente (pedido de Andre), sin empezar:** consultar «mis reservas» con sesión; asistente para dueños y trabajadores en el panel (poco stock, reservas pendientes); botones «útil / no útil».
- 2026-11-27 · **F06.2 — Asistente FarmaFind AI mejorado**: rama `feat/f062-asistente-mejorado` desde `main` `66c5f96`; spec en `specs/025-f062-asistente-mejorado/`. Paso Spec Kit: **specify**, espera aprobación. Proveedor sigue en MOCK. Sin cambios en la DEMO.
- 2026-11-27 · F06.2: **spec aprobada por Andre** (commit `69ef164`, D-01 a D-10 en A) con ajustes: alternativas solo con misma forma farmacéutica conocida y etiqueta «Mismo principio activo y concentración»; emergencia primero y sin tarjetas; panel que no tape resultados (minimizado recordado en la visita).
  - Paso Spec Kit: **plan y tasks** redactados (17 tareas, **sin SQL**); esperan aprobación. DEMO sin cambios.
- 2026-11-27 · F06.2: **plan y tasks aprobados por Andre** (commit `0767cbd`). Condición: el contexto que envía el navegador es estructurado (medicamento, concentración, forma, distrito; ≤ 1 KB), validado, sin texto libre y nunca escrito en registros, con pruebas de contexto manipulado y demasiado largo. Paso Spec Kit: **implement**. DEMO sin cambios.
  - **Pendiente para evaluar con la spec 020 (sin empezar):** agregar al catálogo un campo explícito de forma farmacéutica (tableta, cápsula, jarabe…) para que las alternativas funcionen con presentaciones reales como «caja x 30».
- 2026-11-27 · F06.2 **implementado** en `feat/f062-asistente-mejorado` (commits `013bf43`, `ae1e6ec`, `9789e59`, `9d7cdc5`), sin SQL y en MOCK. Paso Spec Kit: **implement + converge**; espera **revisión y aceptación de Andre** (T017).
  - Pruebas reales: regresión 989 pasan (1 de entorno a propósito: la prueba con el Redis compartido de la DEMO no se corrió); verificación PostgreSQL real F06.2 14/14, F03.2 35/35, F07.2 15/15 (bases efímeras borradas); `check` 334 archivos; contratos 41 operaciones; E2E en la copia 31/31 (axe, teclado, celular, 0 llamadas externas).
  - Copia temporal 3001/5174 **encendida** con base efímera propia (`farmafind_f01_test_3c04bbedfef2`) y datos ficticios. DEMO **apagada** desde el cierre de la sesión anterior (no la apagué yo); no se toca sin visto bueno.
  - **Incidente:** el primer arranque de la web de la copia usó el puerto 5173 (el de la DEMO) por el comando del proyecto; la DEMO estaba apagada, se detuvo enseguida y se reencendió en 5174. Sin efecto en la DEMO, su base ni su Redis.
  - Decisiones menores (reversibles, para revisión): lugares del asistente = los 16 distritos de Huamanga de «¿Dónde buscas?» (no la lista F07.1 completa); pregunta rápida «Algo más barato con el mismo principio activo» (sin la palabra «genérico», por D-04); «¿y en Carmen Alto?» tras una pregunta de precio pasa a cercanía; «el más barato cerca» = farmacias a ≤ 5 km ordenadas por precio; una sola búsqueda pública por pregunta; contexto > 1 KB se descarta entero (la pregunta sigue); el antiguo `conversacionId` ahora responde 400.
  - Pendientes sin empezar: márgenes; ayuda de dirección en el registro (después de T063); corrida de pruebas por investigar; opción C de F03.2 y campo de forma farmacéutica en el catálogo (con la spec 020); segunda etapa del asistente. T057 y T063 sin marcar, F02.5 sin aceptar, spec 020 en opción A.
- 2026-11-27 · **F06.2 ACEPTADO por Andre** (revisado en la copia temporal), incluidas las tres decisiones menores. Pide además protección de puertos 3000/5173 en la copia temporal (con prueba), cierre de la copia, PR y merge, y encender la DEMO con `main` tras copia de seguridad.
- 2026-11-27 · **F06.2 integrada** (PR #19, merge `672175f`, CI en verde, rama conservada). Incluye el arrancador de copias `scripts/copy/start-copy.mjs` (nunca 3000/5173). Copia F06.2 apagada; borradas solo su base `farmafind_f01_test_3c04bbedfef2` y sus 2 roles.
  - **DEMO encendida con `main` `672175f`.** Copia de seguridad previa `farmafind_f01_test_d0570879cf41_antes-f062_20261127.dump` (735 181 bytes, legible). Foto en solo lectura idéntica antes y después: 1015 inventario, 6 usuarios, 3 membresías, 1 reserva. Asistente 2.0 responde en 5173.
  - T017 de F06.2 cumplida (aceptación, cierre, PR/merge y DEMO) y marcada.
- 2026-11-27 · Andre: F06.2 conforme en su DEMO.
- 2026-11-27 · **Regla de Andre:** si el control de permisos rechaza una orden, no intentarla por otro camino ni con otro comando: detenerse, explicar qué se quería hacer y por qué, y esperar su decisión.
- 2026-11-27 · **Regla de Andre:** desde ahora enciende la DEMO en su propia terminal con `demo-run.ps1`; apagarla o reiniciarla requiere pedírselo antes.
- 2026-11-27 · **T057 hecha por Andre** y **F02.5 ACEPTADO CON OBSERVACIONES (T063, alcance TEST/DEMO)**. Rama `feat/f025-aceptacion`. Evidencia en `specs/012-f025-incorporacion-farmacias/evidence.md` (lectura de la DEMO en solo lectura; búsqueda y seguridad entre farmacias declaradas por Andre). T046, T057 y T063 quedan marcadas. F025-RF23 sigue bloqueado.
  - Observación (a): las cinco importaciones excluyeron entre 523 y 615 filas (583, 523, 550, 615, 535). **La spec 020 pasa a ser prioritaria** (sin empezar).
  - Observación (b): detalles de mejora que Andre enviará después; se registran como pendientes.
  - **Mejora pendiente, sin empezar:** en «Aprobadas», marcar cuál es la ubicación publicada actualmente de cada farmacia, para no confundirla con propuestas posteriores rechazadas.
  - Pendiente opcional: horarios de RHFARMA y FARMAPOINT.
  - Se destraban (sin empezar, esperan orden): spec 020 y la ayuda de dirección y mapa en el registro. La rama `feat/f022-identidad-producto-catalogo` (spec 020) está atrasada respecto a `main` y sus nombres de SQL `f025/016` y `f03/003` ya están ocupados: hay que actualizar plan y tasks antes de programar.
- 2026-11-27 · **Spec 020 (F02.2) prioritaria.** Rama `feat/f022-identidad-producto-catalogo` actualizada con `main` `b0557d5` por merge (sin force push). `CLAUDE.md` corregido: F02.5 aceptada con observaciones.
  - Paso Spec Kit: **specify (actualización)**: spec actualizada al estado real (forma farmacéutica en la identidad; reimportación sin duplicar; propuestas repetidas vinculadas solas; opción C de F03.2 evaluada). **Espera aprobación de Andre** (D-06 a D-12). Plan, tareas y SQL después. Nada programado ni aplicado. DEMO sin tocar.
  - Filas excluidas en las cinco importaciones de la DEMO: **2806** (2780 duplicadas + 26 no conciliadas).
  - Pendientes sin empezar: ayuda de dirección y mapa en el registro (con la marca de ubicación publicada en «Aprobadas»), detalles de mejora de Andre y márgenes, corrida de pruebas por investigar, segunda etapa del asistente, horarios opcionales de RHFARMA y FARMAPOINT.
- 2026-11-27 · Spec 020: **spec actualizada APROBADA por Andre** (`5d6d579`, D-01..D-12 = A) con condiciones (D-08 atómico con pruebas de concurrencia y fallo; restricción probada sobre copia restaurada de la DEMO; revisión por lotes con filtros, muestra visible y «quedan N»; D-09 sin datos privados).
  - Paso Spec Kit: **plan + tasks**. Plan, 23 tareas y 4 SQL con hashes (no ejecutados) **esperan aprobación**, con la decisión P-01 (quién propone; recomendada A: quien confirma importaciones, sin capacidad nueva ni datos nuevos en la DEMO). Para T005 se pedirá permiso para un `pg_dump` de solo lectura de la DEMO. Nada programado ni aplicado. DEMO sin tocar.
- 2026-11-27 · Rama `feat/sprint2-validacion` (Sprint 2 IS-488, aprobado por Andre: pasos 1–5; el 6 solo si sobra tiempo y avisando). Spec 020 en pausa (SQL sin aprobar).
  - Paso 1 · Cobertura: `@vitest/coverage-v8` 4.1.12 (aprobada por Andre), `npm run test:coverage` (`scripts/test-coverage/run.mjs`): mismas suites sin base del CI + frontend, fusionadas. Resultado local real: 149 archivos, 867 pruebas aprobadas y 1 omitida; **líneas 57,73 % (3945/6833)**, sentencias 56,24 %, funciones 57,16 %, ramas 55,15 %. HTML en `coverage/index.html`; el CI lo sube como artefacto `cobertura`. Las suites RLS e integración (con PostgreSQL) no entran en este porcentaje.
  - Paso 2 · Swagger UI: `npm run docs:swagger` (`scripts/swagger/start.mjs`, imagen oficial `swaggerapi/swagger-ui:v5.34.1` aprobada por Andre) en `http://127.0.0.1:8088/`; apagar con `npm run docs:swagger:stop`. Comprobado con Edge sin interfaz: **19 contratos** de `main` (el 20.º era el borrador de la spec 020, en pausa), 0 errores, 111 operaciones. Evidencia en `docs/sprint2/evidencias/` (capturas y `swagger-ui.txt`).
  - Paso 3 · Postman/newman: colección `tests/postman/` y `npm run test:postman` contra la copia `.cache/s2-copy` (3001/5174; base efímera `farmafind_f01_test_a6846f2238ba` con 527 productos, 47 farmacias y 5313 ofertas ficticias; Redis propio `farmafind-s2-redis` en 6390). Resultado real: **85 peticiones, 48/48 aserciones** (primera corrida 47/48 por una expectativa errónea de la prueba, corregida; ver `docs/sprint2/evidencias/postman/LEEME.md`). Cambio de código para k6: `loadTestRateLimitPerMinute` solo en copia TEST aislada; sin él, 60/120 como siempre (prueba `load-test-limit.test.ts`, F03 unit 37/37).
  - Paso 4 · Borrador del documento de entrega `docs/sprint2/README.md`: estilo, Clean Architecture, SDD, REST y Swagger, base de datos y caché, SOLID y patrones con archivos, Vitest frente a Jest, CI, cobertura, Postman y matriz AC01–AC09 con pendientes (AC02 parcial, AC03 sin prueba). La sección k6 queda pendiente de la corrida real.
- 2026-11-28 · Sprint 2, pasos 5 y 6 (el equipo se reinició a las 04:03; se retomó desde `d9470eb`).
  - Paso 5 · k6 (`scripts/load/sprint2.mjs`, evidencia en `docs/sprint2/evidencias/k6/`): rampa 50-250-500-1000-2000 contra la copia. Con Redis cumple p95 ≤ 2 s hasta 250 usuarios virtuales (p95 68 ms; en 500, 3,65 s; en 2000, 25,08 s). Sin Redis solo con 50 (en 250, 2,40 s). 0 % de errores HTTP en todas las etapas. Límite real: 60 respuestas 200 y 10 832 respuestas 429 (primera ráfaga con 5 conexiones no abiertas, repetida).
  - Paso 6 · Documento `docs/sprint2/README.md` completado.
  - Pendiente: AC03 y la parte de dos instancias de AC02 (paso opcional no hecho); investigar la caída de rendimiento con Redis desde 500 usuarios (hipótesis sin comprobar: consultas iguales simultáneas al vencer el TTL y tiempo límite de 150 ms).
- 2026-11-28 · Sprint 2, cierre: copia (3001/5174), Redis de la copia y Swagger apagados; borrada solo la base efímera de la copia y sus 2 roles. La DEMO no se tocó (apagada desde el reinicio del equipo).
- 2026-11-28 · Sprint 2 integrado en `main` (PR #21, merge `229d2c3`, CI en verde). Cobertura medida sobre el código final: líneas 57,78 % (3953/6841), 150 archivos, 870 pruebas aprobadas y 1 omitida; documento corregido (las cifras de 57,73 % eran de antes de agregar el límite de carga).
- 2026-11-28 · Falso positivo de CI (matriz F08.1: un correlationId al azar contenía «1000»; sin fuga). PR #22 repetido y fusionado (`0f6e252`) con permiso de Andre. Prueba corregida en la rama `fix/f081-falso-positivo-ci`; detalle en `specs/016-f081-experiencia-integrada/evidence.md`.
- 2026-11-28 · **F08.2 — Interfaz general (Bloque A, solo frontend)**: rama `feat/f082-interfaz-general` desde `main` `d880c39`; `specs/026-f082-interfaz-general/` (spec, plan y 22 tasks, sin SQL). Paso Spec Kit: **specify + plan + tasks**, esperan aprobación de Andre (D-01 a D-03). Incluye el pendiente de márgenes de «Revisar solicitudes» y «Mi perfil». Nada programado; DEMO sin tocar.

- 2026-11-28 · F08.2: **spec, plan y tasks aprobados por Andre** (D-01 A, D-02 A, D-03 B; commit `1751814`). Implementado (commit `9b95678`), solo frontend y sin SQL. T001–T021 con evidencia en `specs/026-f082-interfaz-general/evidence.md`; T022 (aceptación) pendiente de Andre.
  - Pruebas reales: frontend 59 archivos / 314 pruebas en verde; `check` y contratos correctos; build correcto; E2E en la copia 32/32, axe sin violaciones graves, 0 peticiones externas. E2E heredados (f011, f081, a11y) actualizados pero **no ejecutados** (usan el puerto 5173 de la DEMO).
  - **Incidente:** la web de la DEMO (5173) corre desde la carpeta principal y mostró en caliente la interfaz en desarrollo mientras se editaba allí. Corregido: la carpeta principal volvió a `main` sin reiniciar la DEMO y el trabajo sigue en el worktree `.cache/wt-f082`. API, base y Redis de la DEMO intactos.
  - Copia temporal encendida en http://127.0.0.1:5174 (API 3001), base efímera `farmafind_f01_test_49e4a9df9d9b` con roles `ff_f082c_*`, datos ficticios. Borrar al terminar la revisión.
  - Hallazgo (límite aprobado de D-01 A): un administrador general sin capacidades de revisión no ve el alta del segundo factor en la web.

- 2026-11-28 · **F08.2 ACEPTADA por Andre** («Aceptado por Andre el 2026-11-28 tras revisión visual en la copia 3001/5174 con las cuentas cliente, dueño, trabajador y revisor»). E2E heredados en 3001/5174: f011 6/6, f081 8/8, a11y 4/4 (expectativas viejas de F03.1 y F06.2 actualizadas; detalle en `specs/026-f082-interfaz-general/evidence.md`). Siguiente: PR, merge y limpieza de la copia.
- 2026-11-28 · **Regla de trabajo (Andre):** «Todo trabajo de código se hace en una carpeta aparte (worktree en .cache/wt-<rama>), nunca en la carpeta principal, porque la DEMO se sirve desde ella».

- 2026-11-28 · **F08.2 integrada en main:** PR #24, merge commit `275154e` (CI 4/4 en verde, MERGEABLE, CLEAN, sin secretos, rama conservada). Carpeta principal actualizada con `git pull --ff-only`; la DEMO no se reinició y en solo lectura muestra la nueva interfaz (3000/health y 5173 responden 200).
  - Limpieza: copia 3001/5174 apagada; borradas solo la base `farmafind_f01_test_49e4a9df9d9b` y sus dos roles `ff_f082c_*`; Redis de pruebas (6391) eliminado; worktree `.cache/wt-f082` eliminado (antes se quitaron solo sus uniones a `node_modules`). El worktree `farmafind_ci` no se tocó.
- 2026-11-28 · **F01.3 — Eliminar el avatar del perfil (Bloque C, pedido de Andre)**: rama `feat/f013-eliminar-avatar` desde `main` `275154e`, en `.cache/wt-feat-f013-eliminar-avatar`; spec `specs/027-f013-eliminar-avatar/`. Paso Spec Kit: **spec, plan, tasks y SQL preparados y probados en bases efímeras; esperan la aprobación de Andre** (D-01: 400 recomendado).
  - SQL: `f01/017_remove_avatar.sql` (SHA-256 `6E9570C9…1C48`) y reversión `017_revert_avatar.sql` (`AF245A04…FE7D`). Sin CASCADE; sin cambios de RLS ni de otros permisos (comprobado dentro de la migración).
  - Pruebas: `f01:rls` 149/149, `f01:api` 129/129, `f01:unit` 113/114 (el fallo es del entorno: la ruta de la carpeta aparte contiene `.cache`; en la carpeta principal pasa), frontend 315/315, `check` y contratos correctos; ensayo sobre copia restaurada de la DEMO correcto.
  - DEMO en solo lectura: 2 de 3 perfiles tienen avatar (se perderán); base técnica 0 de 2. **Nada aplicado a la DEMO** ni a `farmafind_f01_test`.
  - `CLAUDE.md`: F02.5 corregido a ACEPTADO CON OBSERVACIONES (PR #20, `b0557d5`).

- 2026-11-28 · **F01.3 integrada en main y aplicada a la DEMO:** PR #25, merge `15831fa`; copias `…antes-f013_20261128.dump` de las dos bases en `.cache/f025-docker/backups/`; `017` aplicada y comprobada en solo lectura en las dos bases; datos intactos salvo el avatar y lo guardado por Andre en «Mi perfil». Incidente: primer arranque interrumpido porque Andre detuvo PostgreSQL por accidente (sin daño; restos de prueba borrados con su autorización). Detalle en `specs/027-f013-eliminar-avatar/evidence.md`. **Pendiente: aceptación final de Andre (T014).**

- 2026-11-28 · **F01.3 (eliminar el avatar) ACEPTADA por Andre** («Aceptado por Andre el 2026-11-28 tras revisar en la DEMO que el avatar ya no aparece y que guardar nombre y teléfono funciona»).
  - Merge: PR #25, merge commit `15831fa` (CI 4/4 en verde; `f01:unit` 114/114 y `f01:rls` 149/149).
  - Aplicada en las dos bases de la DEMO (`farmafind_f01_test_d0570879cf41` y `farmafind_f01_test_0e5a2f669e60`); se perdieron los 2 avatares previstos.
  - Copias conservadas en `.cache/f025-docker/backups/`: `farmafind_f01_test_d0570879cf41_antes-f013_20261128.dump` y `farmafind_f01_test_0e5a2f669e60_antes-f013_20261128.dump` (contienen datos completos de la DEMO: no compartir).
  - Incidente del arranque: Andre detuvo PostgreSQL por accidente durante la verificación de F04; al repetirla pasó 37 de 37. Se borraron, con su autorización, la base y el rol de prueba que quedaron.
  - Rama de cierre: `docs/f013-aceptacion` (solo documentos). La DEMO no se reinicia.

- 2026-11-28 · **F08.3 — Formularios de dirección y confirmaciones (Bloque B, solo frontend)**: rama `feat/f083-formularios-direccion` desde `main` `e49d8b9`, en `.cache/wt-feat-f083-formularios-direccion`; spec `specs/028-f083-formularios-direccion/`. Paso Spec Kit: **spec, plan y tasks (20 tareas) en borrador; esperan la aprobación de Andre** con D-01 a D-05. Sin código, sin pruebas ejecutadas todavía. No se encontró nada que exija backend.

- 2026-11-28 · **F08.3 implementada y lista para revisión visual de Andre** en rama `feat/f083-formularios-direccion` (worktree `.cache/wt-feat-f083-formularios-direccion`; commits `b3fb0ba`, `f6862c6`, `346cecd`, `4469ab8`). Pruebas reales: `npm run check` correcto (349 JS), build frontend correcto (5.87 s), `verify:contracts` 41/41, `vitest run frontend/tests` **62 archivos / 329 de 329 en verde**, revisión visual en copia 3001/5174 (claro, oscuro, 360 px) 4/4 en verde y 0 desbordes. Copia temporal encendida en `http://127.0.0.1:5174` (API 3001, base efímera `farmafind_f01_test_d5f9239e200f`, roles `ff_f083c_*`). **Pendientes:** revisión y aceptación de Andre (T020), E2E heredados al cierre, apagado/limpieza de la copia (T019) y PR/merge con confirmación.

- 2026-11-28 · **F08.3 ACEPTADA por Andre** («ACEPTO — Andre, 2026-11-28, tras revisión visual en la copia 3001/5174 con las cuentas de dueño, cliente y revisor»). E2E heredados en 5174/3001 con Redis propio 6391: `f011-identity` 6/6, `f081-experience` 8/8, `a11y` 4/4 (0 violaciones; 2 expectativas viejas actualizadas por commit `4469ab8`). Limpieza hecha: copia 3001/5174 apagada, Redis 6391 eliminado, borradas solo `farmafind_f01_test_d5f9239e200f` y roles `ff_f083c_*`. Listo para PR y merge a `main`.

- 2026-11-29 · **Spec 020 retomada (paso 2 del plan hacia el despliegue).** Worktree `.cache/wt-feat-f022-identidad-producto-catalogo`.
  - Merge de `main` `4e82cbd` en la rama (`dc8b471`, sin rebase ni force push). Conflictos: `CLAUDE.md` (se tomó la versión de `main`) y `ESTADO.md` (se conservaron ambas partes en orden). Números `f02/007`, `f02/008`, `f03/004`, `f07/011` libres en `main` y en todas las ramas remotas.
  - Hecho: `f02_008` con validación fila por fila (una fila no válida se excluye con su motivo) y `catalog_review_access()` para el segundo factor del revisor de catálogo (hueco de F08.2); `load-demo-catalog.mjs` con la unicidad nueva (no ejecutado: apunta a la DEMO); guion `scripts/f022/grant-catalog-reviewer.mjs` preparado y **no ejecutado**; verificador `scripts/f022/verify-sql.mjs` y estimación `scripts/f022/estimate-excluded.mjs`; plan, tareas, contrato 0.2.1 y modelo de datos actualizados.
  - Pruebas reales (bases efímeras borradas): verificador 65/65; RLS F01 149/149, F02 27/27, F03 11/11, F04 37/37, F07 9/9; F03.2 35/35; F07.2 15/15; ensayo sobre copia restaurada de la DEMO 9/9; `check` correcto. `geolocation/migrations.test.ts` no ejecutable (se conecta fija a `farmafind_f01_test`).
  - Estimación: **2796 de 2806** filas excluidas se recuperarían; 10 no (forma «Vial»); 634 productos a proponer (1150 si se reimporta todo).
  - Hashes: f02_008 `44A92814…D698` (nuevo); f02_007, f03_004 y f07_011 sin cambio. Detalle en `specs/020-f022-identidad-producto-catalogo/evidence.md`.
  - **Espera a Andre:** aprobación del SQL, plan y tareas; D-13 (vial), D-14 (siglas en mayúscula inicial) y D-15 (tarjeta «Seguridad»). Sin pantallas ni cambios en la DEMO hasta entonces.
