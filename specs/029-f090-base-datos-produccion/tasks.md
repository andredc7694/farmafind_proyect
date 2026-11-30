# Tasks: F09.0 — Preparación de la base de datos para uso real (Paso 3)

**Branch**: `feat/f090-base-datos-produccion` | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)
**Estado**: **Decisiones `D-01`..`D-08` registradas el 2026-11-29 (`D-01..D-05, D-07, D-08 = A`; `D-06 = B`).** Ajustes `D-01` en `f07_012` y `f025_018`, fixtures 2FA de F02.5/F07 y corrección `D-08` en `notifications.rls.test.ts` verificados en bases efímeras. **Pendiente aprobación final de Andre sobre los 6 SQL ajustados antes de copiar nada a `backend/migrations/` ni construir el migrador único.**
Formato: `T000: descripción (requisitos)`. Una casilla se marca solo con evidencia real en `evidence.md`.

---

## Fase 1 · Aprobación e incorporación de migraciones nuevas (tras visto bueno de Andre)

- [ ] T001: Registrar aprobación humana de `spec.md`, `plan.md`, `tasks.md`, decisiones `D-01`–`D-08` y hashes SHA-256 en `approval.md`. Si alguna decisión (`D-01`–`D-05`) pide ajustes a los SQL propuestos, actualizar primero `specs/029-f090-base-datos-produccion/sql/`, reejecutar las pruebas efímeras y confirmar los nuevos SHA-256 antes de copiar nada. (F090-FR-001..009)
- [ ] T002: Copiar **literalmente** (verificando igualdad exacta de SHA-256 sobre LF) las 6 propuestas SQL aprobadas a `backend/migrations/`:
  - `f01/018_gate6_definer_hardening.sql`
  - `f02/009_gate6_policy_owner.sql`
  - `f04/010_gate6_policy_owner.sql`
  - `f07/012_gate6_policy_owner.sql`
  - `f025/018_production_readiness.sql`
  - `f025/019_pharmacy_suspension.sql`
  Sin editar jamás ninguna de las 69 migraciones históricas aprobadas y sin `DROP ... CASCADE`. (F090-FR-001, FR-002, FR-003, FR-004, FR-008)
- [ ] T003: Actualizar las listas cerradas de hashes de los migradores existentes (`F02_APPROVED`, `F07_APPROVED`, `reviewed` de `migrate-f025.ts`) solo añadiendo las migraciones nuevas aprobadas y sus SHA-256 (sin alterar ningún hash histórico). (F090-FR-004, FR-005)

## Fase 2 · Migrador único, arranque offline BOOT/GLO y backup/restore

- [ ] T004: Crear el manifiesto cerrado completo (SHA-256 sobre LF de las 69 migraciones históricas + las 6 nuevas, con clasificación `(a)`/`(b)` de `f025`) y el comando único idempotente `scripts/db/migrate-all.mjs` expuesto como `npm run db:migrate`. Debe soportar `--dry-run`, `--env=production|test`, `--provision-roles`, variables de entorno sin `127.0.0.1`/`55431` fijos, bloqueo estricto de bases DEMO y `farmafind_f01_test`, rechazo de `SUPERUSER`/`BYPASSRLS` en producción, manejo de `CREATE ON SCHEMA` temporal en PG 18 revocado antes de `COMMIT`, y post-verificación automática Gate 6. (F090-FR-005, SC-001)
- [ ] T005: Crear los scripts offline `scripts/db/bootstrap-platform-admin.mjs` y `scripts/db/grant-platform-capabilities.mjs` (variables de entorno, bloqueo de DEMO/`farmafind_f01_test`, expediente JSON con SHA-256, ejecución bajo `SET LOCAL ROLE f01_bootstrap_executor` sin superusuario) y documentar el runbook operativo de arranque BOOT/GLO + enrolamiento 2FA TOTP. (F090-FR-006)
- [ ] T006: Crear los scripts/runbook reproducibles de respaldo lógico cifrado y restauración (`scripts/db/backup.sh` / `restore-verify.sh` o equivalente Node multiplataforma, sin credenciales en argumentos ni en Git) y ejecutar una prueba real de backup + restauración sobre una base efímera nueva validando integridad SHA-256, Gate 6 (`0` violaciones), `FORCE RLS` y comportamiento de `f025.entorno_autorizado` ante cambio de nombre de base. (F090-FR-007)

## Fase 3 · Backend y contrato de `F025-RF23` (suspensión y reactivación)

- [ ] T007: Documentar el contrato OpenAPI de suspensión y reactivación de farmacias (`POST /api/v1/platform/pharmacies/:id/suspend`, `POST /api/v1/platform/pharmacies/:id/reactivate`, `GET /api/v1/platform/pharmacies/:id/status-history`) y el evento mínimo de `f025.farmacia_outbox_evento` para F05. (F090-FR-008)
- [ ] T008: Implementar casos de uso y repositorio PostgreSQL para `suspendPharmacy` y `reactivatePharmacy` invocando `f025.suspend_pharmacy` y `f025.reactivate_pharmacy`, con invalidación post-commit de la caché Redis F03 y publicación en el publicador de Outbox hacia F05 (sin impedir la transacción si F05 cae). (F090-FR-008)
- [ ] T009: Pruebas unitarias, de contrato y de PostgreSQL RLS reales para `F025-RF23`: 2FA obligatorio, anticonflicto (nunca farmacia propia o previa), motivo obligatorio, desaparición de búsquedas/mapa/horarios, bloqueo de nuevas reservas, cancelación atómica y liberación única de stock comprometido, bloqueo operativo de miembros, visibilidad de estado para el dueño, auditoría inmutable, outbox y reactivación. (F090-FR-008, SC-003)

## Fase 4 · Corrección de `f05:rls`, regresión integral y aceptación humana

- [ ] T010: Si Andre aprueba `D-08 A`, actualizar la línea 5 de `backend/tests/notifications/notifications.rls.test.ts` para aceptar bases efímeras `/^\/farmafind_f01_test_[a-f0-9]{12}$/` (igual que F01–F04) e incorporar `f05:rls` a `scripts/integration/review-all.ps1` y al workflow de CI. Si Andre aprueba `D-01 A`, actualizar sesiones de revisor en `scripts/f025/verify-*.mjs` y `scripts/f07/verify-f071-matrix.mjs` con `mfa_verificada_at`. (F090-FR-009)
- [ ] T011: Probar el migrador único de extremo a extremo sobre una base PostgreSQL 18 efímera nueva con rol migrador `NOSUPERUSER NOBYPASSRLS`, nombre real (no TEST) y `cluster_name = ''`: `--dry-run`, migración real, segunda corrida idempotente (`applied = 0`), `--provision-roles`, BOOT/GLO offline, ciclo F01–F07 + F025 + F025-RF23 y verificación Gate 6 (`0` violaciones). (F090-SC-001, SC-002)
- [ ] T012: Ejecutar la regresión completa de RLS (F01, F02/F02.1/F02.2, F03/F03.2, F04, F05 `f05:rls`, F07 y F025), unitarias, contratos, `check` y `build` sobre bases efímeras; confirmar que DEMO y `farmafind_f01_test` siguen intactas y registrar toda evidencia real en `evidence.md`. (F090-SC-004)
- [ ] T013: Revisión de convergencia (`convergence.md`) contra `spec.md` y aceptación humana de Andre en `acceptance.md` (**solo Andre decide**). Después, PR y merge a `main` según las reglas vigentes.
