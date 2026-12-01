# Especificación: F09.2 — Sistema preparado para internet (Paso 4)

**Rama:** `feat/f092-sistema-internet` | **Fecha:** 2026-11-30 | **Spec:** `031`
**Estado:** Decisiones aprobadas por Andre el 2026-11-30. Implementación directa sin tocar la DEMO ni `farmafind_f01_test`.

## 1. Requisitos funcionales

- **F092-FR-001 (`main.ts` real en API y Notificaciones):** Ambos procesos leen toda su configuración de variables de entorno (`process.env`), sin valores fijos de la DEMO en el código. En modo producción (`APP_MODE=production` / `NODE_ENV=production`), si falta una variable obligatoria o tiene formato inválido, el proceso no arranca y muestra un mensaje claro indicando qué variable falta (nunca imprime valores secretos).
- **F092-FR-002 (Seguridad HTTP en producción):** En producción la API aplica `cookieSecure = true`, `app.set('trust proxy', 1)`, CORS estricto únicamente para `FARMAFIND_ALLOWED_ORIGIN` (con `Vary: Origin` y credenciales solo para ese origen), encabezados de seguridad (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) y HTTPS asumido detrás del proxy inverso.
- **F092-FR-003 (Límite de peticiones compartido en Redis):** El límite de peticiones públicas (`PublicRateLimit`) soporta una implementación compartida en Redis con contraseña (`RedisPublicRateLimit`, ventanas por minuto compartidas entre múltiples instancias de la API). Si Redis falla o no responde, cae automáticamente a `InMemoryPublicRateLimit` por instancia sin bloquear el servicio.
- **F092-FR-004 (Sin flags ni carteles TEST/DEMO en producción):** En producción quedan desactivados `geolocationTest` y `pharmaciesTest` y se ocultan los carteles «TEST/DEMO» en el frontend (`VITE_APP_MODE=production`). La DEMO local (`VITE_APP_MODE=bootstrap`) sigue funcionando igual que hoy.
- **F092-FR-005 (Alcance geográfico configurable):** `VITE_SEARCH_PLACES_SCOPE` es aceptado por el validador de frontend (`huamanga` por defecto; `peru` opcional).
- **F092-FR-006 (Documentación de entorno):** `.env.example` lista todas las variables de entorno de API, Notificaciones, Frontend y servicios externos con un comentario de una línea por variable y sin claves reales.

## 2. Criterios de éxito

- **F092-SC-001:** Arrancar API o Notificaciones en producción sin variables obligatorias falla antes de abrir el puerto con mensaje claro.
- **F092-SC-002:** Dos instancias de `RedisPublicRateLimit` comparten el contador exacto y caen a memoria si Redis falla.
- **F092-SC-003:** La API arranca en modo producción local contra PostgreSQL 18.6 efímero + Redis propio con contraseña, responde `200 OK` en `/health` con encabezados de seguridad y CORS estricto, y pasa F01 RLS + unitarias + `tsc` + `check-project` con 0 residuos.
