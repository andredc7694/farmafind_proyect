# Plan: F02.2 — Identidad del producto, forma farmacéutica y propuestas de catálogo

**Spec**: [spec.md](spec.md), aprobada por Andre el 2026-11-27 (D-01..D-12 = A), con condiciones sobre D-08, la prueba de la restricción, la revisión por lotes y D-09 (ver [approval.md](approval.md)).
**Estado**: **pendiente de aprobación de Andre** (plan, tareas y SQL). Revisado el 2026-11-29 con lo que pidió Andre antes de aprobar el SQL. Nada se programa ni se aplica antes.
**Rama**: `feat/f022-identidad-producto-catalogo` (unida por merge con `main` `4e82cbd` el 2026-11-29). US$0, sin IA ni servicios externos.

## Decisión de plan
- **P-01 · Quién puede proponer productos** — **decidida por Andre el 2026-11-29: opción A.**
  - **A) (elegida)** Quien ya puede **confirmar importaciones** en su farmacia (`inventory.import.confirm`): el propietario y los trabajadores a los que se la delegó. No hay capacidad nueva.
    - Evita reescribir tres funciones de personal de F01 y una migración de F02.5.
    - Evita **insertar permisos nuevos en los datos de tu DEMO** (los 5 propietarios ya tienen esa capacidad).
    - Proponer solo sugiere una ficha de producto; quien confirma importaciones ya decide qué entra a su inventario.
  - B) Capacidad nueva `catalog.propose`, como en el plan del 25/11: requiere `f01/017` (reescribe `create_staff_account` y `set_staff_capabilities`), `f025/018` (activación) y una inserción de permisos en los datos de la DEMO para los 5 propietarios.
  - El SQL de abajo está escrito para **A**.

## SQL propuesto (borradores en `sql/`, NO aplicados; destino tras tu aprobación, copia literal)
| Archivo | Destino | SHA-256 (LF) |
|---|---|---|
| `sql/f02_007_product_identity.sql` | `backend/migrations/f02/007_product_identity.sql` | `E3887FDC855514CEB9C9173441BDAB2DD42F1E340B0BE46CC3BEC7B8C196BCD3` |
| `sql/f02_008_catalog_proposals.sql` | `backend/migrations/f02/008_catalog_proposals.sql` | `44A92814B8B2EFCEE56B1C701165EA416A45F0466E8430D33825BCE1EC0ED698` (antes `9551A52F…063E`) |
| `sql/f03_004_public_search_identity.sql` | `backend/migrations/f03/004_public_search_identity.sql` | `3EDF5C02F3A781F8F4E9D2560B6CA4C53E76FA53116BB93863CF8E3428988B45` |
| `sql/f07_011_search_identity_location.sql` | `backend/migrations/f07/011_search_identity_location.sql` | `9AFE188400AFF77F65A4AEB2B34C9377D6958FBF22E94B35E0297BE7739B8E58` |

- **f02/007**: columnas `forma_farmaceutica` (lista cerrada de 16 formas o ''), `laboratorio` y `marca` (normalizadas, '' por defecto). Crea la unicidad completa **antes** de retirar `medicamento_referencia_unica`, en la misma transacción. Índice para encontrar el producto «sin laboratorio» equivalente. Amplía los campos admitidos en las incidencias de importación. **No reescribe ninguna fila.**
- **f02/008**: revisor de catálogo, lotes, propuestas, revisión por lote con muestra, auditoría inmutable y funciones:
  - `submit_catalog_proposals`: propone un lote de hasta 1000 filas; vincula solas las ya aprobadas (D-09) y omite las repetidas abiertas.
    - **Validación fila por fila (2026-11-29):** cada fila se comprueba antes de guardarse (forma de la lista de 16, con o sin tilde y mayúsculas; principio activo; largos; código; aviso; producto sugerido existente). Una fila no válida **se excluye con su motivo** y el lote sigue; la respuesta trae `excluidas` y `detalle` (posición, fila y motivo) y el lote guarda `excluidas`.
    - El texto se normaliza colapsando espacios y tabuladores y recortando después (un tabulador al inicio ya no puede romper una restricción y tumbar el lote).
  - `catalog_review_access()` (2026-11-29): dice a la interfaz si el revisor está `LISTO`, si le `FALTA_SEGUNDO_FACTOR` o si no tiene permiso. No autoriza nada.
  - `start_catalog_review`: el servidor elige la muestra al azar.
  - `mark_catalog_sample` y `decide_catalog_proposals`: decisión atómica; es la **única** vía de escritura del catálogo, idempotente y segura ante concurrencia.
  - Es RLS + FORCE en todas las tablas nuevas. El rol interno `f022_catalog` es NOLOGIN y NOBYPASSRLS. La aplicación solo lee.
  - Las propuestas **no tienen** precio, stock, reservas ni archivos. La vinculación automática solo entrega a la farmacia el id del producto del catálogo, que es público.
