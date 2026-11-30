# Plan técnico: F09.1 — Conexión con servicios reales (Correo SES, Mapas y Gemini)

**Rama:** `feat/f091-servicios-externos` | **Spec:** [spec.md](spec.md) | **Fecha:** 2026-11-30
**Estado:** Pendiente de aprobación de Andre (`D-01` a `D-04`). No se modifica código ni se agregan claves reales hasta recibir visto bueno.

---

## 1. Diagnóstico breve de adaptadores existentes

1. **Correo (`backend/src/modules/usuarios/` y `notifications/`):**
   - Existe el puerto `AccountMessageDelivery` (`account-messages.ts`) con `deliverAfterCommit` y la implementación `FileMailboxSimulator` (`mailbox-simulator.ts`), cubriendo `VERIFICAR_CORREO`, `RESTABLECER_CLAVE` y `CAMBIO_CORREO`.
   - `notifications/src/events/process-event.ts` recibe eventos firmados de F04/F02.5 y los persiste en `f05.entrega`, pero aún no despacha correos reales.
2. **Mapas y direcciones (`backend/src/modules/farmacias/` y `frontend/src/geolocation/`):**
   - Existe `GeocoderPort` y `AddressSuggestions` (`address-suggestions.ts`, con límite de 1 req/s y caché **en memoria**) junto con `NominatimGeocoder` (`nominatim-geocoder.ts`, timeout 4 s, `countrycodes=pe`).
   - En frontend existe `F07_MAP_SOURCE` (`map-source.js`, OpenStreetMap fijo) y `peru-cities.js`.
3. **Asistente IA (`backend/src/modules/asistente-ia/`):**
   - Existen `GeminiConversationProvider` (`gemini-conversation-provider.ts`, inactivo, con contadores `this.calls` y `this.totalTokens` **en memoria** y `maxCalls <= 30`), `FallbackConversationProvider` (`fallback-conversation-provider.ts`) y `selectDemoConversationProvider` (`demo-conversation-provider.ts`, fijo en `MockConversationProvider`).

---

## 2. Arquitectura propuesta (desacoplada y multi-instancia)

### 2.1 Componente compartido de cuotas diarias y resiliencia
- Crear `backend/src/shared/external-services/daily-quota.ts`:
  - Interfaz `DailyQuotaStore` (`consume(service, unit, amount, limit)` → `{ allowed, used, remaining, resetAtUtc }`).
  - Implementación `RedisDailyQuotaStore` usando claves `ff:quota:<service>:<unit>:<YYYY-MM-DD>` con `INCRBY` atómico y `EXPIREAT` al final del día UTC (`+60 s` de margen).
  - Política **fail-closed**: si Redis no está disponible o vence su timeout (`<= 300 ms`), devuelve `allowed: false` para caer automáticamente al modo simulado sin generar gasto.
  - Implementación `InMemoryDailyQuotaStore` solo para pruebas unitarias aisladas.
- Crear `backend/src/shared/external-services/config.ts`:
  - Lee y valida las variables de entorno de los tres servicios con valores por defecto seguros (`mock` en todos).
  - Rechaza configuraciones incoherentes al arrancar (por ejemplo, `FARMAFIND_MAIL_PROVIDER=ses` sin `AWS_REGION` ni `FARMAFIND_SES_FROM`, o `FARMAFIND_AI_PROVIDER=gemini` sin `GEMINI_API_KEY`), o degrada a `mock` con advertencia limpia sin imprimir secretos.

### 2.2 Adaptador de correo real (Amazon SES sandbox + respaldo simulado)
- Ampliar `AccountMessageKind` en `backend/src/modules/usuarios/application/account-messages.ts` con `'INVITACION_PERSONAL'` (manteniendo compatibilidad).
- Crear `backend/src/modules/usuarios/infrastructure/ses-email-delivery.ts` (`SesEmailDelivery` con firma AWS SigV4 nativa en `node:crypto` o `@aws-sdk/client-sesv2` sin dependencias pesadas innecesarias, usando `fetch` con `AbortSignal.timeout(timeoutMs)`):
  - Valida cuota diaria (`service = 'mail'`, unidad `'emails'`) antes de invocar SES.
  - Construye plantillas simples en español sin exponer datos internos.
  - En error, timeout o cuota agotada, delega a `FallbackEmailDelivery` (respaldo simulado `FileMailboxSimulator` en local o registro sanitizado sin código en servidor).
