# Evidencia 027 — F01.3 · Eliminar el avatar del perfil

Todo en la carpeta aparte `.cache/wt-feat-f013-eliminar-avatar`. Ningún SQL aplicado a la DEMO ni a `farmafind_f01_test`.

## Lectura de la DEMO (solo lectura, `BEGIN TRANSACTION READ ONLY`, 2026-11-28)
| Base | Perfiles | Con avatar (se pierden) | Última migración F01 |
|---|---|---|---|
| `farmafind_f01_test_d0570879cf41` (DEMO) | 3 | **2** | `016_profile.sql` |
| `farmafind_f01_test_0e5a2f669e60` (técnica de la DEMO) | 2 | 0 | `016_profile.sql` |

Catálogo: columna `avatar_preset` + CHECK `perfil_usuario_avatar_preset_check`; UPDATE por columna de `f01_runtime` (incluye `avatar_preset`); funciones `get_own_profile()` y `update_own_profile(jsonb)` (dueño `f01_migrator`, SECURITY DEFINER, `search_path=pg_catalog, f01`, EXECUTE solo `f01_auth`); 3 políticas de perfil; ninguna vista, índice, disparador ni regla sobre la columna.

## Pruebas (resultado real)
| Prueba | Resultado |
|---|---|
| `verify-017.mjs efimera` (001–016, 2 perfiles con avatar, 017) | catálogo idéntico salvo la columna y su CHECK: 33 políticas, 19 tablas RLS, 31 funciones, 141 permisos de tabla, 720 de columna, 135 columnas, 216 restricciones, 41 índices, 12 roles; datos de perfil intactos; segunda pasada no aplica nada |
| Primer intento de la misma verificación | **detenido por la comprobación interna de 017** («cambiaron permisos de tabla»: la tabla temporal de la foto aparecía en «después»); toda la migración se revirtió; se excluyeron los esquemas `pg_temp` y se repitió |
| Ensayo sobre copia restaurada de la DEMO (`pg_dump`/`pg_restore`, 59 tablas y 17 023 filas idénticas) | 017 aplicada; 3 perfiles, 2 avatares perdidos; idénticos: 142 políticas, 59 tablas RLS, 64 funciones, 499 permisos de tabla, 3 054 de columna, 466 columnas, 744 restricciones, 138 índices, 9 disparadores, 12 roles; `comprobar` en solo lectura correcto. Copia y volcado borrados |
| `verify-017.mjs revertir-efimera` | esquema idéntico al de 016 (incluidos cuerpos de funciones y migraciones registradas) |
| `npm run check` | correcto (345 archivos) |
| `npm run verify:contracts` | 41 operaciones (con el contrato de la spec 027) |
| `test:f01:unit` | 113/114: falla `f011-mailbox.unit` «rechaza directorios fuera de .cache» **solo por la carpeta aparte** (su ruta contiene `.cache`); en la carpeta principal pasa 5/5 |
| `test:f01:api` | 129/129 |
| `test:f01:rls` (clúster TEST 55431, base origen efímera) | **149/149** (22 archivos). Una corrida anterior tuvo 2 fallos: mi prueba nueva usaba una cuenta a la que otra prueba cambia la clave (corregido) y un fallo intermitente de tiempo en us4/us5 que no se repitió (2 corridas seguidas 17/17) |
| Frontend `vitest run frontend/tests` | **315/315** (59 archivos) |

Bases efímeras creadas y borradas: `…9179e7f3d918`, `…96fac2c8f248`, `…6d0f36e0473f`, la de ensayo `…5e69612bdd26`, la origen `…c6aaa189268b` y las de cada suite RLS. Al terminar quedan solo las bases previas del clúster.

## Integración y aplicación a la DEMO (2026-11-28)
- PR #25 fusionado con merge commit `15831fa` (CI 4/4 en verde, MERGEABLE, CLEAN, sin secretos, rama conservada). En CI: `f01:unit` **114/114** (incluida `f011-mailbox`, que en la carpeta aparte fallaba por la ruta) y `f01:rls` **149/149**.
- Copias previas en `.cache/f025-docker/backups/`: `farmafind_f01_test_d0570879cf41_antes-f013_20261128.dump` (1 046 361 bytes) y `farmafind_f01_test_0e5a2f669e60_antes-f013_20261128.dump` (1 018 789 bytes); `pg_restore --list` correcto (59 tablas con datos); ensayo restaurando cada una en una base efímera, correcto.
- Datos sin cambios entre la copia y el apagado (59 tablas en cada base). DEMO apagada con `demo-stop.ps1` con permiso de Andre; carpeta principal en `main` `15831fa`; arranque hecho por Andre con `demo-run.ps1`.
- **Primer arranque interrumpido:** falló «regresión F04 RLS» porque Andre detuvo por accidente el contenedor de PostgreSQL desde Docker Desktop. La 017 ya estaba en la base técnica y todavía no en la de la DEMO. La misma verificación, repetida, pasó 37/37. Con autorización de Andre se borraron solo la base `farmafind_f01_test_75bcab1bbfd2` y el rol `f041_test_75bcab1bbfd2` que dejó la corrida interrumpida. El segundo arranque terminó bien.
- `verify-017.mjs comprobar` (solo lectura) correcto en las dos bases. `3000/health`, `5173`, `/mi-perfil` y `/api/v1/auth/csrf` responden 200; la pantalla servida y el backend compilado no mencionan el avatar.
- Datos contra la copia previa (restaurada en bases efímeras, ya borradas), sin contar `avatar_preset`: base técnica 58/59 tablas idénticas (solo +1 fila en `schema_migrations`); DEMO 55/59 idénticas, con +1 en `schema_migrations`, +1 sesión, +1 auditoría de acceso y 1 perfil modificado (nombre y teléfono antes vacíos).
- Andre guardó su nombre en «Mi perfil» y confirmó que el avatar ya no aparece; comprobado en la base en solo lectura.
- Pérdida prevista y aceptada: 2 valores de avatar en la DEMO.
