# Tasks: F09.0 — Preparación de la base de datos para uso real (Paso 3)

**Branch**: `feat/f090-base-datos-produccion` | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)
**Estado**: **Etapa 2B ejecutada el 2026-11-29.** T001–T012 completadas y verificadas en bases y contenedores efímeros (cero residuos, DEMO y `farmafind_f01_test` intactos). T013 (aceptación humana y merge a `main`) queda pendiente de revisión de Andre en el PR.
Formato: `T000: descripción (requisitos)`. Una casilla se marca solo con evidencia real.

---

## Fase 1 · Aprobación e incorporación de migraciones nuevas (tras visto bueno de Andre)

- [x] T001: Registrar aprobación humana de `spec.md`, `plan.md`, `tasks.md`, decisiones `D-01`–`D-08` y hashes SHA-256 en `approval.md` (aprobado por Andre el `2026-11-29`, commit `9cef22e`). (F090-FR-001..009)
- [x] T002: Copiar **literalmente** (verificando igualdad exacta de SHA-256 sobre LF) las 6 propuestas SQL aprobadas a `backend/migrations/`:
  - `f01/018_gate6_definer_hardening.sql` (`071A148C…815212`)
  - `f02/009_gate6_policy_owner.sql` (`16B918A0…E1F665`)
  - `f04/010_gate6_policy_owner.sql` (`8056F6DE…E23415`)
  - `f07/012_gate6_policy_owner.sql` (`E5AEDAE7…C201B3`)
  - `f025/018_production_readiness.sql` (`63F24A96…4C43FB`)
  - `f025/019_pharmacy_suspension.sql` (`A533F58C…07FA56`)
  Sin editar jamás ninguna de las 69 migraciones históricas aprobadas y sin `DROP ... CASCADE`. (F090-FR-001, FR-002, FR-003, FR-004, FR-008)
- [x] T003: Actualizar las listas cerradas de hashes de los migradores existentes (`F02_APPROVED`, `F07_APPROVED`, `reviewed` de `migrate-f025.ts`) solo añadiendo las migraciones nuevas aprobadas y sus SHA-256 (sin alterar ningún hash histórico). (F090-FR-004, FR-005)

## Fase 2 · Migrador único, arranque offline BOOT/GLO y backup/restore

- [x] T004: Crear el manifiesto cerrado completo (SHA-256 sobre LF de las 69 migraciones históricas + las 6 nuevas, con clasificación `(a)`/`(b)` de `f025`) y el comando único idempotente `scripts/db/migrate-all.mjs` expuesto como `npm run db:migrate`, junto con sus pruebas en `tests/bootstrap/migrate-all.test.mjs`. Soporta `--dry-run`, `--env=production|test`, `--provision-roles`, variables de entorno sin `127.0.0.1`/`55431` fijos, bloqueo estricto de bases DEMO y `farmafind_f01_test`, rechazo de `SUPERUSER`/`BYPASSRLS` en producción, manejo de `CREATE ON SCHEMA` temporal en PG 18 revocado antes de `COMMIT`, y post-verificación automática Gate 6. (F090-FR-005, SC-001)
- [x] T005: Crear el script offline `scripts/db/bootstrap-platform-admin.mjs` (`npm run db:bootstrap-admin`, variables de entorno, bloqueo de DEMO/`farmafind_f01_test`, expediente JSON con SHA-256, ejecución bajo `f01_bootstrap_executor` sin superusuario, idempotente, exige 2FA en el primer ingreso) y sus pruebas en `tests/bootstrap/bootstrap-platform-admin.test.mjs` (3/3 + ensayo real PG 18.6). (F090-FR-006)
- [x] T006: Crear los scripts locales de respaldo lógico cifrado y restauración (`scripts/db/backup.mjs`, `scripts/db/restore.mjs`, `npm run db:backup` / `npm run db:restore`, `pg_dump -Fc` + AES-256-GCM, retención 7+4+3, sin AWS/S3 ni secretos en logs) con pruebas en `tests/bootstrap/backup-restore.test.mjs` (4/4) y ensayo real de backup + restauración sobre base efímera PG 18.6 validando conteos exactos y Gate 6 (`0` violaciones). (F090-FR-007)

## Fase 3 · Backend y contrato de `F025-RF23` (suspensión y reactivación)

- [x] T007: Rutas HTTP y pantallas de suspensión y reactivación de farmacias (`GET /api/v1/platform/pharmacies`, `POST /api/v1/platform/pharmacies/:pharmacyId/suspend`, `POST /api/v1/platform/pharmacies/:pharmacyId/reactivate`, `GET /api/v1/platform/pharmacies/:pharmacyId/status-history`, `GET /api/v1/farmacias/:pharmacyId/estado`, `GET /api/v1/farmacias/suspendidas`) y vista `PlatformPharmacies.jsx` + vista bloqueada en `PharmacyPanel.jsx`. (F090-FR-008)
- [x] T008: Implementar casos de uso (`ManagePharmacySuspension`) y repositorio PostgreSQL (`PgPharmacySuspensionRepository`) invocando `f025.suspend_pharmacy` y `f025.reactivate_pharmacy` bajo `f01_runtime`, con invalidación post-commit de caché Redis F03. (F090-FR-008)
- [x] T009: Pruebas unitarias backend (`f025-suspension.test.ts`, 4/4), frontend (`pharmacy-suspension.test.jsx`, 2/2) y E2E Playwright (`frontend/tests/pharmacies/f025-suspension.spec.js`, 3/3 sobre `3001`/`5174` con su propio PostgreSQL 18.6 y Redis efímeros). (F090-FR-008, SC-003)

## Fase 4 · Corrección de `f05:rls`, regresión integral y aceptación humana

- [x] T010: Corrección D-08 en `backend/tests/notifications/notifications.rls.test.ts` (4/4 OK en base efímera) y ajuste D-01 (`mfa_verificada_at`) en fixtures F02.5/F07; agregado `pg_try_advisory_lock` en `scripts/db/migrate-all.mjs` (8/8 OK) y evidencia de `f025/009`, `013` y precreación `NOLOGIN` en `plan.md`. (F090-FR-009)
- [x] T011: Probado el migrador único de extremo a extremo sobre PostgreSQL 18.6 efímero sin superusuario (`NOSUPERUSER NOBYPASSRLS`), `--dry-run`, migración real, re-ejecución idempotente, `--provision-roles`, bloqueo de concurrencia `pg_try_advisory_lock`, BOOT/GLO offline, backup/restore real y verificación Gate 6 (`0` violaciones). (F090-SC-001, SC-002)
- [x] T012: Regresión completa en bases/contenedores efímeros: RLS F01 (149/149), F02 (21/21), F03 (9/9), F04 (37/37), F05 (4/4), F07 (9/9) y F025 (46/46); unitarias Spec 029 (21/21), F02 (15/15), F03 (37/37), F04 (48/48), F05 (8/8); `check` (371 archivos) y `build` en verde; E2E F025-RF23 (3/3) en verde. DEMO y `farmafind_f01_test` intactos; 0 contenedores efímeros sobrantes. (F090-SC-004)
- [ ] T013: Aceptación humana de Andre y merge del PR a `main` (**solo Andre decide**).
