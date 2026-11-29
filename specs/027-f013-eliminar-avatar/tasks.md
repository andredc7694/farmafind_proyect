# Tasks 027 — F01.3 · Eliminar el avatar del perfil

Casilla marcada solo con evidencia real en `evidence.md`. El Paso 1 (pedido por Andre el 2026-11-28) incluye preparar y probar en bases efímeras; nada se aplica a la DEMO.

## Fase 1 — Base de datos
- [X] T001 Inventario de dependencias del avatar en el código y en el catálogo real de la DEMO (solo lectura) (FR-001/002).
- [X] T002 `backend/migrations/f01/017_remove_avatar.sql`: funciones recreadas, permiso por columna, CHECK y columna, sin CASCADE, con comprobaciones en la transacción (FR-001–003).
- [X] T003 `scripts/f01/verify-017.mjs` (efímera, ensayo, reversión, comprobación en solo lectura) (SC-001/002).
- [X] T004 Reversión `specs/027-f013-eliminar-avatar/sql/017_revert_avatar.sql`, probada en base efímera.

## Fase 2 — Backend y contrato
- [X] T005 Quitar el avatar de `OwnProfile`, del validador y del repositorio; `avatarPreset` → 400 (FR-004, D-01 A).
- [X] T006 Contrato enmendado en `contracts/` de la spec 027 y verificador apuntando a él (FR-005).

## Fase 3 — Pantalla
- [X] T007 Quitar el selector de `Profile.jsx` (FR-006).

## Fase 4 — Pruebas y documentos
- [X] T008 Pruebas: `f011-profile.http`, `f011-us5.rls` (catálogo y rechazo), `f011-migration.rls`, `migrations`, `frontend/tests/f011-profile` (SC-003).
- [X] T009 Ejecutar `check`, contratos, F01 unit/api/rls, frontend, verificación efímera y ensayo sobre copia de la DEMO; registrar en `evidence.md`.
- [X] T010 Documentos de esta rama: `ESTADO.md` (merge de F08.2 y limpieza) y `CLAUDE.md` (estado de F02.5).
- [X] T011 **Aprobación de Andre** de spec, plan, tasks, SQL (hashes) y D-01. — aprobada el 2026-11-28 (ver `approval.md`).
- [X] T012 PR y merge (CI en verde, MERGEABLE, CLEAN, sin secretos).
- [X] T013 Aplicación a la DEMO según `plan.md` (copia previa, ensayo, reinicio por Andre, comprobación en solo lectura) — **solo con autorización expresa**.
- [X] T014 Aceptación: «Aceptado por Andre el 2026-11-28 tras revisar en la DEMO que el avatar ya no aparece y que guardar nombre y teléfono funciona».
