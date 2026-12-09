# Propuestas SQL — Spec 036 (Venta por envase, fracción y unidad)

**Estado**: PROPUESTAS para revisión de Andre (**NO** copiadas a `backend/migrations/` ni aplicadas en ninguna base de datos).  
**Finales de línea**: estrictamente `LF` (`\n`, sin BOM UTF-8).  
**Política**: `0` migraciones aprobadas editadas, `0` `DROP ... CASCADE`, `0` `BYPASSRLS`, cumplimiento Gate 6 (`0` violaciones `SECURITY DEFINER`).

---

## Orden oficial de aplicación y hashes SHA-256 (LF)

`scripts/db/migrate-all.mjs` aplica los esquemas en el orden cerrado **`f01 -> f02 -> f03 -> f04 -> f05 -> f07 -> f025`** (una transacción por esquema):

| Orden | Archivo propuesta (`specs/036-venta-fraccionada/sql/`) | Destino tras aprobación (`backend/migrations/`) | Etapa | Propósito | SHA-256 (LF) |
|---:|---|---|---|---|---|
| 1 | `f02_011_fractional_inventory.sql` | `f02/011_fractional_inventory.sql` | `036b` | Solo DDL aditivo + funciones puras `f02.deduce_pack_units`/`f02.envase_label_for_form` + tabla `f02.configuracion_venta_farmacia` (RLS) + columnas nuevas en `f02.inventario` y `f02.movimiento` + CHECKs en `f02.importacion_incidencia`. No referencia `f03`/`f04`. | `E7987A71BF5218FE4350DCE0B00313B016DDAD59A72F40A9334B445D6C773442` |
| 2 | `f03_005_public_search_fractional.sql` | `f03/005_public_search_fractional.sql` | `036c` | Grants y política RLS de lectura para `f03_projection_owner`; crea funciones aditivas `f03.search_public_offers_fractional` (coordenadas `NULL`) y `f03.get_public_offer_options` sin exponer conteos privados de stock. | `2BCA4B549DECB7FD912F1E8DD502B17F41D28B4B0A2B0F4A14A4BB4B11C38EFE` |
| 3 | `f04_012_fractional_reservations.sql` | `f04/012_fractional_reservations.sql` | `036b` | Columnas aditivas en `f04.reserva`; **conversión atómica de datos existentes** (`f02.inventario` + `f04.reserva` a unidades base en solo envase) con **5 aserciones matemáticas obligatorias** (rollback automático ante cualquier diferencia); actualiza `guard_reservation_update`, `reserve_stock_level` (7 args), `reserve_stock` (6 args -> `ENVASE`) y `close_reservation_stock` (`unidades_base`). | `391F3924A5F57667225C62668BAA74A80EC2ED547CD772E84C84E61C80056390` |
| 4 | `f07_013_search_fractional_location.sql` | `f07/013_search_fractional_location.sql` | `036c` | Reemplaza únicamente `f03.search_public_offers_fractional` para devolver coordenadas solo cuando `estado_ubicacion = 'PUBLICADA_VERIFICADA'` (mismo patrón que `f07/011`). | `D5FC654AD0EFC6F5CDBD4CC951333B2D9BB5B5FF6322D4C849B07395E8337F01` |

---

## Notas clave de orden y ensayo en base efímera

1. **Por qué `f02/011` no convierte datos todavía y `f04/012` sí**:
   - En bases vacías (CI y pruebas), `f02` se aplica antes de que existan `f03` y `f04`. Mantener `f02/011` como DDL puro garantiza que nunca falle por dependencias hacia `f03`/`f04`.
   - En producción (con datos existentes), `f04/012` se aplica cuando `f02` ya tiene las columnas nuevas y `f04.reserva` ya existe, permitiendo convertir `f02.inventario` y `f04.reserva` juntas en **una sola transacción atómica** con verificación matemática inmediata.
2. **Protocolo de ensayo previo a producción** (detalle en `../quickstart.md`):
   - Respaldo lógico de producción fuera del repo -> restauración en base efímera `farmafind_f01_test_<12hex>` -> foto de conteos previa por farmacia -> `db:migrate --env=test --dry-run` -> `db:migrate --env=test` -> verificación de 0 diferencias en físico/comprometido/disponible + Gate 6 = `0` -> eliminación de la base efímera.
   - Nunca tocar producción, `.env.production`, `farmafind_f01_test` ni las bases DEMO.
3. **Dependencia de decisiones abiertas**:
   - Si Andre elige `D-01 = B` o `C` (en lugar de `A`), solo se ajustará la condición de rol de `f02.can_manage_sale_settings` en `f02_011` y se recalculará su SHA-256 antes de aprobar.
   - Si Andre elige `D-03 = B` o `C` (en lugar de `A`), solo se ajustará el filtro `WHERE` de precio en `f03_005` y `f07_013` y se recalcularán sus SHA-256 antes de aprobar.
