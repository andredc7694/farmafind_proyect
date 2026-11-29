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
