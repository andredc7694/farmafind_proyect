# Evidence: Spec 036 — Venta por envase, fracción y unidad (Etapa `036b`)

**Fecha**: `2026-12-09`  
**Rama**: `feat/036-venta-fraccionada` (worktree `.cache/wt-036-venta-fraccionada`)  
**Alcance ejecutado**: Etapa `036b` (`T001`–`T016`), sin despliegue a producción (`f03_005` y `f07_013` reservados para `036c`).

---

## 1. Gobernanza y verificación SHA-256 (LF) de SQL aprobado (`T001`–`T003`)

- **Enmienda constitucional**: `.specify/memory/constitution.md` actualizada a `v3.2.0` (`2026-12-09`) y aprobación registrada en `specs/036-venta-fraccionada/approval.md`.
- **Copias literales verificadas antes de copiar a `backend/migrations/`**:
  - `backend/migrations/f02/011_fractional_inventory.sql` — SHA-256 (LF): `EF7D68A00CA196DCAE46E4E1668D8B186C74CF8887E50C74BCD7223696313B9A` (coincidencia exacta).
  - `backend/migrations/f04/012_fractional_reservations.sql` — SHA-256 (LF): `DEA52108CC826856D4585D1D472CECA7CCEDB11DF78F5C7F8654B31A6AF5D9C5` (coincidencia exacta).
  - `backend/migrations/f025/020_fractional_suspension.sql` — SHA-256 (LF): `FCA86DF9EA5E2BF382E2E9A8DB317E4D5CBB8BC41DB07405ADCEAC5FAB917CE7` (coincidencia exacta; NO excluida en `F025_PRODUCTION_EXCLUDED`).
- **Migraciones NO copiadas (reservadas para `036c`)**: `specs/036-venta-fraccionada/sql/f03_005_public_search_fractional.sql`, `specs/036-venta-fraccionada/sql/f07_013_search_fractional_location.sql`.
- **Manifiesto cerrado**: `scripts/db/migrate-all.mjs` actualizado a **80 migraciones** (`tests/bootstrap/migrate-all.test.mjs`: **8/8** en verde).

---

## 2. Verificación estática, arquitectura, compilación y contratos (`T016`)

| Verificación | Comando | Resultado real |
|---|---|---|
| TypeScript estricto + límites modulares | `npm run check` | **OK** (`382` archivos JS, TypeScript estricto y límites modulares correctos) |
| Arquitectura integrada | `node scripts/f00/check-architecture.mjs --integrated` | **OK** (`0` violaciones) |
| Compilación backend + frontend | `npm run build` | **OK** (`vite` 171 módulos + `tsc` sin errores) |
| Contratos OpenAPI | `verify:contracts`, `f011`, `f041`, `f081` | **OK** (`41` + `26` + `3` + `3` operaciones verificadas) |

---

## 3. Pruebas unitarias, RLS, concurrencia, guardia `T014b` y regresión (`T005`, `T010`, `T014`, `T014b`, `T016`)

| Suite | Alcance | Resultado real |
|---|---|---|
| `npm run test:f02:unit` | Incluye `fractional-rules.unit.test.ts` (`T005`), `fractional-import.unit.test.ts` (`T010`), `direct-import.unit.test.ts` (Spec 034) y F02 base | **8/8 archivos (35/35 pruebas)** OK |
| `column-detector-034`, `gemini-column-advisor`, `xlsx-normalizer`, `f021-*`, `f022-*` | Regresión Spec 034a + F02.1 + F02.2 (incluido `FAR001` 1 000 filas) | **12/12 archivos (41/41 ejecutadas, 2 skipped)** OK |
| `npm run test:f04:unit` + `test:f04:api` + `reservations/migrations.test.ts` | Regresión F04 / F04.1 / F08.1 | **15/15 archivos (78/78 pruebas)** OK |
| `npm run test:f061:unit` + `test:f061:api` | Regresión FarmaIA Spec 035 (fichas + política clínica) | **16/16 archivos (186/186 pruebas)** OK |
| `tests/bootstrap/migrate-all.test.mjs` | Manifiesto cerrado de 80 migraciones + SHA-256 + exclusiones | **1/1 archivo (8/8 pruebas)** OK |
| `backend/tests/inventario/fractional-inventory.rls.test.ts` (`T014`) | PG efímero (80 migraciones, orden CI, Gate 6 = 0): paridad TS/SQL (22 casos), RLS `configuracion_venta_farmacia` (`D-01 = A` + aislamiento), importación directa/conciliación/manual/`summary`/`replaceLegacy`/aislamiento admin, `PgExpirationWorker` + `f025.suspend_pharmacy` en `unidades_base`, concurrencia multinivel (100 solicitudes `ENVASE`+`FRACCION`+`UNIDAD`, `0` sobreasignación, `0` negativo) y conversión atómica 77 -> 80 con 5 aserciones | **6/6 pruebas** OK |
| `backend/tests/inventario/stock-writers-base-units.guard.test.ts` (`T014b`) | Guardia estática (`backend/src` + `f04/012` + `f025/020`) y guardia dinámica sobre los 8 escritores de stock en `tableta x 100` | **3/3 pruebas** OK |
| `backend/tests/inventory/direct-import.rls.test.ts` | Regresión RLS Spec 034b (incluye `FAR001` 1 000 filas, 2FA, desactivación y `f04.reserve_stock`) | **5/5 pruebas** OK |
| `rls-foundation.test.ts`, `f022-rls.test.ts`, `reservations.rls.test.ts` | Regresión RLS F02, F02.2 y F04 (incluye `AC05` 100 concurrentes, carreras cancelar/expirar y entregar/expirar) | **3/3 archivos (31/31 pruebas)** OK |

