# Implementation Plan: F09.0 — Preparación de la base de datos para uso real (Paso 3)

**Branch**: `feat/f090-base-datos-produccion` | **Base**: `main` (`49e7e29`) | **Spec**: [spec.md](spec.md)
**Status**: **Aprobado por Andre el 2026-11-29 (Etapa 2A: los 6 SQL del commit `9cef22e` fueron copiados literalmente a `backend/migrations/` y el migrador único `scripts/db/migrate-all.mjs` fue implementado y verificado en bases efímeras; ver `approval.md`).**

---

## Resumen ejecutivo

Este plan diseña los cambios mínimos, aditivos y verificables para que FarmaFind pueda inicializar y operar una base PostgreSQL 18 real desde cero sin superusuarios ni `BYPASSRLS`:

1. **Gate 6 (`SECURITY DEFINER`):** audita las **62 funciones `SECURITY DEFINER` activas** (75 sentencias `CREATE [OR REPLACE]` en el repo) y corrige las **35 funciones** que hoy pertenecen a `f01_migrator` (superusuario en Docker), además de cerrar la falta de validación de sesión en 3 funciones de invitaciones (`f01/013`) y el bloqueo previo a permiso en `f01.revoke_platform_role` (`f01/010`).
2. **Clasificación y habilitación productiva de `f025`:** separa las 17 migraciones de `f025` en **(a) necesarias en producción** y **(b) solo TEST/DEMO** (`010` adjuntos sintéticos y bloques `DO $guard$` / `$repair$` de `014`–`017`), reemplazando la guardia `cluster_name='farmafind-f025-test'` / `farmafind_f01_test_<12hex>` por `f025.is_environment_authorized()` (tabla `f025.entorno_autorizado` con `FORCE RLS`).
3. **Migrador único + BOOT/GLO + backup/restore:** diseña `npm run db:migrate` (`scripts/db/migrate-all.mjs`) con lista cerrada de SHA-256 (LF) para las 69 migraciones existentes y las 6 nuevas, modo `--dry-run`, configuración por variables de entorno, rechazo estricto de DEMO/`farmafind_f01_test`, soporte real para migrador `NOSUPERUSER NOBYPASSRLS` en PostgreSQL 18 (`createrole_self_grant = 'set, inherit'` + `CREATE` temporal de esquema revocado antes de `COMMIT`), alta offline del primer administrador y procedimiento de respaldo cifrado y restauración.
4. **`F025-RF23` (suspensión y reactivación de farmacias):** especifica las opciones y propone `f025_019_pharmacy_suspension.sql` con rol ejecutor dedicado `f025_suspension_executor` (`NOLOGIN NOSUPERUSER NOBYPASSRLS`), exigencia de 2FA, anticonflicto de membresía, cancelación atómica de reservas abiertas, auditoría inmutable y Outbox hacia F05.

---

## Revisión constitucional

| Principio | Cumplimiento |
|---|---|
| VII · PostgreSQL como fuente oficial | Todo estado, autorización, cancelación atómica de reservas, auditoría y Outbox ocurre en transacciones PostgreSQL. |
| VIII · Multi-tenant y RLS sin `BYPASSRLS` | `0` roles `SUPERUSER`/`BYPASSRLS` para aplicación o dueños de funciones `SECURITY DEFINER`. Todas las tablas privadas y nuevas conservan `ENABLE` y `FORCE ROW LEVEL SECURITY`. |
| X · Unit of Work, Outbox y Notificaciones | `suspend_pharmacy` y `reactivate_pharmacy` graban cambio de estado, cancelación/liberación de stock, auditoría y Outbox en una sola transacción; F05 sigue como servicio separado. |
| XI · Backup, retención y restauración | Respaldo lógico periódico cifrado (`pg_dump -Fc`), SHA-256, retención 7d/4s/3m y simulacro mensual en base efímera con verificación Gate 6. |
| XII / Costos | US$0 en esta etapa; cero recursos AWS creados. |
| XV / XVIII · Continuidad y puertas | Ninguna de las 69 migraciones aprobadas se edita; cero `DROP ... CASCADE`; ningún SQL pasa a `backend/migrations/` sin aprobación expresa de Andre. |
| XX · Datos ficticios y secretos | Contraseñas de roles solo por variables de entorno, nunca en archivos ni logs; pruebas solo en bases efímeras. |

---

## Parte 1 · Revisión Gate 6 (resumen y remediación)

