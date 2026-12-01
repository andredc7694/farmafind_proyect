# Plan técnico: F09.2 — Sistema preparado para internet (Paso 4)

**Rama:** `feat/f092-sistema-internet` | **Spec:** [spec.md](spec.md) | **Fecha:** 2026-11-30

## 1. Cambios planificados

1. **Configuración y seguridad HTTP (`backend/src/config/production-runtime.ts`, `backend/src/app.ts`):**
   - Validador `loadProductionApiConfig(env)` para `APP_MODE=production`: exige `PORT`, `HOST`, `F01_AUTH_DATABASE_URL`, `F01_DATABASE_URL`, `F01_CSRF_KEY_HEX` (64 hex), `F01_ABUSE_KEY_HEX` (64 hex), `F01_MFA_KEY_HEX` (64 hex), `FARMAFIND_ALLOWED_ORIGIN` (HTTPS o loopback explícito en ensayo local), `REDIS_URL` (con contraseña en producción).
   - Middleware `applyProductionHttpSecurity(app, { allowedOrigin, trustProxy })`: `app.set('trust proxy', 1)`, encabezados de seguridad y CORS estricto solo para `FARMAFIND_ALLOWED_ORIGIN`.
2. **Límite de peticiones compartido en Redis (`backend/src/modules/busqueda/presentation/public-rate-limit.ts`):**
   - Evolucionar `PublicRateLimit.allow` a `Promise<RateLimitResult> | RateLimitResult` (retrocompatible con todos los tests existentes) y añadir `RedisPublicRateLimit` (con fallback automático a `InMemoryPublicRateLimit` si Redis cae).
   - Actualizar `public-search-router.ts`, `public-suggest-router.ts`, `geolocation-router.ts` e `identity-app.ts` para usar `await rateLimit.allow(...)`.
3. **Puntos de entrada reales (`backend/src/main.ts` y `notifications/src/main.ts`):**
   - `backend/src/main.ts`: si `APP_MODE=production` arranca `createLocalIdentityApp` en modo producción (`cookieSecure: true`, `trustProxy: true`, `geolocationTest: false`, `pharmaciesTest: false`, `RedisPublicRateLimit`); en modo `bootstrap` conserva el comportamiento actual de `scripts/f00`.
   - `notifications/src/main.ts`: lee de `process.env` cuando `APP_MODE=production` (sin requerir `.env.local` ni base `farmafind_f01_test_*`), exigiendo `PORT`, `HOST`, `F05_DATABASE_URL`, `F05_HMAC_SECRET`; mantiene compatibilidad con `.env.local` en bootstrap/TEST.
4. **Frontend sin carteles TEST/DEMO en producción + `VITE_SEARCH_PLACES_SCOPE`:**
   - Actualizar `scripts/f00/frontend-config.mjs` para aceptar `VITE_APP_MODE` en `bootstrap|production` y `VITE_SEARCH_PLACES_SCOPE` (`huamanga|peru`, `huamanga` por defecto).
   - Ocultar los carteles «TEST/DEMO» en `LocationAdmin.jsx`, `NearbyPharmacies.jsx`, `PharmacyApplication.jsx` y `Home.jsx` cuando `VITE_APP_MODE === 'production'` (sin cambiar nada en `bootstrap`/DEMO).
5. **`.env.example` completo:** todas las variables de entorno con un comentario de una línea cada una.

## 2. Notas operativas para el paso 8 (AWS / despliegue)

- **(a) `trust proxy`:** debe coincidir exactamente con la cantidad de proxies inversos reales delante de la API (`1` si solo hay nginx; `2` si el tráfico pasa además por CloudFront u otro balanceador delante de nginx).
- **(b) `Permissions-Policy: geolocation=()`:** aplica únicamente a las respuestas de la API (`backend`); el hosting estático de la web (frontend) debe definir su propia política si permite que el usuario comparta ubicación voluntariamente en el navegador.