- **f03/004 y f07/011**: la búsqueda nueva `f03.search_public_offers_identity` es igual a la de F03.2 más laboratorio, marca y forma. Se crean funciones nuevas sin editar las existentes, y la de F07 solo devuelve coordenadas verificadas. La marca cuenta como nombre; el laboratorio y la forma suman coincidencias pero no bastan solos (D-12). Sin texto limpio guardado (D-10).
- **Hashes**:
  - Los de F03 y F07 se agregan a las listas cerradas `F03_APPROVED` y `F07_APPROVED`.
  - El migrador de F02 hoy no verifica hashes; agrego la verificación para 007 y 008 (cambio pequeño en `inventario/infrastructure/migrate.ts`).
- **Validación del SQL (2026-11-29, antes de aprobar):** los 4 SQL se ejecutaron solo en bases efímeras: verificador `scripts/f022/verify-sql.mjs` 65/65; suites RLS F01 149/149, F02 27/27, F03 11/11, F04 37/37 y F07 9/9; verificadores F03.2 35/35 y F07.2 15/15; ensayo sobre una copia restaurada de la DEMO 9/9 (detalle en `evidence.md`). Nada aplicado a la DEMO. f02/007, f03/004 y f07/011 no cambiaron; f02/008 sí (hash nuevo).

## Efecto de lo integrado en `main` después del 2026-11-27 (revisado el 2026-11-29)
- **F01.3 (sin avatar):** ningún SQL de la spec 020 usa el avatar; en el ensayo sobre la copia se aplicó primero `f01/017` y todo pasó.
- **F08.2 (segundo factor en /mi-perfil, tarjeta «Seguridad», solo revisores de plataforma):** un revisor *solo* de catálogo no vería la tarjeta y no podría activar el factor que exige `can_review_catalog`. Se resuelve con `catalog_review_access()` (ver «Revisor de catálogo y segundo factor»).
- **F08.3 (formularios y confirmaciones):** «Proponer los pendientes», «Mis propuestas» y la revisión por lotes usarán los mismos componentes de formulario y de confirmación de F08.3 (sin SQL).
- Los números `f02/007`, `f02/008`, `f03/004` y `f07/011` siguen libres en `main` y en todas las ramas remotas.

## Diseño por partes
### 1. Identidad y forma (US1)
- `medicamentos/domain`: `catalogKey` con forma, laboratorio y marca. La lista y la deducción de formas pasan a `medicamentos/contracts/dosage-form.ts`; el asistente la importa de ahí, sin copia.
- Detector de columnas F02.1: columnas opcionales `codigo`, `laboratorio`, `marca` y `nombre_comercial`, `forma_farmaceutica` y `principio_activo` (`nombre_generico`), reconocidas por nombre y contenido; el empate se pregunta.
- Forma (D-06 A):
  1. Columna de forma si existe.
  2. Si no, deducción de presentación y nombre (exactamente una forma).
  3. Si no, «sin forma».
- **Forma fila por fila (2026-11-29):** si la columna de forma trae un texto que no es una de las 16 formas (o nombra dos), **solo esa fila** queda excluida con su motivo («Forma farmacéutica no reconocida: «vial»»), como incidencia `REFERENCIA_INVALIDA` en el campo `formaFarmaceutica` (admitido por f02/007; sin código nuevo). La importación sigue con las demás filas.
- Duplicado real: identidad completa repetida o código repetido (D-02, causa en el aviso). Las filas sin laboratorio solo coinciden con productos sin laboratorio (D-03).

