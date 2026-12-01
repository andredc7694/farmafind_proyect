# Tasks: F09.2 — Sistema preparado para internet (Paso 4)

**Rama:** `feat/f092-sistema-internet` | **Spec:** [spec.md](spec.md) | **Plan:** [plan.md](plan.md)

- [x] T001: Redactar `spec.md`, `plan.md` y `tasks.md` de Spec 031 con decisiones aprobadas por Andre. (F092-FR-001..006)
- [ ] T002: Implementar `loadProductionApiConfig` y middleware de seguridad HTTP (`trust proxy=1`, CORS estricto `FARMAFIND_ALLOWED_ORIGIN`, encabezados de seguridad, `cookieSecure=true`). (F092-FR-001, FR-002)
- [ ] T003: Implementar `RedisPublicRateLimit` (con contraseña en Redis y fallback automático a memoria) y prueba multi-instancia (2 instancias + caída de Redis). (F092-FR-003, SC-002)
- [ ] T004: Implementar `backend/src/main.ts` y `notifications/src/main.ts` reales para producción (todo por variables de entorno, fallo claro si falta alguna, sin flags TEST/DEMO). (F092-FR-001, FR-004, SC-001)
- [ ] T005: Ocultar carteles «TEST/DEMO» en producción (`VITE_APP_MODE=production`), habilitar `VITE_SEARCH_PLACES_SCOPE` (`huamanga` por defecto) y actualizar `.env.example` con todas las variables y comentario de una línea. (F092-FR-004, FR-005, FR-006)
- [ ] T006: Ejecutar pruebas unitarias de módulos tocados, `tsc`, `check-project`, F01 RLS y arranque real de la API en modo producción local (`/health` con base efímera + Redis propio, 0 residuos), push y abrir PR a `main` sin merge. (F092-SC-001..003)
