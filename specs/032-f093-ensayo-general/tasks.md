# Tasks: F09.3 — Ensayo general local «como producción» (Paso 6)

**Rama:** `feat/f093-ensayo-general` | **Spec:** [spec.md](spec.md) | **Plan:** [plan.md](plan.md)

- [x] T001: Agregar notas del paso 8 a `specs/031-f092-sistema-internet/plan.md` y redactar `spec.md`, `plan.md` y `tasks.md` de Spec 032.
- [ ] T002: Crear scripts reutilizables en `scripts/rehearsal/` (`nginx.conf`, `k6-ac02-ac03.js`, `run-rehearsal.mjs`).
- [ ] T003: Ejecutar el ensayo general completo (arranque desde cero, AC02/AC03 con nginx + k6 + caída de instancia, AC08 caída/recuperación de Notificaciones, AC09 métricas reales) con cero residuos.
- [ ] T004: Incorporar suites RLS de F04, F05, F07 y F025 en `.github/workflows/ci.yml` (< 10 min), push y abrir PR hacia `main` sin merge.