### 2. Reimportar sin perder ni duplicar (US2, D-08 A con tus condiciones)
- Todo ocurre **dentro de la transacción única que ya usa `ConfirmImport`**, con el rol de la aplicación y RLS. No hace falta SQL nuevo para esto.
  - Por cada fila que **realmente entra** en esa confirmación, si su producto tiene laboratorio, marca o forma, se busca en **esa farmacia** la fila de inventario del producto «sin laboratorio» equivalente (mismo nombre, concentración, presentación y condición; laboratorio, marca y forma vacíos).
  - Esa fila pasa a 0 unidades con un movimiento «Reemplazado por producto con laboratorio (importación …)».
  - Se conservan su historial y sus reservas; el precio no cambia.
- **Atomicidad:** la fila nueva y el reemplazo se confirman en el mismo `COMMIT`.
  - Una búsqueda concurrente ve el estado anterior completo o el nuevo completo, nunca un hueco (aislamiento de PostgreSQL).
  - Si algo falla a mitad, se deshace todo y la importación queda como hoy (`RECHAZADA` en una transacción aparte, sin tocar inventario).
- **Bloqueos:** todas las filas de inventario tocadas se bloquean en orden de id, para evitar interbloqueos con reservas o con otra confirmación. Los conflictos ya se traducen en «importación no confirmable» sin cambios.
- **Reservas abiertas:** si la fila «sin laboratorio» tiene unidades comprometidas, no se reemplaza. Esa fila nueva entra igual, y el resultado lo dice («N no reemplazados: tienen reservas abiertas; vuelve a importar cuando se cierren»).
- **Vista previa:** anuncia «Se reemplazarán N productos sin laboratorio» y cuáles no podrán reemplazarse.
- Re-subir el mismo archivo ya funciona hoy (la huella se renueva si la vista previa anterior no es reutilizable).

### 3. Proponer (US3)
- En la vista previa, «Proponer los pendientes» agrupa las filas sin producto del catálogo.
  - Pide el **principio activo** cuando falta: sin él el producto nunca se publica (F03). Se toma de la columna `principio_activo`/`nombre_generico` si existe.
  - Permite elegir la forma por grupo o dejar «sin forma».
  - Más de 1000 filas se envían en varios lotes automáticamente.
- Pantalla «Mis propuestas» con estado, filtros y conteos.

### 4. Revisión por lotes cómoda para ~5350 productos (US4, condición de Andre; **más pantalla que la prevista**)
- `/admin/catalogo/propuestas`:
  - Contadores arriba: pendientes, decididas hoy, por farmacia, y «quedan N».
  - Filtros por **farmacia, laboratorio, forma**, aviso y texto, con paginación de 50.
  - Selección de la página o de **todo lo filtrado** (hasta 1000).
- «Revisar selección» crea la revisión y muestra la **muestra visible**: 10–30 fichas elegidas al azar por el servidor, cada una con «Correcta» o «Incorrecta».
  - Con la muestra completa y correcta se habilitan **«Aprobar selección»** y «Vincular a sugeridos».
  - Una incorrecta bloquea el lote y deja ver la ficha.
- Rechazo en lote con motivo. Las filas con aviso (sin laboratorio, sin forma, posible duplicado) se deciden una a una desde la misma lista.
- Resultado agrupado: aprobadas, ya existentes, vinculadas solas en otras farmacias (D-09). Accesible con teclado, en claro y oscuro.
- Las consultas de conteo y filtro corren en el servidor (con índice `propuesta_revision_idx`); el revisor nunca ve inventario, precios ni archivos.

### 5. Mostrar laboratorio, marca y forma (US5)
- **Mayúscula inicial (pedido de Andre, 2026-11-29):** el catálogo guarda laboratorio y marca en minúsculas (para la identidad); la aplicación los **muestra con mayúscula inicial en cada palabra** («Sierra Farma», «Laboratorio Bago») con una sola función compartida (`medicamentos/contracts/display.ts`) en búsqueda, inventario, reservas, historial/CSV, propuestas, revisión y asistente. Sin SQL.
- Búsqueda: el repositorio usa `search_public_offers_identity`; contrato de búsqueda **0.4.0** (`PublicMedication.laboratorio`, `marca`, `formaFarmaceutica`); clave de caché nueva (v3). Sugerencias con la marca.
- Comparables, reservas, historial/CSV e inventario muestran laboratorio y marca.
- Asistente F06.2:
  - Agrupa y busca alternativas con la **forma del catálogo**; si está vacía, usa la deducción de F06.2.
  - Las tarjetas muestran laboratorio y marca.
  - Contrato de conversación **2.1.0**.
  - La regla «mismo principio activo, concentración y forma conocida» no se relaja.
