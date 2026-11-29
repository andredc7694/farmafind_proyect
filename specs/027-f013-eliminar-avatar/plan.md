# Plan 027 — F01.3 · Eliminar el avatar del perfil

**Spec:** `spec.md` (borrador) · **Rama:** `feat/f013-eliminar-avatar` · **Fecha:** 2026-11-28

## Revisión constitucional
- VII/VIII (PostgreSQL y RLS): sin cambios en políticas ni permisos salvo retirar el UPDATE de la columna borrada; el rol de aplicación sigue sin BYPASSRLS; sin `CASCADE`.
- XIII (pruebas): migración en bases efímeras, `f01:rls`, unitarias/API de identidad, frontend; ensayo sobre una copia restaurada de la DEMO.
- XVIII: el SQL espera la aprobación de Andre antes de aplicarse a la DEMO. XX: solo datos ficticios.

## Dependencias encontradas (catálogo real de la DEMO, en solo lectura, y del código)
| Objeto | Qué se hace |
|---|---|
| Columna `f01.perfil_usuario.avatar_preset` (smallint, `011_staff_identity.sql`) | `DROP COLUMN … RESTRICT` |
| CHECK `perfil_usuario_avatar_preset_check` | `DROP CONSTRAINT` explícito |
| Permiso `UPDATE (avatar_preset)` de `f01_runtime` | `REVOKE UPDATE (avatar_preset)`; se repite el GRANT de las otras seis columnas (sin cambio) |
| `f01.get_own_profile()` (lo devuelve en RETURNS TABLE; `016_profile.sql`) | `DROP FUNCTION … RESTRICT` + `CREATE` con SECURITY DEFINER y `search_path = pg_catalog, f01`; `REVOKE ALL … FROM PUBLIC`; `GRANT EXECUTE … TO f01_auth` |
| `f01.update_own_profile(jsonb)` (lo escribe y acepta `avatarPreset`) | `CREATE OR REPLACE` (misma firma: conserva dueño y permisos) |
| Vistas, índices, disparadores, reglas, políticas | Ninguno usa la columna (consulta a `pg_depend` y `pg_policies`) |
| Otras funciones que leen `perfil_usuario` (`create_staff_account`, `list_staff`, `list_invitations`) | No usan el avatar; sin cambios |
| Backend: `ports.ts` (`OwnProfile`), `profile.ts` (validador), `profile-repository.ts` | Se quita el campo y su validación |
| Contrato `identity-staff.openapi.yaml` (`Profile`, `ProfileUpdate`) | Copia enmendada en la spec 027; `check-openapi-routes.mjs` apunta a ella |
| Pruebas: `f011-profile.http`, `f011-us5.rls`, `f011-migration.rls`, `migrations`, `frontend/tests/f011-profile` | Actualizadas; casos nuevos de rechazo y de catálogo |
| Pantalla: `Profile.jsx` | Se quita el selector |

## SQL
- `backend/migrations/f01/017_remove_avatar.sql` — foto del catálogo, cambios, comprobaciones en la misma transacción.
- `specs/027-f013-eliminar-avatar/sql/017_revert_avatar.sql` — reversión de último recurso (no es migración).
- `scripts/f01/verify-017.mjs` — `efimera` (catálogo completo antes/después), `ensayo <copia>` (sobre una copia restaurada), `revertir-efimera`, `comprobar <base>` (solo lectura).
- Hashes SHA-256 en `approval.md` (archivos con LF, `.gitattributes`).

## Aplicación a la DEMO (después de la aprobación del SQL, del PR y del merge)
1. Andre avisa que la DEMO puede detenerse.
2. Copia previa de las dos bases de la DEMO, dentro del contenedor TEST:
   `pg_dump -U f01_migrator -Fc -d farmafind_f01_test_d0570879cf41 -f …` y lo mismo para `farmafind_f01_test_0e5a2f669e60`, guardadas en `.cache/f025-docker/backups/…antes-f013_<fecha>.dump`; se comprueba con `pg_restore --list` (número de tablas).
3. Ensayo previo: restaurar esa copia en una base efímera nueva y ejecutar `node scripts/f01/verify-017.mjs ensayo <copia>`; borrarla.
4. Carpeta principal en `main` con el merge; `npm run build -w @farmafind/backend`.
5. `scripts/f025/demo-stop.ps1` y Andre arranca `scripts/f025/demo-run.ps1`: `prepare.mjs` aplica la única migración F01 pendiente (017) a la base técnica y a la manual, y corre `verify-rls`, `verify-application-commands` y `check-f04-rls`.
6. `node scripts/f01/verify-017.mjs comprobar farmafind_f01_test_d0570879cf41` (y la técnica), en solo lectura; foto de datos de la DEMO igual a la previa salvo el avatar.

## Reversión
- **Preferida:** detener la DEMO, restaurar la copia del paso 2 sobre una base efímera, verificarla y, con autorización de Andre, devolverla a la base de la DEMO (`pg_restore --clean --if-exists --exit-on-error`), junto con `git revert` del merge en una rama con PR. Recupera también los avatares.
- **Último recurso (sin copia):** `017_revert_avatar.sql` + código anterior. Devuelve el esquema exacto de 016 (probado), pero los avatares quedan en NULL.