- **Recuento real en el catálogo `pg_proc` actual:** **72 funciones activas** en los esquemas `f01`, `f02`, `f03`, `f04`, `f05`, `f07`, `f025` (**62 `SECURITY DEFINER`** y 10 `SECURITY INVOKER`). En archivos SQL hay **75 sentencias `CREATE [OR REPLACE] FUNCTION ... SECURITY DEFINER`** (13 son reemplazos de versiones anteriores; `f02/008_catalog_proposals.sql` añadió 7 nuevas y `f03/004` + `f07/011` añadieron 1 nueva).
- **Criterios verificados (6/6):** (1) `SET search_path` fijo sin `public`, (2) `REVOKE ALL FROM PUBLIC` + `EXECUTE` mínimo, (3) dueño `NOSUPERUSER NOBYPASSRLS NOLOGIN`, (4) validación de sesión/permiso antes de leer/escribir, (5) cero SQL dinámico (`EXECUTE`) con datos de usuario (`0` encontrados en todo el repositorio), (6) sin elusión indebida de `FORCE RLS`.
- **Resultados antes de las migraciones propuestas:**
  - **OK:** 10 funciones (`f03.*` × 4, `f07.list_public_pharmacies`, `f07.public_opening_hours`, `f02.can_review_catalog`, `f02.start_catalog_review`, `f02.mark_catalog_sample`, `f025.audit_profile_contact`).
  - **OBSERVACIÓN:** 17 funciones (`f02.catalog_actor`, `f02.catalog_review_access`, `f02.submit_catalog_proposals`, `f02.decide_catalog_proposals`, `f04.reserve_stock`, `f04.close_reservation_stock`, `f07.location_actor`, `f07.can_platform_location_review`, `f025.authenticated_actor`, `f025.has_capability`, `f025.activate_application`, `f025.change_application`, `f025.list_applications`, `f025.read_application`, `f025.edit_application`, `f025.add_test_document`, `f025.read_test_document`). Motivos principales: guardias solo-TEST en `f025`, falta de `restringida_motivo IS NULL` o 2FA en plataforma (`D-01`), o políticas `USING (true)` sobre rol `NOLOGIN` compensadas por validaciones PL/pgSQL.
  - **RIESGO:** **35 funciones** (31 en `f01`, 1 en `f02`, 2 en `f04`, 1 en `f07`), todas propiedad de `f01_migrator` (`SUPERUSER`/`BYPASSRLS` en Docker) y sin políticas RLS para un dueño `NOSUPERUSER`; además, 3 funciones de `f01/013` (`list_my_invitations`, `accept_staff_invitation`, `decline_staff_invitation`) no validaban sesión viva en `f01.sesion`, y `f01.revoke_platform_role` ejecutaba `FOR UPDATE` antes de validar permiso.
- **Remediación propuesta (4 archivos SQL aditivos):**
  - `sql/f01_018_gate6_definer_hardening.sql`: crea `f01_policy_owner` y `f01_bootstrap_owner` (`NOLOGIN NOSUPERUSER NOBYPASSRLS`), concede permisos mínimos y políticas `FORCE RLS` acotadas (p. ej. `f01_policy_owner` nunca puede insertar `DUENO` ni `membership.manage`), corrige las 3 funciones de invitaciones (`f01/013`), reordena `revoke_platform_role`, añade `restringida_motivo IS NULL` en `can_manage_local_worker` y transfiere las 31 funciones de `f01`.
  - `sql/f02_009_gate6_policy_owner.sql`: transfiere `f02.can_inventory_action` a `f01_policy_owner`, añade `restringida_motivo IS NULL` y habilita concesión offline de `f02.catalogo_revisor` para `f01_bootstrap_executor`.
  - `sql/f04_010_gate6_policy_owner.sql`: transfiere `f04.can_reservation_action` y `f04.has_live_actor` a `f01_policy_owner` y añade `restringida_motivo IS NULL`.
  - `sql/f07_012_gate6_policy_owner.sql`: transfiere `f07.can_location_action` a `f01_policy_owner`, añade `restringida_motivo IS NULL` y habilita concesión offline de `f07.platform_location_grant` para `f01_bootstrap_executor`.

---

## Parte 2 · Clasificación (a)/(b) de `f025` y guardia productiva

