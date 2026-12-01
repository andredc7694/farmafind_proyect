# Plan técnico: F09.3 — Ensayo general local «como producción» (Paso 6)

**Rama:** `feat/f093-ensayo-general` | **Spec:** [spec.md](spec.md) | **Fecha:** 2026-11-30

1. **Scripts reutilizables en `scripts/rehearsal/`:**
   - `scripts/rehearsal/nginx.conf`: upstream con `host.docker.internal:3101` y `host.docker.internal:3102`, reenvío de `X-Forwarded-For` y `X-Forwarded-Proto: https`, y encabezado `X-Rehearsal-Upstream: $upstream_addr` para verificar reparto real.
   - `scripts/rehearsal/k6-ac02-ac03.js`: escenario corto contra nginx (`http://host.docker.internal:3100/api/v1/busquedas?q=paracetamol`) que cuenta respuestas por upstream y verifica que el límite compartido de Redis responde `429`.
   - `scripts/rehearsal/run-rehearsal.mjs`: orquesta PostgreSQL 18.6 efímero (`55439`), Redis efímero con contraseña (`56399`), `migrate-all --env=production`, `bootstrap-platform-admin`, 2 instancias API (`3101`/`3102`), Notificaciones (`3103`), nginx (`3100`), AC02/AC03, AC08 y AC09, y limpia todo en `finally`.
2. **Ampliación de `.github/workflows/ci.yml`:**
   - Iniciar `ci-postgres` con `-c cluster_name=farmafind-f025-test` y ejecutar RLS de F01, F02, F03, F04, F05, F07 y F025 dentro del job `postgres-rls` (~2,5–3 min totales, muy por debajo del límite de 10 min).
3. **Pendientes documentados para paso 8:** panel visual de métricas/alertas (AC09), TLS real con dominio (paso 7/8) y ajuste de `trust proxy` según topología real.