- En `notifications/src/events/`, conectar un puerto `NotificationMailDelivery` opcional (apagado por defecto = comportamiento actual de solo persistencia en `f05.entrega`; encendido = `SesEmailDelivery` con cuota compartida y caída automática al registro local si falla).

### 2.3 Adaptador de mapas y direcciones (Huamanga por defecto + respaldo simulado)
- Crear `backend/src/modules/farmacias/infrastructure/mock-geocoder.ts` (`MockGeocoder` con catálogo determinista de vías y puntos de referencia de **Huamanga, Ayacucho** alrededor de `-13.1631, -74.2236`).
- Crear `backend/src/modules/farmacias/infrastructure/configurable-geocoder.ts`:
  - Selecciona el proveedor según `FARMAFIND_MAPS_PROVIDER` (`mock` | `osm` | proveedor HTTP configurable con `FARMAFIND_MAPS_API_KEY` y URL base).
  - Envuelve el proveedor real con: caché compartida en Redis (TTL 24 h), `DailyQuotaStore` (`service = 'maps'`, unidad `'requests'`), timeout (`<= 4 000 ms`) y caída automática a `MockGeocoder`.
- Actualizar `frontend/src/geolocation/map-source.js` y `scripts/f00/frontend-config.mjs` para aceptar `VITE_MAP_PROVIDER`, `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION` y `VITE_MAP_DEFAULT_CITY` (`huamanga` por defecto), preservando el clic de consentimiento y el respaldo sin red.

### 2.4 Adaptador de IA con Gemini (F06 + respaldo simulado)
- Actualizar `backend/src/modules/asistente-ia/infrastructure/gemini-conversation-provider.ts`:
  - Inyectar `DailyQuotaStore` para controlar `requests` y `tokens` diarios entre múltiples instancias (eliminando el estado únicamente en memoria).
  - Mantener el filtro previo estricto de F06.1 (`classifyConversationSafety(query).kind === 'ALLOW'` y bloqueo de correos/teléfonos antes de llamar a Gemini) y la instrucción de sistema que prohíbe consejos médicos o hechos inventados.
  - Soportar timeout configurable (`<= 5 000 ms`) y modelo configurable (`GEMINI_MODEL`, por defecto `gemini-2.5-flash-lite`).
- Crear selector de proveedor `selectConversationProvider(config, quotaStore)` que:
  - Si `FARMAFIND_AI_PROVIDER !== 'gemini'` devuelve `MockConversationProvider`.
  - Si es `'gemini'`, compone `FallbackConversationProvider(GeminiConversationProvider, MockConversationProvider)`.

---

## 3. Variables de entorno previstas (ninguna clave real en el repo)

| Servicio | Variables | Valor por defecto (TEST/DEMO) |
|---|---|---|
| **Correo (SES)** | `FARMAFIND_MAIL_PROVIDER`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `FARMAFIND_SES_FROM`, `FARMAFIND_MAIL_DAILY_LIMIT`, `FARMAFIND_MAIL_TIMEOUT_MS` | `mock` · `200`/día · `5000` ms |
| **Mapas** | `FARMAFIND_MAPS_PROVIDER`, `FARMAFIND_MAPS_API_KEY`, `FARMAFIND_MAPS_DEFAULT_CITY`, `FARMAFIND_MAPS_DAILY_LIMIT`, `FARMAFIND_MAPS_TIMEOUT_MS`, `VITE_MAP_PROVIDER`, `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION`, `VITE_MAP_DEFAULT_CITY` | `mock` · `huamanga` · `500`/día · `4000` ms |
| **IA (Gemini)** | `FARMAFIND_AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `FARMAFIND_AI_DAILY_CALL_LIMIT`, `FARMAFIND_AI_DAILY_TOKEN_LIMIT`, `FARMAFIND_AI_TIMEOUT_MS` | `mock` · `250` llamadas/día · `100000` tokens/día · `5000` ms |

---

## 4. Estrategia de verificación (US\$0, sin claves reales)

- Pruebas unitarias con transporte `fetch` simulado (éxito, timeout, 429, 500, respuesta malformada, fuga de secretos = 0).
- Prueba de integración multi-instancia con **Redis efímero** verificando que dos instancias de `RedisDailyQuotaStore` comparten el tope diario exacto y degradan a `mock` en la llamada `N+1` o si Redis cae.
- Pruebas de seguridad F06.1: consultas médicas/dosis y PII bloqueadas antes de tocar `fetch`.
- Regresión completa (`build`, `check`, unitarias F01–F06/F07) verificando que con valores por defecto no hay ninguna llamada externa.
