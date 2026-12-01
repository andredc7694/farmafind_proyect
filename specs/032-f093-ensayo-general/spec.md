# Especificación: F09.3 — Ensayo general local «como producción» (Paso 6)

**Rama:** `feat/f093-ensayo-general` | **Fecha:** 2026-11-30 | **Spec:** `032`
**Estado:** En ejecución sobre contenedores efímeros aislados (cero residuos, DEMO y `farmafind_f01_test` intactos, costo US\$0).

## 1. Alcance del ensayo general

1. **Arranque desde cero («como producción»):** base PostgreSQL 18.6 efímera nueva → `scripts/db/migrate-all.mjs --env=production --provision-roles` con migrador `NOSUPERUSER NOBYPASSRLS` → `scripts/db/bootstrap-platform-admin.mjs` → 2 instancias reales de la API (`backend/dist/main.js`, `APP_MODE=production`, Redis efímero propio con contraseña) y servicio independiente de Notificaciones (`notifications/dist/main.js`, `APP_MODE=production`).
   - *Nota HTTPS local:* como no hay certificado HTTPS local en este ensayo, se pasa un origen HTTPS ficticio (`FARMAFIND_ALLOWED_ORIGIN=https://rehearsal.farmafind.example`) únicamente para satisfacer la validación de configuración de producción, y nginx añade `X-Forwarded-Proto: https` detrás del proxy.
2. **AC02 / AC03 (Balanceo, límite compartido y tolerancia a fallo):** 2 instancias de la API detrás de nginx en Docker; prueba `k6` corta contra nginx demostrando reparto entre ambas instancias (`X-Upstream-Addr`) y límite compartido en Redis (`429`); luego se detiene 1 instancia y se comprueba que la otra sigue atendiendo `200 OK`.
3. **AC08 (Resiliencia Outbox → Notificaciones):** se detiene Notificaciones, se crea una reserva (evento `PENDIENTE` en `f04.outbox_evento`), se vuelve a levantar Notificaciones y se comprueba que el publicador entrega el evento (`PUBLICADO` + fila en `f05.entrega_local`).
4. **AC09 (Observabilidad existente):** se recopilan y muestran las métricas reales existentes: aciertos/fallos de caché Redis (`keyspace_hits`/`keyspace_misses`), `correlationId` en respuestas y eventos, y estado del outbox (`f04.outbox_evento` y `f05.recepcion_evento`). **Pendiente para paso 8:** panel visual centralizado (CloudWatch/Grafana) — documentado sin construirlo en este paso.
5. **CI ampliado:** añadir suites RLS de F04, F05, F07 y F025 a `.github/workflows/ci.yml` manteniéndolo por debajo de 10 minutos.
