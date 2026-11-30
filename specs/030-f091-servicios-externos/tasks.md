# Tasks: F09.1 — Conexión con servicios reales (Correo SES, Mapas y Gemini)

**Rama:** `feat/f091-servicios-externos` | **Spec:** [spec.md](spec.md) | **Plan:** [plan.md](plan.md)
**Estado:** Pendiente de aprobación de Andre (`D-01`–`D-04`). Ninguna tarea de código se ejecuta antes de su visto bueno.

---

## Fase 1 · Aprobación y base compartida de cuotas diarias

- [ ] T001: Registrar decisiones `D-01`–`D-04` aprobadas por Andre en `spec.md` y `plan.md`. (F091-FR-001..014)
- [ ] T002: Implementar `DailyQuotaStore` y `RedisDailyQuotaStore` (claves diarias UTC con `INCRBY` + `EXPIREAT`, comportamiento fail-closed si Redis falla) en `backend/src/shared/external-services/daily-quota.ts` + pruebas multi-instancia contra Redis efímero. (F091-FR-002, SC-002)
- [ ] T003: Implementar lector y validador de variables de entorno `backend/src/shared/external-services/config.ts` para los tres interruptores (`mock` por defecto, cero secretos en logs) + pruebas unitarias. (F091-FR-001, FR-004, SC-001)

## Fase 2 · Correo real con Amazon SES (sandbox) y respaldo simulado

- [ ] T004: Ampliar `AccountMessageKind` con `INVITACION_PERSONAL` y crear `SesEmailDelivery` + `FallbackEmailDelivery` (timeout, cuota diaria compartida, caída automática a `FileMailboxSimulator`, sin códigos en logs) en `backend/src/modules/usuarios/infrastructure/`. (F091-FR-006, FR-007, FR-008)
- [ ] T005: Conectar el puerto opcional de envío de correo en `notifications/src/events/` para avisos de reserva y estado de farmacia (apagado por defecto = comportamiento actual; encendido = SES sandbox con cuota compartida y respaldo local). (F091-FR-006, FR-007)
- [ ] T006: Pruebas unitarias de `SesEmailDelivery` y `FallbackEmailDelivery` con `fetch` simulado (éxito, timeout, 429/500, cuota agotada, fallo de Redis y verificación de 0 códigos/claves en logs). (F091-SC-003)

## Fase 3 · Mapas y direcciones configurables (Huamanga por defecto + respaldo simulado)

- [ ] T007: Crear `MockGeocoder` (catálogo determinista de Huamanga) y `ConfigurableGeocoder` (selector por `FARMAFIND_MAPS_PROVIDER`, caché 24 h en Redis, cuota diaria compartida, timeout `<= 4 s` y caída automática a `MockGeocoder`). (F091-FR-009, FR-010, FR-011)
- [ ] T008: Hacer configurable el proveedor de mosaicos y ciudad por defecto (**Huamanga**, `-13.1631, -74.2236`) en `frontend/src/geolocation/map-source.js`, `peru-cities.js` y `scripts/f00/frontend-config.mjs`, manteniendo consentimiento previo al clic y modo sin red. (F091-FR-009, FR-010)
- [ ] T009: Pruebas unitarias de `ConfigurableGeocoder`, `MockGeocoder` y configuración frontend de mapas (incluyendo caída por timeout/cuota y valor por defecto Huamanga). (F091-SC-003, SC-004)

## Fase 4 · Asistente IA con Gemini (F06) y respaldo simulado

- [ ] T010: Actualizar `GeminiConversationProvider` para usar `DailyQuotaStore` compartido (llamadas y tokens diarios, sin contadores solo en memoria), timeout configurable y filtro estricto F06.1 (solo datos públicos, nunca consejos médicos ni PII). (F091-FR-012, FR-013)
- [ ] T011: Crear `selectConversationProvider` y cablear los tres servicios en la composición de la API (`backend/src/identity-app.ts`), manteniendo `mock` por defecto en TEST/DEMO (`US$0`). (F091-FR-001, FR-014, SC-001)
- [ ] T012: Pruebas unitarias y de integración de Gemini + `FallbackConversationProvider` (éxito, timeout, cuota agotada entre 2 instancias, bloqueo previo de consultas clínicas/PII y 0 fugas de clave). (F091-SC-002, SC-003, SC-004)

## Fase 5 · Documentación operativa, regresión y cierre

- [ ] T013: Documentar variables de entorno en `.env.example` (sin valores reales) y ejecutar regresión completa (`build`, `check`, unitarias F01–F07, pruebas multi-instancia Redis efímero) confirmando 0 llamadas externas en modo por defecto. (F091-SC-001..004)
- [ ] T014: Revisión y aceptación humana de Andre antes de abrir/integrar PR hacia `main`.