- **(a) Necesarias en producción (12 migraciones ejecutables directo + 4 contenidos funcionales trasladados a `018`):**
  - Ejecutables directamente en producción: `001`–`009`, `011`–`013`.
  - **Evidencia explícita sobre `f025/009_owner_inventory_test.sql` y `f025/013_owner_reservations_test.sql` (verificado el 2026-11-29):** aunque sus cabeceras históricas digan «TEST-only», **ambas son estrictamente necesarias en producción** y `f025/018_production_readiness.sql` **no las duplica**:
    - `009` concede `GRANT INSERT (...) ON f01.delegacion TO f025_activation_executor` (sin el cual ningún disparador de activación puede insertar capacidades), crea la política `f025_owner_inventory_insert` (5 capacidades `inventory.*`) y crea el disparador `f025_owner_inventory_after_activation`.
    - `013` crea la política `f025_owner_reservations_insert` (4 capacidades `reservation.*`) y el disparador `f025_owner_reservations_after_activation`.
    - Ninguna de las dos tiene bloque `DO $guard$` de nivel archivo, por lo que aplican sin error en producción; `f025/018` solo reemplaza el cuerpo de sus dos funciones (`grant_owner_inventory_test` y `grant_owner_reservations_test`) sustituyendo la guardia solo-TEST por `f025.is_environment_authorized()`, sin duplicar políticas ni disparadores.
  - Contenidos funcionales de `014` (perfil privado + `perfil_cambio` + `audit_profile_contact` + trigger de perfil), `015` (columnas `reclamo_id`/`BLOQUEADO` de outbox + tablas F05 de solicitudes con `FORCE RLS`), `016` (capacidad `membership.manage` al activar) y `017` (capacidad `GEO_LOCATION_PROPOSE` al activar): sus archivos históricos llevan `DO $guard$` solo-TEST al inicio y fallan con `42501` fuera de TEST; `sql/f025_018_production_readiness.sql` crea de forma idempotente todas sus tablas, políticas, restricciones y disparadores sin los bloques `$repair$` de la DEMO.
- **(b) Solo TEST/DEMO — nunca ejecutar en producción:**
  - `010_documents_test.sql` (`f025.add_test_document`, `f025.read_test_document`): adjuntos sintéticos con expiración fija de 7 días y sin almacenamiento/verificación legal real.
  - Los bloques `DO $guard$` iniciales de `014`–`017` y los bloques `DO $repair$` históricos de `016`–`017` (reparación puntual de farmacias antiguas de la DEMO como HUAMANFAR).
- **Guardia productiva (`f025.entorno_autorizado` + `f025.is_environment_authorized()`):**
  - Tabla de fila única (`id boolean PRIMARY KEY DEFAULT true CHECK (id)`) con `FORCE RLS`, `entorno IN ('TEST','PRODUCCION')`, `habilitado boolean`, `db_nombre_esperado text`.
  - Bloquea siempre `farmafind_f01_test` y exige que `db_nombre_esperado = current_database()` y que `entorno` sea coherente con el nombre de la base (`TEST` solo para `farmafind_f01_test_<12hex>`, `PRODUCCION` solo para nombres distintos). Impide operar accidentalmente un dump TEST restaurado en producción o viceversa.

---

## Parte 3 · Diseño del migrador único, BOOT/GLO y backup/restore

### 3.1 Comando único: `npm run db:migrate` (`scripts/db/migrate-all.mjs`)

- **Flags:**
  - `--dry-run`: modo «solo mostrar» (solo lectura, valida guardias, SHA-256 y estado de `schema_migrations`, imprime `[APLICAR]` / `[OMITIR]` / `[EXCLUIDA EN PRODUCCION]` y roles a crear/verificar; sale 0 sin escribir).
  - `--env=production|test` (o `FARMAFIND_DB_ENV`, por defecto `production`).
  - `--provision-roles`: crea/actualiza de forma idempotente los roles `LOGIN` de aplicación tomando contraseñas exclusivamente de variables de entorno.
