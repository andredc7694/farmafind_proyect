# Aprobaciones 027 — F01.3 · Eliminar el avatar del perfil

## 2026-11-28 · Pedido de Andre
Bloque C: eliminar por completo el avatar del perfil (base de datos, backend, contrato, pruebas y pantalla), sin dejar ninguna existencia ni relación. Rama `feat/f013-eliminar-avatar` en `.cache/wt-<rama>`; spec 027. Sin SQL en la DEMO ni en `farmafind_f01_test`; solo bases efímeras. Prohibido `DROP … CASCADE`. No tocar el ícono del asistente. Los documentos de la spec 014 no se reescriben.
Paso 1: spec, plan, tasks y SQL; migraciones y pruebas en bases efímeras (`f01:rls`, identidad, frontend); commit y parar. Sin PR.

## SQL para revisar (SHA-256 sobre LF)
| Archivo | SHA-256 |
|---|---|
| `backend/migrations/f01/017_remove_avatar.sql` | `6E9570C9BDF9BF613A19B6E06D7FA38539C9521A992FA2FB9E22920C1C1E1C48` |
| `specs/027-f013-eliminar-avatar/sql/017_revert_avatar.sql` (no es migración) | `AF245A0403BE945BDB671B66BF4FDBCC807A5E759C3FB6EEF8962B936C24FE7D` |

## 2026-11-28 · Aprobación
- Andre: «Apruebo la spec 027-f013-eliminar-avatar (spec, plan y tasks, commit 5f4670d)» con:
  - `backend/migrations/f01/017_remove_avatar.sql`, SHA-256 `6E9570C9BDF9BF613A19B6E06D7FA38539C9521A992FA2FB9E22920C1C1E1C48`;
  - `specs/027-f013-eliminar-avatar/sql/017_revert_avatar.sql`, SHA-256 `AF245A0403BE945BDB671B66BF4FDBCC807A5E759C3FB6EEF8962B936C24FE7D` (**solo como último recurso**);
  - **`avatarPreset` se rechaza con 400** (D-01 = A).
- Condición: si algún SQL cambia aunque sea en un byte, detenerse y pedir aprobación de nuevo.
- Autoriza: PR y merge con merge commit (solo si MERGEABLE, CLEAN, CI en verde y sin secretos), copia `pg_dump` de las dos bases de la DEMO y ensayo. **Apagar la DEMO requiere preguntarle antes.**

## Pendiente
- Aceptación final de Andre tras revisar la DEMO (T014).

## 2026-11-28 · Aceptación (T014)
- «Aceptado por Andre el 2026-11-28 tras revisar en la DEMO que el avatar ya no aparece y que guardar nombre y teléfono funciona».
- Autoriza cerrar con un PR pequeño (carpeta aparte) y merge con merge commit si está MERGEABLE, CLEAN, con CI en verde y sin secretos.
