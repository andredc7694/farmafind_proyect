# Evidence: Spec 036 — Venta por envase, fracción y unidad (Etapas `036b` y `036c`)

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

---

# Etapa `036c` — Reservas por nivel, búsqueda pública v4, FarmaIA y frontend (`T017`–`T035`)

**Fecha**: `2026-12-09`  
**Rama**: `feat/036c-venta-fraccionada` (worktree `.cache/wt-036c-venta-fraccionada` desde `main` `b2daf50`)  
**Alcance ejecutado**: `T017`–`T035` sin despliegue a producción (`T036` aceptación humana de Andre pendiente; despliegue conjunto `036b + 036c` requiere repetir `T015` sobre `pg_dump` fresco de producción y autorización aparte).

## 5. Verificación SHA-256 (LF) de SQL aprobado (`T017`–`T018`)

- `backend/migrations/f03/005_public_search_fractional.sql` — SHA-256 (LF): `2BCA4B549DECB7FD912F1E8DD502B17F41D28B4B0A2B0F4A14A4BB4B11C38EFE` (copia literal exacta).
- `backend/migrations/f07/013_search_fractional_location.sql` — SHA-256 (LF): `D5FC654AD0EFC6F5CDBD4CC951333B2D9BB5B5FF6322D4C849B07395E8337F01` (copia literal exacta).
- Registradas en `scripts/db/migrate-all.mjs` (**82 migraciones**), `backend/src/modules/busqueda/infrastructure/migrate.ts`, `tests/bootstrap/migrate-all.test.mjs` (**8/8**) y `backend/tests/geolocation/f071-migrations.test.ts` (**4/4**).

## 6. Verificación estática, compilación y contratos (`T033`)

| Verificación | Comando | Resultado real |
|---|---|---|
| TypeScript estricto + límites modulares | `npm run check` | **OK** (`387` archivos JS, TypeScript estricto y límites modulares correctos) |
| Arquitectura integrada | `node scripts/f00/check-architecture.mjs --integrated` | **OK** (`0` violaciones) |
| Compilación backend + frontend | `npm run build` | **OK** (`vite` 173 módulos + `tsc` sin errores) |
| Contratos OpenAPI | `verify:contracts`, `f011`, `f041`, `f081` | **OK** (`41` + `26` + `3` + `3` operaciones verificadas) |

## 7. Pruebas unitarias, API, RLS desde cero, concurrencia multinivel y regresión (`T021`, `T024`, `T026`, `T032`, `T033`)

| Suite | Alcance | Resultado real |
|---|---|---|
| `npm run test:f02:unit` | Reglas fraccionadas, importación, Spec 034 y F02 base | **8/8 archivos (35/35 pruebas)** OK |
| `npm run test:f03:unit` | Búsqueda pública, caché `v4`, sugerencias, seguridad y contratos | **14/14 archivos (37/37 pruebas)** OK |
| `npm run test:f04:unit` + `test:f04:api` | Reservas F04 / F04.1 / F08.1 (unitarias + HTTP) | **14/14 archivos (73/73 pruebas)** OK |
| `npm run test:f061:unit` + `test:f061:api` | FarmaIA Spec 035 + `fractional-comparison.unit.test.ts` (`T026`, sin cambios en fichas ni política clínica) | **17/17 archivos (189/189 pruebas)** OK |
| Suite unitaria completa de frontend (`frontend/tests/`, excl. `*.spec.js`) | Incluye `fractional-inventory`, `fractional-search`, `fractional-reservations` (`T032`, 8/8) y toda la regresión UI | **70/70 archivos (354/354 pruebas)** OK |
| RLS + concurrencia + guardia + actualización `77 -> 82` en PG 18.6 efímero (`127.0.0.1:55431`, 82 migraciones en orden de CI, Gate 6 = `0`) | `fractional-reservations.rls` (`T021`, 3/3 incl. 100 paralelas multinivel), `fractional-search.rls` (`T024`, 2/2 incl. `D-03`, `/opciones`, mínimo, caché `v4`), `fractional-inventory.rls` (6/6 incl. conversión `77 -> 82`), `stock-writers-base-units.guard` (3/3), `direct-import.rls` (Spec 034, 5/5), `f022-rls` (3/3), `reservations.rls` (13/13 incl. `AC05`), `public-projection.rls` (4/4) | **8/8 archivos (39/39 pruebas, 0 omitidas)** OK |

## 8. E2E Playwright en copia aislada (`T034`)

