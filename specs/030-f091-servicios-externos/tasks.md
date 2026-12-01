# Tasks: F09.1 — Conexión con servicios reales (Correo SES, Mapas y Gemini)

**Rama:** `feat/f091-servicios-externos` | **Spec:** [spec.md](spec.md) | **Plan:** [plan.md](plan.md)
**Estado:** **Implementación T001–T013 completada en modo simulado el 2026-11-30** (`D-01..D-04 = A`, costo US\$0, sin claves reales). T014 queda pendiente de revisión y aceptación de Andre.

---

## Fase 1 · Aprobación y base compartida de cuotas diarias

- [x] T001: Registrar decisiones `D-01`–`D-04` aprobadas por Andre y condiciones de Nominatim, SES sandbox y Gemini en `spec.md`. (F091-FR-001..014)
- [x] T002: Implementar `DailyQuotaStore` y `RedisDailyQuotaStore` (claves diarias UTC con `INCRBY` + `EXPIREAT`, turno 1 req/s compartido, comportamiento fail-closed si Redis falla) en `backend/src/shared/external-services/daily-quota.ts` + pruebas multi-instancia. (F091-FR-002, SC-002)
- [x] T003: Implementar lector y validador de variables de entorno `backend/src/shared/external-services/config.ts` para los tres interruptores (`mock` por defecto, cero secretos en logs) + pruebas unitarias. (F091-FR-001, FR-004, SC-001)

## Fase 2 · Correo real con Amazon SES (sandbox) y respaldo simulado

- [x] T004: Ampliar `AccountMessageKind` con `INVITACION_PERSONAL` y crear `SesEmailDelivery` + `FallbackEmailDelivery` (AWS SigV4 nativo, timeout, cuota diaria compartida, caída automática a simulado, sin códigos en logs) en `backend/src/modules/usuarios/infrastructure/ses-email-delivery.ts`. (F091-FR-006, FR-007, FR-008)
- [x] T005: Conectar el puerto opcional de envío de correo (`NotificationDispatchPort`) en `notifications/src/events/process-event.ts` (apagado por defecto = comportamiento actual). (F091-FR-006, FR-007)
- [x] T006: Pruebas unitarias en `backend/tests/identity/ses-email-delivery.unit.test.ts` (3/3 OK: mock 0 HTTP, SES SigV4 + fallback 429/cuota, fail-closed Redis, 0 secretos/códigos en logs). (F091-SC-003)

## Fase 3 · Mapas y direcciones configurables (Huamanga por defecto + respaldo simulado)

- [x] T007: Crear `MockGeocoder` (Huamanga por defecto) y `ConfigurableGeocoder` (`GuardedGeocoder` con caché 24 h en Redis, 1 req/s compartida, cuota diaria compartida, `User-Agent` con correo por variable de entorno y caída automática a simulado). Confirmado `LocationAdmin.jsx` L109/L229 sin autocompletado letra por letra. (F091-FR-009, FR-010, FR-011)
- [x] T008: Hacer configurable el proveedor de mosaicos y ciudad por defecto (**Huamanga**, `-13.1588, -74.2239`) con atribución «© OpenStreetMap» visible en `frontend/src/geolocation/map-source.js` y `scripts/f00/frontend-config.mjs`. (F091-FR-009, FR-010)
- [x] T009: Pruebas unitarias en `backend/tests/geolocation/configurable-geocoder.test.ts` (3/3 OK) + regresión `f071-suggestions.test.ts` (10/10 OK). (F091-SC-003, SC-004)

## Fase 4 · Asistente IA con Gemini (F06) y respaldo simulado

- [x] T010: Actualizar `GeminiConversationProvider` para usar `DailyQuotaStore` compartido (llamadas y tokens diarios multi-instancia), timeout configurable y filtro estricto F06.1 (solo datos públicos, sin consejos médicos ni PII). (F091-FR-012, FR-013)
- [x] T011: Crear `selectConversationProvider` y cablear los tres servicios en `backend/src/identity-app.ts`, manteniendo `mock` por defecto en TEST/DEMO (`US$0`). (F091-FR-001, FR-014, SC-001)
- [x] T012: Pruebas unitarias y multi-instancia en `backend/tests/assistant/gemini-quota-fallback.test.ts` + regresión de pruebas unitarias F06/F06.1. (F091-SC-002, SC-003, SC-004)

## Fase 5 · Documentación operativa, regresión y cierre

- [x] T013: Documentar variables de entorno en `.env.example` (sin claves reales) y ejecutar `build`, `check` y pruebas afectadas + unitarias de los módulos tocados (0 llamadas externas en modo por defecto). (F091-SC-001..004)
- [x] T014: Revisión y aceptación humana de Andre (aprobada el 2026-11-30) para PR y merge a `main`.