---

## 4. Ensayo obligatorio de migración y suspensión en base efímera (`T015`)

- **Respaldo utilizado**: `farmafind_f01_test_d0570879cf41-antes-f02920261130.dump` (SHA-256: `E8B3F103232CC4120756751CCE89715173D8FECA30F27EB9C641FF299BBBC468`, respaldo `pg_dump` más reciente disponible localmente en `.cache/f025-docker/backups/`; **nota**: no existe archivo `pg_dump` de producción ni clave SSH configurada en esta PC, por lo que antes del futuro despliegue `036b + 036c` en producción deberá repetirse este mismo ensayo sobre un `pg_dump` recién tomado de Lightsail).
- **Base efímera aislada**: `farmafind_f01_test_3142631e9d55` en `127.0.0.1:55431` (eliminada junto a su rol temporal al terminar; producción, `.env.production`, `farmafind_f01_test` y bases DEMO intactas).
- **Ejecución del migrador**: `pg_restore` `exit=0` -> `--dry-run` detectó `11` pendientes -> ejecución real aplicó `11` migraciones (incluidas `f02/011`, `f04/012` y `f025/020`) con **Gate 6 = `0` violaciones**.

### Conteos agregados ANTES y DESPUÉS (5 farmacias, 518 medicamentos, 2 545 filas de inventario, 1 reserva `ENTREGADA`)

| Farmacia (anon.) | Filas antes / después | Físico (envases) antes / después | Comprometido (envases) antes / después | Disponible (envases) antes / después | Físico (u. base) después | Resultado |
|---|---:|---:|---:|---:|---:|---|
| Farmacia-01 | 510 / 510 | 6 379 / 6 379 | 0 / 0 | 6 379 / 6 379 | 6 379 | Exacto (`0` diff) |
| Farmacia-02 | 515 / 515 | 6 987 / 6 987 | 0 / 0 | 6 987 / 6 987 | 6 987 | Exacto (`0` diff) |
| Farmacia-03 | 505 / 505 | 6 904 / 6 904 | 0 / 0 | 6 904 / 6 904 | 6 904 | Exacto (`0` diff) |
| Farmacia-04 | 518 / 518 | 6 556 / 6 556 | 0 / 0 | 6 556 / 6 556 | 6 556 | Exacto (`0` diff) |
| Farmacia-05 | 497 / 497 | 6 524 / 6 524 | 0 / 0 | 6 524 / 6 524 | 6 524 | Exacto (`0` diff) |
| **Total global** | **2 545 / 2 545** | **33 350 / 33 350** | **0 / 0** | **33 350 / 33 350** | **33 350** | **Exacto (`0` diff)** |

> Complementariamente, la prueba de conversión 77 -> 80 de `T014` validó la misma migración sobre productos divisibles con reservas activas (`tableta x 100`: `10` físico / `2` comprometido -> `1 000` / `200` u. base; `capsula x 30`: `5` / `1` -> `150` / `30` u. base; `jarabe`, `crema` y forma vacía -> factor `1`), también con `0` diferencias por farmacia.

### Las 5 aserciones de migración + Gate 6

1. **Aserción 1 (equivalencia por producto)**: `0` discrepancias (`2 545/2 545`).
2. **Aserción 2 (equivalencia agregada por farmacia)**: `0` discrepancias (`5/5` farmacias).
3. **Aserción 3 (paridad de reservas activas)**: `0` discrepancias.
4. **Aserción 4 (formas solo envase con `unidades_por_envase <> 1`)**: `0`.
5. **Aserción 5 (todos los productos existentes estrictamente solo envase)**: `0`.
6. **Gate 6 (`SECURITY DEFINER`)**: `0` violaciones.

### Ensayo obligatorio de suspensión con reservas activas sobre la base efímera migrada

- **Escenario**: farmacia de prueba activa sobre producto `tableta x 100` (`cantidad_fisica = 500`), con 2 reservas activas: `1 PENDIENTE` de `2 cajas` (`200` `unidades_base`) + `1 CONFIRMADA` de `1 blíster` (`10` `unidades_base`) -> `cantidad_comprometida = 210`.
- **Resultado de `f025.suspend_pharmacy`**:
  - `estado_nuevo = 'INACTIVA'`, `reservas_canceladas = 2`.
  - Ambas reservas pasaron a `CANCELADA` con `motivo_cierre = 'FARMACIA_SUSPENDIDA'`.
  - `cantidad_comprometida`: `210 -> 0` (liberó `unidades_base` exactas, `0` residual).
  - `cantidad_fisica`: `500 -> 500` (intacta).
  - Eventos Outbox `RESERVA_CANCELADA` registrados con `baseUnits = [200, 10]`.
