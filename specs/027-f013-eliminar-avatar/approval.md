# Aprobaciones 027 — F01.3 · Eliminar el avatar del perfil

## 2026-11-28 · Pedido de Andre
Bloque C: eliminar por completo el avatar del perfil (base de datos, backend, contrato, pruebas y pantalla), sin dejar ninguna existencia ni relación. Rama `feat/f013-eliminar-avatar` en `.cache/wt-<rama>`; spec 027. Sin SQL en la DEMO ni en `farmafind_f01_test`; solo bases efímeras. Prohibido `DROP … CASCADE`. No tocar el ícono del asistente. Los documentos de la spec 014 no se reescriben.
Paso 1: spec, plan, tasks y SQL; migraciones y pruebas en bases efímeras (`f01:rls`, identidad, frontend); commit y parar. Sin PR.

## SQL para revisar (SHA-256 sobre LF)
| Archivo | SHA-256 |
|---|---|
| `backend/migrations/f01/017_remove_avatar.sql` | `2B391473987B9676FBEA5C115C0EF13A7A8335282074C3B6948ABAB970E83F23` |
| `specs/027-f013-eliminar-avatar/sql/017_revert_avatar.sql` (no es migración) | `AF245A0403BE945BDB671B66BF4FDBCC807A5E759C3FB6EEF8962B936C24FE7D` |

## Pendiente
- Aprobación de spec, plan, tasks, los dos SQL (por hash) y la decisión D-01 (recomendación: A, 400).