- `scripts/f025/load-demo-catalog.mjs` **ya corregido (2026-11-29)**: usa `ON CONFLICT ON CONSTRAINT medicamento_identidad_unica`, lee forma, laboratorio y marca (`nombre_comercial`), valida la forma fila por fila (excluye solo esa fila con su motivo) y se niega si la base no tiene f02/007.

### 6. Revisor de catálogo y segundo factor
- Concesión `CATALOG_REVIEW` solo con un script offline TEST (`scripts/f022/grant-catalog-reviewer.mjs`, **preparado el 2026-11-29 y no ejecutado**): sin `--ejecutar` solo simula en solo lectura; para escribir exige `F025_DEMO_SLOT=manual`, `--autorizado-por-andre=AAAA-MM-DD` y que la base tenga f02/008. **Requiere tu autorización expresa.**
- Exige rol de plataforma activo, concesión activa y **segundo factor verificado en la sesión** (`mfa_verificada_at`).
- **Cómo se verifica el segundo factor:**
  1. El servidor ya permite el alta del factor a cualquier usuario con rol de plataforma activo (`f01.begin_mfa_enrollment`, F01.1); el revisor de catálogo lo tiene.
  2. Al activarlo con un código correcto, la sesión queda marcada como verificada (`complete_mfa` en modo `ACTIVATE`).
  3. En los inicios de sesión siguientes, el servidor pide el código (`MFA_PENDIENTE`) y, al validarlo, marca la sesión.
  4. Sin sesión verificada, `can_review_catalog` es falso: no ve propuestas, ni abre revisiones, ni decide (probado).
- **Hueco de F08.2 y cómo se cierra:** la tarjeta «Seguridad» de /mi-perfil solo aparece si `isPlatformReviewer` detecta «Revisar solicitudes» o «Revisar ubicaciones»; un revisor solo de catálogo no la vería.
  - Nueva ruta `GET /plataforma/catalogo/acceso` con `catalog_review_access()` (no exige el factor, solo rol y concesión).
  - `isPlatformReviewer` suma esa comprobación: con `FALTA_SEGUNDO_FACTOR` o `LISTO` aparece la tarjeta.
  - La pantalla de revisión, con `FALTA_SEGUNDO_FACTOR`, muestra «Activa el segundo factor en Mi perfil → Seguridad» con el enlace.
  - El servidor sigue autorizando todo; la interfaz solo decide qué se muestra.
- **En tu DEMO:** el revisor de catálogo será el mismo revisor que ya tienes (con «Revisar solicitudes»), así que ya ve la tarjeta. En la copia de la DEMO hay 1 administrador de plataforma y **0 con el factor activo**: tendrá que activarlo una vez en /mi-perfil con una app de autenticación; desde entonces se le pedirá el código **en cada inicio de sesión**, también para revisar solicitudes y ubicaciones.

## Verificación
1. **Restricción y migración sobre una copia restaurada de tu DEMO** (condición de Andre), con `scripts/f022/verify-migration-copy.mjs`.
   - Antes, **te pido permiso** para un `pg_dump` nuevo de tu DEMO. Es solo lectura, pero la copia de hoy (`…antes-f062…`) es anterior a tu T057 y no tiene las 2545 filas de inventario.
   - Se restaura en una base efímera marcada TEST, se aplican 007/008/004/011 y se comparan conteos **y claves** antes y después: ids de productos, (inventario, farmacia, producto), movimientos, reservas, importaciones y filas de importación.
   - La base se borra al terminar.
2. **D-08**:
   - Prueba de fallo a mitad (se fuerza un error tras N filas: cero cambios).
   - Prueba de concurrencia: confirmación contra reserva nueva sobre la fila «sin laboratorio», y dos confirmaciones a la vez.
   - Prueba de visibilidad: un lector concurrente nunca ve el producto sin oferta de esa farmacia.
   - Prueba de reservas abiertas: no se reemplaza y se informa.
