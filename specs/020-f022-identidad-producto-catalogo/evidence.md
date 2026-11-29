# Evidencia: F02.2

## T001 · 2026-11-26
- Enmienda F02.1 en `main` (PR #11, merge `f270bbf`); `main` fusionado en la rama.
- Línea base: `check` correcto; unitarias F01 114/114, F02 15/15, F03 33/33, F04 48/48; frontend e inventario 268/268.
- Pendiente para T002 en adelante: las pruebas de base de datos y de navegador comparten el puerto 55431 con la DEMO de F02.5.

## Verificación previa del SQL (2026-11-29, antes de la aprobación; ninguna casilla marcada)
Rama `feat/f022-identidad-producto-catalogo` unida con `main` `4e82cbd` (merge `dc8b471`). Todo en bases efímeras marcadas `FarmaFind F07 TEST efimera` del clúster de pruebas (127.0.0.1:55431), borradas al terminar. Nada aplicado a la DEMO (`…d0570879cf41`, `…0e5a2f669e60`) ni a `farmafind_f01_test`.

| Prueba | Resultado real |
|---|---|
| `node scripts/f022/verify-sql.mjs efimera` (F01→F07 de `main`, foto, 4 SQL, identidad, fila por fila, propuestas Alfa/Beta con conexión reutilizada, revisor con y sin segundo factor, miembro denegado, revocación, D-09, búsqueda) | **65/65** (base `…3adeada03bde`, borrada) |
| Suites RLS con los 4 SQL en copias temporales de `backend/migrations` (retiradas después, sin commit) | F01 **149/149** (22 archivos); F02 **27/27** (rls-foundation y F02.1); F03 **11/11**; F04 **37/37**; F07 `rls.test.ts` **9/9** |
| Verificadores con PostgreSQL real | F07.2 `verify-f072.mjs` **15/15**; F03.2 `verify-f032-search.mjs` **35/35** (copia temporal con la lista esperada ampliada a f03/004 y f07/011) |
| No ejecutable sin tocar `farmafind_f01_test` | `backend/tests/geolocation/migrations.test.ts` (su prueba real se conecta fija a esa base, que no existe en este clúster): **falla de entorno, no ejecutada** |
| Ensayo sobre copia restaurada de la DEMO (`…d0570879cf41_antes-f013_20261128.dump`, en base efímera `…52749e9fbfd3`, borrada) `verify-sql.mjs ensayo` | **9/9**: pendiente de `main` solo `f01/017`; 59 tablas y 17 029 filas con conteos iguales; claves y valores iguales en catálogo, inventario, movimientos, reservas, importaciones y filas de importación; 518 productos con forma, laboratorio y marca vacíos; búsqueda nueva = actual («aciclovir»: 32) |
| Estimación `estimate-excluded.mjs` (solo lectura, misma copia) | 5350/5350 filas reproducidas; **2796 de 2806 recuperables**; 10 excluidas por forma «Vial»; 0 duplicados reales; 634 productos distintos a proponer; 1150 si se reimporta todo |
| `npm run check` | correcto (352 archivos JS) |
| `node --check` de `load-demo-catalog.mjs` y los 3 guiones `scripts/f022/` | correcto. `load-demo-catalog.mjs` y `grant-catalog-reviewer.mjs` **no ejecutados** (apuntan a la DEMO) |

Hashes SHA-256 (sobre LF): f02_007 `E3887FDC…BCD3` (igual que `7f2d974`), f02_008 `44A92814B8B2EFCEE56B1C701165EA416A45F0466E8430D33825BCE1EC0ED698` (antes `9551A52F…063E`), f03_004 `3EDF5C02…8B45` (igual), f07_011 `9AFE1884…8E58` (igual).
Nota: el rol de clúster `f022_catalog` (NOLOGIN, sin privilegios fuera de las bases efímeras) quedó creado en el clúster de pruebas, como los demás roles `f0*` de migraciones; no da acceso a ninguna base de la DEMO.

## Implementación y pruebas tras aprobación de Andre (2026-11-29)
Aprobación registrada en `approval.md` el 2026-11-29 (plan, T001–T025, 4 SQL literales con SHA-256 verificados, D-13 = A, D-14 = A, D-15 = A). Trabajado únicamente en `.cache/wt-feat-f022-identidad-producto-catalogo`, solo bases efímeras (DEMO y `farmafind_f01_test` intactas; `load-demo-catalog.mjs` y `grant-catalog-reviewer.mjs` no ejecutados).

| Verificación | Resultado real |
|---|---|
| Copia literal + SHA-256 de los 4 SQL en `backend/migrations` + listas cerradas (`F02_APPROVED`, `F03_APPROVED`, `F07_APPROVED`) | `f022-migrations.test.ts` **2/2**, `f071-migrations.test.ts` **4/4** |
| `npm run check` | correcto (**357 archivos JS**, TypeScript estricto y límites modulares) |
| `npm run build` | correcto (backend `tsc` + frontend Vite `dist/` en 2,48 s) |
| Contratos OpenAPI | `verify:contracts` **41/41** (búsqueda 0.4.0, conversación 2.1.0), `verify:contracts:f011` **26/26**, `verify:contracts:f041` **3/3**, `verify:contracts:f081` **3/3**, `verify:contracts:f022` **7/7** |
| Pruebas de identidad F02.2 (unitarias, HTTP, búsqueda, asistente) | `f022-identity.test.ts` **5/5**, `f022-proposals.http.test.ts` **4/4**, `f022-search-identity.test.ts` **3/3**, `f022-assistant-identity.test.ts` **1/1**, `f021-detector.test.ts` **8/8**, `f022-catalog-ui.test.jsx` **5/5** |
| RLS F01 (base efímera) | **149/149** (22 archivos) |
| RLS F02 + F02.1 + F02.2 + D-08 (base efímera) | **33/33** (6 archivos: `rls-foundation`, `f021-*`, `f022-rls` 3/3, `f022-d08-reimport` 3/3) |
| RLS F03 (base efímera) | **9/9** (2 archivos) |
| RLS F04 (base efímera) | **37/37** (5 archivos) |
| RLS F07 (base efímera) | **9/9** (1 archivo) |
| Verificadores PostgreSQL reales (bases efímeras, borradas) | `verify-f032-search.mjs` **35/35**, `verify-f072.mjs` **15/15** |
| Frontend completo (`vitest run frontend/tests/ --exclude **/*.spec.js --maxWorkers=2`) | **334/334** (63 archivos) |
| `backend/tests/geolocation/migrations.test.ts` | Estáticas locales **3/3** (2 de PostgreSQL omitidas porque apuntan fijas a `farmafind_f01_test`). **Confirmación CI:** hoy `.github/workflows/ci.yml` NO ejecuta `geolocation/migrations.test.ts` ni en `static-unit` (`f07 unit` no la incluye) ni en `postgres-rls` (solo corre F01, F02 y F03). |
| Copia temporal 3001/5174 (`http://127.0.0.1:5174/`, DB efímera `farmafind_f01_test_bbc504ed131c` con respaldo DEMO restaurado + migraciones + datos ficticios F02.2) | Encendida y comprobada: `/health` 200, web 200, búsqueda por marca `panadol` 2 exactas (`Panadol · Laboratorio Bago · tableta`), `paracetamol bago` 2 exactas, `aciclovir` 32 (datos restaurados DEMO), asistente `alternativa mas barata de amoxal 500 mg` (`caja x 30`) devuelve 2 tarjetas v2.1 (`Genfar`), `/plataforma/catalogo/acceso` sin MFA devuelve `FALTA_SEGUNDO_FACTOR`. |


## Cierre tras revisión de Andre (2026-11-29): O-1, O-2, hallazgo E2E del asistente y T020/T023

| Verificación | Resultado real |
|---|---|
| O-1 y O-2 en `ProposePending.jsx` + `f022-catalog-ui.test.jsx` (`dd01afe`) | Frontend completo **63/63 archivos · 335/335 pruebas**, `npm run check` verde |
| Hallazgo en E2E (`f081-experience.spec.js`): bucle en aclaración del asistente al convivir ofertas antiguas sin forma y nuevas con forma (`tableta`). Aprobada Opción A + caso mixto («Ver todas», sin botón para «sin forma») + seguro contra bucles (`4001a64`, `ab6c946`, solo TypeScript, sin tocar SQL) | Suite unitaria del asistente (F06.1, F06.2, F02.2 con casos obligatorios a, b, c, d, e): **18/18 archivos · 152/152 pruebas**, `npm run check` **358 archivos JS** |
| E2E `a11y.spec.js` contra `http://127.0.0.1:5174` (Redis de pruebas `6391`, nunca el de la DEMO) | **4/4 pasaron** (0 violaciones en 30 escaneos claro/oscuro) |
| E2E `f081-experience.spec.js` contra `http://127.0.0.1:5174` (Redis `6391`) | **8/8 pasaron**. Expectativas actualizadas sin quitar comprobaciones para convivir con la copia restaurada de la DEMO: (1) prefijo de autocompletado `para` → `paracetamol fic` porque la DEMO ya contiene `paracetamol` antes que `paracetamol ficticio`; (2) expresión de precio del asistente `S/ 9.90` → `S/ \d+\.\d{2}…Reservar` porque la DEMO tiene farmacias reales más baratas (`S/ 3.60`) que el `S/ 9.90` ficticio. |
| E2E `f022-catalog.spec.js` contra `http://127.0.0.1:5174` (Redis `6391`) | **3/3 pasaron** (subida CSV con `Vial`→`Inyectable`, O-1/O-2, proponer pendientes, aviso 2FA y alta 2FA en Mi perfil → Seguridad, axe sin violaciones en `/admin/catalogo/propuestas`, revisión de muestra y aprobación por lote, reimportación, búsqueda por marca y laboratorio con mayúscula inicial D-14) |
| E2E `f011-identity.spec.js` contra `http://127.0.0.1:5174` (Redis `6391`) | **6/6 pasaron** (45,2 s) |
| Aceptación T023 (`acceptance.md`) | `ACEPTO CON OBSERVACIONES — Andre, 2026-11-29` |
