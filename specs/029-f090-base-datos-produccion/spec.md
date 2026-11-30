# Feature Specification: F09.0 — Preparación de la base de datos para uso real (Paso 3)

**Feature Branch**: `feat/f090-base-datos-produccion` (creada desde `main` `49e7e29`, trabajada solo en `.cache/wt-feat-f090-base-datos-produccion`)
**Created**: 2026-11-29
**Status**: **Etapa 2A en ejecución (2026-11-29): Andre aprobó los 6 SQL del commit `9cef22e` (ver `approval.md`); copiados literalmente a `backend/migrations/` y migrador único `scripts/db/migrate-all.mjs` implementado y verificado en bases efímeras. Bootstrap del primer admin, backup/restore y pantallas quedan para etapas posteriores.**
**Input**: Paso 3 del «Plan hacia el despliegue» (`docs/seguimiento/ESTADO.md`) y pendientes de `specs/018-revision-integrada-test-demo/omissions.md` (#1 F025-RF23, #4 `f05:rls`, #12 Gate 6 `SECURITY DEFINER` sobre `FORCE RLS`).
**Trazabilidad**: Constitution 2.0.0 (principios VII, VIII, X, XI, XIII, XV, XVIII, XX); F01 (`002-f01-identidad-multitenant`, `014-f011-identidad-personal`), F02 (`003`, `020`), F02.5 (`012-f025-incorporacion-farmacias` / `F025-FR-015`, `F025-FR-026`, `F025-RF23`), F03 (`004`, `023`), F04 (`005`), F05 (`006`), F07 (`010`, `021`).

---

## El problema hoy

La base de datos actual funciona bien en pruebas locales y en la DEMO, pero **no puede inicializarse ni operarse tal cual en un servidor real**:

1. **Gate 6 (`SECURITY DEFINER` con dueño superusuario / `BYPASSRLS`):** De las **62 funciones `SECURITY DEFINER` activas** (75 sentencias `CREATE [OR REPLACE] FUNCTION ... SECURITY DEFINER` en las migraciones actuales; 72 funciones totales contando las 10 `SECURITY INVOKER`), **35 pertenecen todavía a `f01_migrator`**, que en los contenedores Docker locales es `SUPERUSER` con `BYPASSRLS`. En una base real donde el migrador sea `NOSUPERUSER NOBYPASSRLS`, esas 35 funciones dejarían de poder leer o escribir en las tablas con `FORCE ROW LEVEL SECURITY` (`f01.sesion`, `f01.usuario_farmacia`, `f01.delegacion`, `f01.perfil_usuario`, etc.). Además, tres funciones de invitaciones de personal (`f01.list_my_invitations`, `f01.accept_staff_invitation`, `f01.decline_staff_invitation`) solo comprobaban `app.actor_user_id` sin validar sesión vigente en `f01.sesion`, y `f01.revoke_platform_role` tomaba bloqueo `FOR UPDATE` antes de comprobar permiso.
2. **Guardias solo-TEST de F02.5:** Las migraciones `f025/004` y `006`–`017` bloquean con error `42501` si `cluster_name` no es `'farmafind-f025-test'`, si la base no se llama `farmafind_f01_test_<12hex>` o si no tiene el comentario `'FarmaFind F07 TEST efimera'`. Además, `f025/014`, `015`, `016` y `017` tienen esa guardia en un bloque `DO $guard$` al inicio del archivo, por lo que **fallan al migrar** sobre una base real. Y `f025/010_documents_test.sql` es solo para adjuntos sintéticos de prueba y nunca debe correr en producción.
3. **Migradores fragmentados y atados a `127.0.0.1:55431`:** Hoy existen seis migradores separados (`f01`, `f02`, `f03`/`f07`, `f04`, `f05`, `f025`), todos restringidos a `127.0.0.1:55431` y a nombres `farmafind_f01_test_*`, sin modo `dry-run`, sin manifiesto cerrado único de SHA-256 para `f01`/`f04`/`f05` y sin soporte para un migrador `NOSUPERUSER` en PostgreSQL 18 (donde `ALTER FUNCTION ... OWNER TO` exige `CREATE` temporal en el esquema y `createrole_self_grant`).
4. **Arranque offline y concesiones sin superusuario:** Las tablas `f025.platform_capability_grant`, `f07.platform_location_grant` y `f02.catalogo_revisor` tienen `FORCE RLS` sin política de alta para `f01_bootstrap_executor`, por lo que sin superusuario no se podrían conceder capacidades iniciales offline.
5. **Suspensión de farmacias (`F025-RF23`):** Sigue aplazada desde F02.5. Falta el procedimiento seguro, auditado y reversible para suspender y reactivar farmacias en producción con manejo limpio de búsquedas, mapa, reservas abiertas, miembros y notificaciones.
6. **Prueba `f05:rls` bloqueada en bases efímeras:** `backend/tests/notifications/notifications.rls.test.ts` sigue exigiendo `pathname === '/farmafind_f01_test'` en lugar de aceptar una base efímera `farmafind_f01_test_<12hex>`.

---

## Alcance y reglas inmutables

- **Solo revisión, especificación y propuesta SQL en esta etapa:** ningún archivo en `backend/migrations/` se edita ni se añade hasta aprobación expresa de Andre. Todas las propuestas SQL viven en `specs/029-f090-base-datos-produccion/sql/` con su SHA-256 sobre LF.
- **Migraciones históricas cerradas:** jamás se edita ninguna de las 69 migraciones ya aprobadas; todo ajuste va en migraciones **nuevas**.
- **Sin `DROP ... CASCADE`, sin `SUPERUSER`, sin `BYPASSRLS`, sin secretos en archivos ni Git.**
- **Bases protegidas intactas:** jamás tocar la DEMO, sus dos bases (`farmafind_f01_test_d0570879cf41`, `farmafind_f01_test_0e5a2f669e60`) ni `farmafind_f01_test`. Toda prueba corre solo en bases efímeras.
- **Fuera de alcance de esta spec 029:** cambios de internet/HTTPS/CORS/cookies/Redis rate-limit (paso 4), APIs reales de SES/mapas/Gemini (paso 5), compra de dominio (paso 7), creación de recursos AWS (paso 8, F09 manual), ni carga de adjuntos legales productivos (requiere S3 privado y validación legal aparte).

---

## Escenarios de usuario y operación

### Historia 1 — Endurecimiento Gate 6 sobre funciones `SECURITY DEFINER` (P1)
Como responsable técnico quiero que ninguna función `SECURITY DEFINER` pertenezca a un superusuario ni a un rol con `BYPASSRLS`, y que todas validen sesión y permisos bajo `FORCE ROW LEVEL SECURITY`.

**Criterios de aceptación:**
1. En una base nueva migrada con un rol `NOSUPERUSER NOBYPASSRLS`, el catálogo `pg_proc` muestra **0** funciones `SECURITY DEFINER` con dueño superusuario, `BYPASSRLS` o `LOGIN`, **0** con permiso `EXECUTE` para `PUBLIC` y **0** sin `SET search_path` fijo.
2. Las operaciones de F01 (autenticación, MFA, perfil, personal, invitaciones, roles globales, BOOT/GLO), F02, F03, F04, F05, F07 y F025 funcionan sin superusuario ni `BYPASSRLS`.
3. `f01.list_my_invitations`, `f01.accept_staff_invitation` y `f01.decline_staff_invitation` rechazan con `42501` cualquier llamada sin sesión vigente y no restringida en `f01.sesion`.
4. Ninguna función usa SQL dinámico con datos de usuario (`0` sentencias `EXECUTE` en cuerpos de función).

### Historia 2 — F02.5 usable en producción sin perder seguridad (P1)
Como responsable técnico quiero que una farmacia pueda solicitar incorporación, revisarse, aprobarse y editar su perfil privado en una base real (con cualquier nombre que no sea TEST/DEMO), sin activar nunca funciones de prueba como adjuntos sintéticos (`010`).

**Criterios de aceptación:**
1. Las 17 migraciones de `f025` están clasificadas en **(a) necesaria en producción** o **(b) solo TEST/DEMO**.
2. En modo producción, `f025/010_documents_test.sql` y las cuatro migraciones con `DO $guard$` solo-TEST (`014`–`017`) no se ejecutan; la nueva `f025/018_production_readiness.sql` instala de forma idempotente toda la funcionalidad productiva equivalente de `014`–`017` y reemplaza las guardias solo-TEST por `f025.is_environment_authorized()`.
3. `f025.is_environment_authorized()` rechaza siempre `farmafind_f01_test` y bloquea con `42501` cualquier desajuste entre `entorno` (`TEST`/`PRODUCCION`) y `db_nombre_esperado = current_database()` (protección ante restauración cruzada de respaldos).
4. En modo TEST efímero, aplicar `f025/018` sobre `001`–`017` es idempotente y mantiene en verde todas las verificaciones existentes.

### Historia 3 — Migrador único, arranque offline BOOT/GLO y respaldo/restauración (P1)
Como operador quiero inicializar una base PostgreSQL nueva desde cero con un solo comando idempotente configurado por variables de entorno, crear al primer administrador de plataforma de forma offline y contar con un procedimiento probado de backup y restauración.

**Criterios de aceptación:**
1. Un solo comando (`npm run db:migrate`) ejecuta en orden `f00` → `f01` → `f02` → `f03` → `f04` → `f05` → `f07` → `f025`, verificando el SHA-256 sobre LF de cada archivo contra una lista cerrada antes de ejecutar nada.
2. Funciona con cualquier host/puerto/base indicados por variables de entorno (sin exigir `127.0.0.1` ni `55431`), admite `--dry-run` sin modificar la base, se niega a correr sobre la DEMO y sobre `farmafind_f01_test`, nunca crea superusuarios y toma las contraseñas de roles de aplicación exclusivamente de variables de entorno.
3. El arranque offline BOOT/GLO crea el primer `ADMINISTRADOR_PLATAFORMA` y le concede capacidades operativas (`f025`, `f07`, `f02.2`) usando únicamente `f01_bootstrap_executor` (`NOSUPERUSER NOBYPASSRLS`) con expediente firmado por SHA-256, seguido de enrolamiento obligatorio de 2FA TOTP.
4. El procedimiento de backup lógico cifrado (`pg_dump -Fc`) y restauración en base limpia verifica integridad (SHA-256), permisos Gate 6 y coherencia de `f025.entorno_autorizado`.

### Historia 4 — Suspensión y reactivación de farmacias (`F025-RF23`) (P1)
Como administrador de plataforma con segundo factor quiero suspender una farmacia (nunca una propia o donde haya sido miembro) y poder reactivarla con motivo obligatorio, auditoría inmutable y avisos por Notificaciones.

**Criterios de aceptación:**
1. Solo un `ADMINISTRADOR_PLATAFORMA` activo con **segundo factor verificado en la sesión** (`mfa_verificada_at IS NOT NULL`, `restringida_motivo IS NULL`), capacidad explícita (`F025_PHARMACY_SUSPEND` / `F025_PHARMACY_REACTIVATE`) y **sin membresía en ningún estado** en esa farmacia puede suspenderla o reactivarla.
2. Al suspender: la farmacia pasa a `INACTIVA`, desaparece de búsquedas (`f03`), mapa y horarios (`f07`), deja de aceptar nuevas reservas (`f04.reserve_stock` → `42501`), bloquea edición operativa de sus miembros, cancela atómicamente sus reservas abiertas (`PENDIENTE` y `CONFIRMADA`, opción recomendada D-04 A) liberando `cantidad_comprometida` una sola vez sin tocar `cantidad_fisica`, encola `RESERVA_CANCELADA` en `f04.outbox_evento` y `FARMACIA_SUSPENDIDA` en `f025.farmacia_outbox_evento`, y guarda auditoría inmutable.
3. Al reactivar: exige las mismas garantías con `F025_PHARMACY_REACTIVATE`, devuelve la farmacia a `ACTIVA`, audita y encola `FARMACIA_REACTIVADA`. Las reservas ya canceladas permanecen terminales (`CANCELADA`).
4. Tras commit, el backend invalida la caché Redis de F03; un fallo de F05 nunca revierte la suspensión ni la reactivación.

---

## Requisitos funcionales

- **F090-FR-001 (Gate 6):** Ninguna función `SECURITY DEFINER` DEBE tener como dueño a un superusuario, a un rol con `BYPASSRLS` ni a un rol con `LOGIN`. Todas DEBEN tener `SET search_path` fijo sin `public`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE` mínimo y cero SQL dinámico con datos de usuario.
- **F090-FR-002 (Invitaciones y sesiones restringidas):** `f01.list_my_invitations`, `f01.accept_staff_invitation` y `f01.decline_staff_invitation` DEBEN validar sesión `VIGENTE`, no expirada, sin restricción (`restringida_motivo IS NULL`) y usuario `ACTIVO` en `f01.sesion`/`f01.usuario`. Los helpers `can_manage_local_worker`, `can_inventory_action`, `can_reservation_action`, `has_live_actor`, `can_location_action` y `authenticated_actor` DEBEN rechazar sesiones restringidas.
- **F090-FR-003 (Bloqueo previo en `revoke_platform_role`):** `f01.revoke_platform_role` DEBE comprobar `has_platform_permission('PLATFORM_GLOBAL_AUTH_MANAGE')` antes de adquirir `FOR UPDATE`.
- **F090-FR-004 (Clasificación y guardia productiva F02.5):** Las migraciones clasificadas **(b)** (`f025/010` y los bloques solo-TEST de `014`–`017`) NO DEBEN ejecutarse en producción. Las funciones y disparadores **(a)** DEBEN sustituir la guardia `cluster_name`/`farmafind_f01_test_<12hex>` por `f025.is_environment_authorized()` (tabla `f025.entorno_autorizado` con `FORCE RLS`).
- **F090-FR-005 (Migrador único):** Un comando idempotente `db:migrate` DEBE inicializar bases nuevas desde cero en el orden `f00`→`f01`→`f02`→`f03`→`f04`→`f05`→`f07`→`f025`, con verificación previa de lista cerrada SHA-256 (LF), modo `--dry-run`, configuración 100 % por variables de entorno, rechazo estricto de bases DEMO y `farmafind_f01_test`, migrador `NOSUPERUSER NOBYPASSRLS` y creación de roles de aplicación solo desde variables de entorno.
- **F090-FR-006 (BOOT/GLO offline sin superusuario):** El alta del primer `ADMINISTRADOR_PLATAFORMA` y la concesión/revocación de capacidades de plataforma (`f025.platform_capability_grant`, `f07.platform_location_grant`, `f02.catalogo_revisor`) DEBEN operar offline bajo `f01_bootstrap_executor` (sin superusuario ni rutas HTTP de alta inicial).
- **F090-FR-007 (Backup y restauración):** DEBE documentarse y probarse un respaldo lógico cifrado (`pg_dump -Fc`), con hash SHA-256, retención definida y restauración verificada en una base nueva con comprobación Gate 6 y validación de `f025.entorno_autorizado`.
- **F090-FR-008 (`F025-RF23` — Suspensión y reactivación):** Las funciones `f025.suspend_pharmacy` y `f025.reactivate_pharmacy` (propiedad del rol interno `f025_suspension_executor`, `NOLOGIN NOSUPERUSER NOBYPASSRLS`) DEBEN exigir 2FA verificado, capacidad explícita y ausencia de vínculo con la farmacia, registrar motivo obligatorio (8–500 caracteres), ejecutar los efectos de suspensión/reactivación de forma atómica, auditar en `f025.farmacia_estado_auditoria` y publicar avisos mínimos por `f025.farmacia_outbox_evento` (y `f04.outbox_evento` para reservas canceladas).
- **F090-FR-009 (Regresión RLS y `f05:rls`):** Las suites RLS de F01, F02, F03, F04, F05, F07 y F025 DEBEN pasar en bases efímeras con las migraciones nuevas propuestas. `backend/tests/notifications/notifications.rls.test.ts` DEBE admitir bases efímeras `farmafind_f01_test_<12hex>` (sin exigir `/farmafind_f01_test`) en la etapa de implementación.

---

## Criterios de éxito

- **F090-SC-001:** `0` hallazgos **RIESGO** en Gate 6 sobre las 64 funciones `SECURITY DEFINER` resultantes en una base nueva de producción (migrada con rol `NOSUPERUSER NOBYPASSRLS`).
- **F090-SC-002:** Flujo completo F01 + F02 + F03 + F04 + F05 + F07 + F025 + F025-RF23 ejecutado con éxito en una base efímera con nombre real (no TEST) y `cluster_name = ''`, sin superusuario.
- **F090-SC-003:** `100 %` de los casos negativos de F025-RF23 (sin 2FA, autosuspensión/conflicto de membresía, dueño/cliente sin capacidad, motivo vacío, doble suspensión) rechazados en PostgreSQL (`42501`/`22023`/`40001`).
- **F090-SC-004:** Regresión RLS de F01, F02, F03, F04, F05 (`f05:rls`), F07 y F025 en verde sobre bases efímeras, con DEMO y `farmafind_f01_test` intactas.

---

## Decisiones de Andre (registradas el 2026-11-29)

- **D-01 = A (2026-11-29) · Segundo factor (2FA) en capacidades de plataforma ya existentes (`f025.has_capability` y `f07.can_platform_location_review`):**
  - Exigir `mfa_verificada_at IS NOT NULL` (y `restringida_motivo IS NULL`) también en `f025.has_capability` (`f025_018`) y `f07.can_platform_location_review` (`f07_012`), junto con `restringida_motivo IS NULL` en `f07.location_actor`. Actualizar los fixtures de TEST de F02.5 y F07 para que emitan sesiones con segundo factor verificado.
- **D-02 = A (2026-11-29) · Separación de capacidades en `F025-RF23`:**
  - Dos capacidades distintas (`F025_PHARMACY_SUSPEND` y `F025_PHARMACY_REACTIVATE`) en `f025.platform_capability_grant`.
- **D-03 = A (2026-11-29) · Quién puede suspender una farmacia (`F025-RF23`):**
  - Administrador de plataforma activo con 2FA verificado en sesión, capacidad explícita y nunca miembro (en ningún estado) de esa farmacia.
- **D-04 = A (2026-11-29) · Reservas abiertas al suspender una farmacia (`F025-RF23`):**
  - Cancelar atómicamente todas las `PENDIENTE` y `CONFIRMADA` abiertas, liberando `cantidad_comprometida` una sola vez (sin tocar `cantidad_fisica`), registrando transición (`origen='PLATAFORMA'`, `motivo='FARMACIA_SUSPENDIDA'`) y avisando vía `f04.outbox_evento` (`RESERVA_CANCELADA`).
- **D-05 = A (2026-11-29) · Miembros de una farmacia suspendida (`F025-RF23`):**
  - Bloqueo operativo completo de edición y consultas privadas de operación, conservando solo la visibilidad del estado suspendido y su registro de auditoría (motivo y fecha, sin exponer al actor de plataforma) para el dueño.
- **D-06 = B → APROBADO (2026-11-29) · Aprobación del paquete de 6 SQL:**
  - Ajustados `f07_012_gate6_policy_owner.sql` y `f025_018_production_readiness.sql` según `D-01 = A` en el commit `9cef22e`. **Aprobados por Andre el 2026-11-29** (ver [approval.md](approval.md)) con sus SHA-256 sobre LF exactos y copiados sin cambios a `backend/migrations/`.
- **D-07 = A (2026-11-29) · Objetivos iniciales de copia de seguridad y restauración (Constitution XI):**
  - Backup lógico diario cifrado (`RPO ≤ 24 h`, `RTO ≤ 60 min`), retención 7 diarios + 4 semanales + 3 mensuales, y simulacro de restauración mensual en base efímera.
  - **Nota de costo:** guardar las copias fuera del servidor (por ejemplo, en S3) tiene un costo que se decide en el **paso 8** (AWS manual con autorización por recurso); hasta entonces rige el límite de US\$0.
- **D-08 = A (2026-11-29) · Corrección de `backend/tests/notifications/notifications.rls.test.ts` (`f05:rls`):**
  - Actualizada su línea 5 para aceptar `/^\/farmafind_f01_test(_[a-f0-9]{12})?$/` (igual que F01–F04) y verificada en base efímera; se incorporará a `review-all.ps1` y al CI en la fase de implementación.