- **Runner**: `node scripts/f02/run-fractional-e2e.mjs` -> `frontend/tests/inventory/fractional-sale.spec.js` (contenedor Playwright `mcr.microsoft.com/playwright:v1.65.0-noble`).
- **Aislamiento**: API en `127.0.0.1:3001`, Vite en `127.0.0.1:5174`, PostgreSQL 18.6 efímero en `127.0.0.1:55432` (**82/82 migraciones**, **Gate 6 = `0` violaciones sobre 74 funciones `SECURITY DEFINER`**) y Redis 7 efímero propio en `127.0.0.1:16389`. DEMO (`3000/5173`), Redis `56379`, `farmafind_f01_test` y producción intactos.
- **Flujo verificado**: dueño ve stock desglosado (`23 cajas + 7 tabletas`) y aviso `Bajo mínimo (no publicada)` -> baja mínimo a `S/ 1.00` -> edita stock manual a `24 cajas + 5 tabletas` -> búsqueda pública muestra `Caja x100: S/ 40.00`, `Blíster x10: S/ 5.00`, `Tableta: S/ 1.50` y `Equivale a S/ 0.40 c/u (referencia)` sin exponer stock privado -> FarmaIA muestra opciones reales y precio referencial -> cliente selecciona `FRACCION` (`Blíster x10`), reserva `2` (`S/ 10.00`) -> dueño confirma y entrega -> inventario refleja exactamente `23 cajas + 85 tabletas` (`-20` unidades base).
- **Resultado real**: **1/1 pasado (`30.7 s`)**.

---

## 9. Ensayo `T015` sobre respaldo fresco de producción (`2026-12-09`, solo lectura en producción)

- **Respaldo `pg_dump -Fc` (fuera del repositorio)**: `farmafind-prod-pre-036-2026-12-09.dump` · tamaño **`1 113 406` bytes** (`1.06 MB`) · SHA-256: `69ABDF2FB2BFAF12E0EBC8B22F5695F8B2FF70C44EC31BA33F605E5FD087C996` · verificado con `pg_restore --list` (**`1 283`** entradas TOC) y `pg_restore` `exit=0`.
- **Entorno efímero aislado**: contenedor `postgres:18.6-bookworm` en `127.0.0.1:55433` con rol real no-superusuario `ff_migrator` (`superuser=false`, `bypassrls=false`), destruido por completo al finalizar. Producción y volumen de producción no fueron modificados.
- **`migrate-all --env=production --dry-run`**: exactamente **5 migraciones pendientes** (`f02/011_fractional_inventory.sql`, `f03/005_public_search_fractional.sql`, `f04/012_fractional_reservations.sql`, `f07/013_search_fractional_location.sql`, `f025/020_fractional_suspension.sql`), **5 migraciones TEST de `f025` excluidas** (`010`, `014`, `015`, `016`, `017`) y `72` ya aplicadas.
- **Aplicación sobre la copia**: `aplicadas=5 · omitidas=72 · excluidas=5 · roles=0` · **Gate 6 = `0` violaciones sobre 72 funciones `SECURITY DEFINER` activas**.
- **Las 5 aserciones de equivalencia**: `Aserción 1 = 0`, `Aserción 2 = 0`, `Aserción 3 = 0`, `Aserción 4 = 0`, `Aserción 5 = 0` (`0` discrepancias).
- **Conteos ANTES / DESPUÉS (`1 100` medicamentos, `1 100` filas de inventario, `1` reserva `PENDIENTE` + `1` `ENTREGADA`)**:
  - `FARMA_7`: `50/50` filas · físico `660/660` envases (`18 529` u. base) · comprometido `0/0` (`0` u. base) · disponible `660/660` (`18 529` u. base) -> `0` diff.
  - `FARMA YES`: `1 050/1 050` filas · físico `73 329/73 329` envases (`3 272 038` u. base) · comprometido `1/1` (`20` u. base) · disponible `73 328/73 328` (`3 272 018` u. base) -> `0` diff.
  - **Total global**: `1 100/1 100` filas · físico `73 989/73 989` (`3 290 567` u. base) · comprometido `1/1` (`20` u. base) · disponible `73 988/73 988` (`3 290 547` u. base) -> `0` diff.
- **Suspensión de farmacia de prueba con reservas activas (`f025.suspend_pharmacy`)**: `cantidad_fisica = 500`, `cantidad_comprometida = 210` (`2 ENVASE` = `200` u. base `PENDIENTE` + `1 FRACCION` = `10` u. base `CONFIRMADA`) -> tras suspender: `estado_nuevo = 'INACTIVA'`, `reservas_canceladas = 2`, ambas `CANCELADA` (`FARMACIA_SUSPENDIDA`), `cantidad_comprometida = 0`, `cantidad_fisica = 500` (intacta).