3. **Aislamiento Alfa/Beta**, con conexión reutilizada:
   - Propuestas, vista previa, revisor sin inventario, revisor miembro denegado, sin segundo factor denegado, revocación inmediata, escritura directa del catálogo denegada, concurrencia al aprobar.
   - **D-09:** la farmacia B, vinculada sola, no ve nada de A (ni precio, ni stock, ni reservas, ni quién propuso): solo el id público del producto.
4. Unitarias: identidad, forma, detector, duplicado por identidad y código, muestra, reemplazo.
5. Regresión: F02, F02.1, F03 (con y sin Redis), F03.1/F03.2, F04, F06.2, F07.1/F07.2, F08.1, F01.1/F01.2; contratos (búsqueda 0.4.0, conversación 2.1.0, catálogo 0.2.0); `check`; build; frontend.
6. E2E en la **copia temporal 3001/5174** con `scripts/copy/start-copy.mjs`, con varios laboratorios, formas y una fila «caja x 30»:
   - Importar → proponer → revisar muestra → aprobar en lote → reimportar → confirmar (reemplazo) → buscar → asistente con alternativas.
   - Beta no ve nada. axe, celular, 0 llamadas externas.
7. Nada usa los puertos 3000/5173 de tu DEMO. Las pruebas de base de datos usan bases efímeras del clúster de pruebas.

## DEMO (solo tras tu aceptación)
1. Te pido permiso. Hago la copia de seguridad (nombre y tamaño; si falla, no se sigue).
2. Tú reinicias la DEMO con `demo-run.ps1`, que aplica las migraciones.
3. Foto en solo lectura: conteos iguales y 518 productos con laboratorio, marca y forma vacíos.
4. Con tu aprobación aparte, doy el permiso de revisor de catálogo.
5. Después haces a mano el flujo (D-11 A).

## Cuántas filas excluidas se recuperan (estimación del 2026-11-29)
- Método: se restauró la copia de seguridad existente de la DEMO (`…d0570879cf41_antes-f013_20261128.dump`) en una base efímera, se leyeron los 5 archivos originales con el mismo detector del importador y se cruzaron fila a fila con lo guardado (reproducción exacta: 5350 de 5350 filas; 2780 duplicadas + 26 no conciliadas = 2806). Base borrada al terminar. Guion: `scripts/f022/estimate-excluded.mjs`.
- **2796 de 2806 (99,6 %) se recuperarían**: las 2780 «duplicadas» difieren en forma, laboratorio o marca, y las 26 no conciliadas tienen principio activo (entran por propuesta). Ninguna es duplicado real por identidad ni por código.
- **10 no** (2 por farmacia): su forma es «Vial», que no está entre las 16 formas; con la validación fila por fila se excluirían con su motivo (decisión D-13).
- Productos distintos a proponer por esas filas: **634** (las 5 farmacias juntas, por D-09). Si se reimportan los 5 archivos completos: **1150** productos distintos (hoy hay 518 sin laboratorio).

## Riesgos
- Regresión amplia por cambiar la identidad.
- Pantalla de revisión más grande que la prevista.
- El SQL aún no se ha ejecutado: si la validación de T003 obliga a cambiarlo, te presento hashes nuevos.
- La DEMO tendrá unas 5350 propuestas; con D-09, el revisor decide cada producto distinto una vez.

## Decisiones abiertas (2026-11-29, para Andre)
- **D-13 · Forma «Vial» (10 filas de las 2806):** A) **(recomendada)** reconocer «vial/viales» como `inyectable` en la lista de sinónimos compartida (también la usa el asistente F06.2); se recuperan las 2806. B) Dejarlas excluidas con su motivo.
- **D-14 · Mayúscula inicial y siglas:** A) **(recomendada)** mayúscula inicial en cada palabra al mostrar (sin SQL); siglas como «mk» se verían «Mk». B) Guardar además el texto tal como viene en el archivo para mostrarlo (cambia f02/007: columnas nuevas y hash nuevo).
- **D-15 · Tarjeta «Seguridad» para el revisor de catálogo:** A) **(recomendada, ya incluida en f02/008)** mostrarla también cuando `catalog_review_access()` dice `FALTA_SEGUNDO_FACTOR` o `LISTO`. B) Mostrarla a cualquier administrador de plataforma (cambia el límite aprobado en F08.2 D-01 A).
