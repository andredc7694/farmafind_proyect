# Propuestas SQL — Spec 036 (Venta por envase, fracción y unidad)

**Estado**: PROPUESTAS para revisión final de Andre (**NO** copiadas a `backend/migrations/` ni aplicadas en ninguna base de datos).  
**Decisiones confirmadas por Andre (2026-12-09)**: `D-01 = A`, `D-02 = A`, `D-03 = A`, `D-04 = A`, `D-05 = A` (enmienda `v3.2.0` aprobada para aplicar al iniciar `036b`, aún sin aplicar).  
**Finales de línea**: estrictamente `LF` (`\n`, sin BOM UTF-8).  
**Política**: `0` migraciones aprobadas editadas, `0` `DROP ... CASCADE`, `0` `BYPASSRLS`, cumplimiento Gate 6 (`0` violaciones `SECURITY DEFINER`).

---

## Orden oficial de aplicación y hashes SHA-256 (LF)

`scripts/db/migrate-all.mjs` aplica los esquemas en el orden cerrado **`f01 → f02 → f03 → f04 → f05 → f07 → f025`** (una transacción por esquema):

| Orden | Archivo propuesta (`specs/036-venta-fraccionada/sql/`) | Destino tras aprobación (`backend/migrations/`) | Etapa | Propósito | SHA-256 (LF) |
|---:|---|---|---|---|---|
| 1 | `f02_011_fractional_inventory.sql` | `f02/011_fractional_inventory.sql` | `036b` | Solo DDL aditivo + funciones puras `f02.deduce_pack_units`/`f02.envase_label_for_form` + tabla `f02.configuracion_venta_farmacia` (RLS, `D-01 = A`) + columnas nuevas en `f02.inventario`, `f02.movimiento` y `f02.importacion_fila` (importación por conciliación y directa) + CHECKs en `f02.importacion_incidencia`. No referencia `f03`/`f04`/`f025`. | `EF7D68A00CA196DCAE46E4E1668D8B186C74CF8887E50C74BCD7223696313B9A` |
| 2 | `f03_005_public_search_fractional.sql` | `f03/005_public_search_fractional.sql` | `036c` | Grants y política RLS de lectura para `f03_projection_owner`; crea funciones aditivas `f03.search_public_offers_fractional` (coordenadas `NULL`, filtro `D-03 = A`) y `f03.get_public_offer_options` sin exponer conteos privados de stock. | `2BCA4B549DECB7FD912F1E8DD502B17F41D28B4B0A2B0F4A14A4BB4B11C38EFE` |
| 3 | `f04_012_fractional_reservations.sql` | `f04/012_fractional_reservations.sql` | `036b` | Columnas aditivas en `f04.reserva`; **conversión atómica de datos existentes** (`f02.inventario` + `f04.reserva` a unidades base en solo envase) con **5 aserciones matemáticas obligatorias** (rollback automático ante cualquier diferencia); actualiza `guard_reservation_update` (preservando `f025_suspension_executor`), `reserve_stock_level` (7 args), `reserve_stock` (6 args → `ENVASE`) y `close_reservation_stock` (`unidades_base`). | `DEA52108CC826856D4585D1D472CECA7CCEDB11DF78F5C7F8654B31A6AF5D9C5` |
| 4 | `f07_013_search_fractional_location.sql` | `f07/013_search_fractional_location.sql` | `036c` | Reemplaza únicamente `f03.search_public_offers_fractional` para devolver coordenadas solo cuando `estado_ubicacion = 'PUBLICADA_VERIFICADA'` (mismo patrón que `f07/011`). | `D5FC654AD0EFC6F5CDBD4CC951333B2D9BB5B5FF6322D4C849B07395E8337F01` |
| 5 | `f025_020_fractional_suspension.sql` | `f025/020_fractional_suspension.sql` | `036b` | **Migración de producción (NO excluida en `F025_PRODUCTION_EXCLUDED`)**: otorga `GRANT SELECT (unidades_base)` en `f04.reserva` a `f025_suspension_executor`, actualiza `f025.suspend_pharmacy` para restar `v_res.unidades_base` de `cantidad_comprometida` y reafirma `f04.guard_reservation_update()` (inmutabilidad 036 + cancelación por suspensión tras `f025/019` en bases vacías). | `FCA86DF9EA5E2BF382E2E9A8DB317E4D5CBB8BC41DB07405ADCEAC5FAB917CE7` |

---

## Regla de despliegue y ensayo obligatorio en base efímera

1. **Despliegue atómico de `036b`**: `f02/011`, `f04/012`, `f025/020` y **todo el código que escribe o lee stock en unidades base** (importación directa, importación por conciliación, edición manual, `replaceLegacy`, worker de expiración, suspensión de farmacia y lectura/resumen de inventario) **DEBEN salir en el MISMO despliegue de `036b`**.
2. **Por qué `f025/020` es obligatoria junto a `f02/011` y `f04/012`**:
   - En `f025/019_pharmacy_suspension.sql`, `f025.suspend_pharmacy` restaba `v_res.cantidad` (envases) de `f02.inventario.cantidad_comprometida`. Tras la conversión a unidades base, eso dejaría comprometido residual (p. ej. `99` tabletas bloqueadas al suspender una reserva de `1` caja x `100`).
   - Además, en bases vacías `f025/019` se ejecuta después de `f04/012` y sobrescribe `f04.guard_reservation_update()`; `f025/020` corre al final y garantiza un único estado final coherente tanto en bases vacías como en producción.
3. **Ensayo obligatorio previo al despliegue** (ver `../quickstart.md`):
   - Restaurar copia de producción en base efímera `farmafind_f01_test_<12hex>`, ejecutar el migrador único, comprobar `0` diferencias en físico/comprometido/disponible + Gate 6 = `0`, **y suspender una farmacia de prueba con reservas activas** comprobando que todas sus reservas se cancelan y `cantidad_comprometida` libera exactamente `unidades_base` hasta quedar en `0`.