- **Variables de entorno (sin `127.0.0.1` ni `55431` fijos):**
  - Conexión del migrador: `DATABASE_MIGRATE_URL` (o `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `PGSSLMODE`).
  - Roles de aplicación (solo con `--provision-roles`; mínimo 32 caracteres aleatorios, nunca escritos en archivos ni mostrados en logs):
    - `FF_ROLE_RUNTIME_USER` / `FF_ROLE_RUNTIME_PASSWORD` → `GRANT f01_runtime`
    - `FF_ROLE_AUTH_USER` / `FF_ROLE_AUTH_PASSWORD` → `GRANT f01_auth`
    - `FF_ROLE_PUBLISHER_USER` / `FF_ROLE_PUBLISHER_PASSWORD` → `GRANT f05_outbox_publisher`
    - `FF_ROLE_NOTIFIER_USER` / `FF_ROLE_NOTIFIER_PASSWORD` → `GRANT f05_notifications_runtime`
    - `FF_ROLE_EXPIRATION_USER` / `FF_ROLE_EXPIRATION_PASSWORD` → `GRANT f04_expiration_worker`
    - `FF_ROLE_BOOTSTRAP_USER` / `FF_ROLE_BOOTSTRAP_PASSWORD` (opcional, ventana offline) → `GRANT f01_bootstrap_executor`
- **Guardias de seguridad obligatorias (fail-closed antes de abrir DDL):**
  1. Rechaza `farmafind_f01_test`, `postgres`, `template0`, `template1`, las dos bases conocidas de la DEMO (`farmafind_f01_test_d0570879cf41`, `farmafind_f01_test_0e5a2f669e60`) y cualquier base listada en `.cache/f025-docker/{state,demo}.local.json` o `.cache/manual-demo/state.local.json`.
  2. En `--env=production`: rechaza además cualquier base cuyo nombre empiece por `farmafind_f01_test` o cuyo comentario contenga `DEMO` o `TEST efimera`, y exige que el usuario migrador tenga `rolsuper = false AND rolbypassrls = false`.
  3. Rechaza ejecutarse como rol de aplicación (`f01_runtime`, `f01_auth`, `f05_*`, `f04_*`).
  4. Calcula el SHA-256 sobre LF de **todas** las migraciones del manifiesto cerrado (69 históricas + 6 nuevas) antes de ejecutar una sola línea; ante cualquier diferencia aborta sin cambios.
- **Orden de ejecución y manejo de migrador `NOSUPERUSER` en PostgreSQL 18:**
  1. **`f00`**: verifica versión PostgreSQL ≥ 16, usuario no superusuario (en producción), base no protegida y `createrole_self_grant = 'set, inherit'` en el rol migrador.
  2. **`f01`** (`001`–`017` + `018_gate6_definer_hardening.sql`).
  3. **`f02`** (`001`–`008` + `009_gate6_policy_owner.sql`).
  4. **`f03`** (`001`–`004`).
  5. **`f04`** (`001`–`009` + `010_gate6_policy_owner.sql`).
  6. **`f05`** (`001`–`003`).
  7. **`f07`** (`001`–`011` + `012_gate6_policy_owner.sql`).
  8. **`f025`**:
     - `production`: `001`–`009`, `011`–`013` (omite `010`, `014`–`017`) + `018_production_readiness.sql` + `019_pharmacy_suspension.sql`.
     - `test`: `001`–`017` + `018_production_readiness.sql` + `019_pharmacy_suspension.sql`.
  - *Hallazgo real verificado en PG 18.6 y por qué es segura la precreación de roles `NOLOGIN`:* algunas migraciones inmutables (`f02/008`, `f03/002`, `f04/005`, `f07/007`–`008`, `f025/001`, `006`–`011`) crean un rol interno `NOLOGIN` y en el mismo archivo ejecutan `ALTER FUNCTION ... OWNER TO <rol_interno>` sin `GRANT CREATE ON SCHEMA` previo. Bajo un migrador `NOSUPERUSER` en PG 18, `migrate-all.mjs` precrea (solo si no existe, dentro de la transacción de ese esquema) dichos roles internos con atributos estrictos `NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION`, les concede `CREATE ON SCHEMA` temporalmente y ejecuta `REVOKE CREATE ON SCHEMA` antes de `COMMIT`. **Es seguro porque:** (1) los roles no pueden iniciar sesión (`NOLOGIN`) ni evadir RLS (`NOBYPASSRLS`) ni crear objetos fuera de esa transacción atómica, (2) nacen con cero permisos hasta que cada migración aprobada concede únicamente sus permisos mínimos, (3) cada migración histórica ya usa `IF NOT EXISTS` y valida en su bloque `DO $roles$` que no tengan ningún privilegio indebido, y (4) si cualquier sentencia falla, `ROLLBACK` revierte todo.
  - *Bloqueo de concurrencia (`pg_try_advisory_lock`):* en modo escritura (`!dryRun`), `migrate-all.mjs` adquiere `pg_try_advisory_lock(290902026)` al iniciar y lo libera en `finally`, impidiendo que dos ejecuciones simultáneas corran sobre la misma base.
  - *Post-verificación automática:* consulta `pg_proc`/`pg_roles`/`pg_class` al cierre para asegurar Gate 6 en `0` violaciones y `FORCE RLS` en todas las tablas privadas.

### 3.2 Primer administrador de la plataforma (arranque offline BOOT/GLO)

1. **Requisitos previos:** base migrada con `db:migrate`, cuenta normal creada (autorregistro o alta offline con hash Argon2id, sin privilegios) y su UUID (`targetUserId`).
2. **Expediente firmado offline:** JSON canónico (`operation: 'INITIAL_PLATFORM_ADMIN'`, `role: 'ADMINISTRADOR_PLATAFORMA'`, `approvalId`, `targetUserId`, `reason`, `expiresAt` ≤ 15 min, `idempotencyKey` ≥ 16 chars, `integrityHash` SHA-256).
3. **Ejecución offline en consola/SSH (`scripts/db/bootstrap-platform-admin.mjs <expediente.json>`):**
   - Conecta con `DATABASE_BOOTSTRAP_URL` (rol miembro de `f01_bootstrap_executor`, `NOSUPERUSER NOBYPASSRLS`), rechaza DEMO/`farmafind_f01_test`.
   - En una transacción ejecuta `SET LOCAL ROLE f01_bootstrap_executor`, `f01.record_privileged_approval(...)` y `f01.execute_initial_bootstrap(...)` (uso único: falla con `23505` si ya existe un administrador activo; audita en `f01.global_audit`).
4. **Concesión de capacidades operativas offline (`scripts/db/grant-platform-capabilities.mjs <expediente.json>`):**
   - Bajo `SET LOCAL ROLE f01_bootstrap_executor` (habilitado por `f02_009`, `f07_012` y `f025_018` sin superusuario), concede explícitamente:
     - `f025.platform_capability_grant`: `F025_APPLICATION_READ`, `F025_APPLICATION_REVIEW`, `F025_APPLICATION_DECIDE`, `F025_PHARMACY_ACTIVATE`, `F025_PHARMACY_SUSPEND`, `F025_PHARMACY_REACTIVATE` (nunca `F025_DOCUMENT_READ` mientras no haya adjuntos productivos).
     - `f07.platform_location_grant`: revisión de ubicaciones.
     - `f02.catalogo_revisor`: revisión de propuestas de catálogo.
5. **Enrolamiento obligatorio de 2FA TOTP:** al primer inicio de sesión, el administrador enrola y verifica TOTP; hasta entonces PostgreSQL bloquea `/platform/**`, catálogo y `F025-RF23`.
6. **Cierre de ventana:** deshabilitar login del usuario técnico `ff_bootstrap` (`ALTER ROLE ff_bootstrap NOLOGIN`) hasta la siguiente ventana offline autorizada.

### 3.3 Copia de seguridad y restauración

- **Respaldo diario automatizado (host privado, sin secretos en CLI):**
  1. `pg_dump --format=custom --compress=9 --lock-wait-timeout=30000 --file=farmafind_YYYYMMDD_HHMM.dump` (credenciales por `.pgpass` modo `0600` o gestor de secretos).
  2. Calcular `sha256sum` del `.dump`.
  3. Cifrar el `.dump` en reposo (`age` o `gpg`/`openssl enc -aes-256-gcm` con clave fuera del servidor y fuera de Git).
  4. Retención recomendada (`D-07 = A`, 2026-11-29): **7 diarios + 4 semanales + 3 mensuales**; guardar copias fuera del servidor (p. ej. en S3) tiene un costo que se decide en el **paso 8** (AWS manual con autorización por recurso).
  5. Objetivos iniciales aprobados (`D-07 = A`, 2026-11-29): **RPO ≤ 24 h**, **RTO ≤ 60 min**.
- **Restauración probada (y simulacro mensual obligatorio):**
  1. Validar firma/descifrado y `sha256sum` del `.dump`.
  2. Crear una base nueva limpia y asegurar la existencia de roles `NOLOGIN` y `LOGIN` desde variables de entorno (cero superusuarios).
  3. Restaurar con `pg_restore --exit-on-error --single-transaction --dbname=<base_destino> backup.dump`.
  4. Si cambió el nombre de la base (p. ej. simulacro de restauración), actualizar de forma explícita y auditada `f025.entorno_autorizado.db_nombre_esperado` (protección contra restauración cruzada TEST↔PROD).
  5. Ejecutar verificación post-restauración: conteos clave, consulta Gate 6 (`0` violaciones), verificación `FORCE RLS` y prueba de aislamiento multi-tenant en transacción con `ROLLBACK`.

---

## Parte 4 · Propuestas SQL y SHA-256 sobre LF

Todos los archivos viven únicamente en `specs/029-f090-base-datos-produccion/sql/` (NO en `backend/migrations/`):

| Archivo propuesto | Destino tras aprobación | SHA-256 (LF) | Propósito |
|---|---|---|---|
| `f01_018_gate6_definer_hardening.sql` | `backend/migrations/f01/018_gate6_definer_hardening.sql` | `071A148CB636E2636A3F3CCFFA0254DD535556FF4729F32BCF21711698815212` | Roles `f01_policy_owner` y `f01_bootstrap_owner`, políticas `FORCE RLS`, fix invitaciones `013`, fix `revoke_platform_role`, transferencia de 31 funciones de `f01`. |
| `f02_009_gate6_policy_owner.sql` | `backend/migrations/f02/009_gate6_policy_owner.sql` | `16B918A05BC57D22B18173A2EFBCC40154E2829484F69ED92E5D75DDE041F665` | Transfiere `f02.can_inventory_action` a `f01_policy_owner` + `restringida_motivo IS NULL` + alta offline de `f02.catalogo_revisor` para `f01_bootstrap_executor`. |
| `f04_010_gate6_policy_owner.sql` | `backend/migrations/f04/010_gate6_policy_owner.sql` | `8056F6DEB9B64556BB4792558E23145E5EFA177F818A4C7FBA76A791F3E23415` | Transfiere `f04.can_reservation_action` y `f04.has_live_actor` a `f01_policy_owner` + `restringida_motivo IS NULL`. |
| `f07_012_gate6_policy_owner.sql` | `backend/migrations/f07/012_gate6_policy_owner.sql` | `E5AEDAE75B0949531FCF47B7D4439D7752D737FE244BB47B6F92091685C201B3` | Transfiere `f07.can_location_action` a `f01_policy_owner`, añade `restringida_motivo IS NULL` en `can_location_action`/`location_actor`, exige 2FA (`mfa_verificada_at IS NOT NULL`) en `f07.can_platform_location_review` (`D-01 = A`), y habilita alta offline de `f07.platform_location_grant` para `f01_bootstrap_executor`. |
| `f025_018_production_readiness.sql` | `backend/migrations/f025/018_production_readiness.sql` | `63F24A969BBB65A9499F7B7E899B5E492517D6D63A49E19D14E6374AF14C43FB` | `f025.entorno_autorizado` + `f025.is_environment_authorized()`, equivalente idempotente de `014`–`017`, exige 2FA (`mfa_verificada_at IS NOT NULL`) en `f025.has_capability` (`D-01 = A`), reemplazo de guardias solo-TEST en funciones/triggers `(a)`, endurecimiento de `f025_perfil_tenant_contact_update` y alta offline de `platform_capability_grant`. |
| `f025_019_pharmacy_suspension.sql` | `backend/migrations/f025/019_pharmacy_suspension.sql` | `A533F58C48511830F02A0AE2C3E4B03D6420246E2DCCDB8BA60957F1C607FA56` | `F025-RF23`: rol `f025_suspension_executor`, capacidades `F025_PHARMACY_SUSPEND`/`REACTIVATE`, auditoría inmutable, `f025.farmacia_outbox_evento`, cancelación atómica de reservas abiertas y funciones `suspend_pharmacy`/`reactivate_pharmacy`. |

---

## Riesgos y mitigaciones

- **Migrador `NOSUPERUSER` en PG 18 con migraciones inmutables:** resuelto y probado en contenedor efímero PG 18.6 usando `createrole_self_grant = 'set, inherit'` y concesión/revocación temporal de `CREATE ON SCHEMA` dentro de la transacción de cada esquema.
- **Compatibilidad de fixtures TEST al exigir 2FA (`D-01 A`):** si Andre aprueba `D-01 A`, se actualizarán los scripts `scripts/f025/verify-*.mjs` y `scripts/f07/verify-f071-matrix.mjs` en la fase de implementación para emitir sesiones con `mfa_verificada_at`.
- **Caché Redis F03 al suspender/reactivar:** el backend de `F025-RF23` deberá invalidar las claves de búsqueda F03 tras `COMMIT` (fuera de la transacción SQL, conforme al principio IX).
- **Documentos legales reales (`f025/010`):** quedan excluidos de producción hasta diseñar almacenamiento S3 privado y validación documental en un incremento futuro.
