-- Spec 029 (paso 3 — Base de datos para uso real) · PROPUESTA SQL (NO aplicada en backend/migrations).
-- Destino tras aprobación: backend/migrations/f025/018_production_readiness.sql
-- Reemplaza las guardias solo-TEST (cluster_name='farmafind-f025-test' / farmafind_f01_test_<12hex> /
-- marca F07) de las funciones y disparadores (a) de f025 por f025.is_environment_authorized(), respaldada
-- por la tabla cerrada f025.entorno_autorizado (FORCE RLS), que:
--   1) prohíbe siempre farmafind_f01_test,
--   2) exige coincidencia entre entorno (TEST/PRODUCCION) y db_nombre_esperado = current_database(),
--      impidiendo ejecutar por error un respaldo TEST restaurado en producción o viceversa,
--   3) habilita en una base nueva de producción (donde 010 y 014–017 solo-TEST se omiten) todo lo funcional
--      de 014–017 de forma idempotente, sin tocar ni habilitar los adjuntos sintéticos de 010.
-- Aditiva; sin DROP ... CASCADE; sin modificar ninguna migración histórica aprobada.

DO $guard$
BEGIN
  IF current_database() = 'farmafind_f01_test' THEN
    RAISE EXCEPTION 'F02.5: prohibido ejecutar sobre la base persistente farmafind_f01_test'
      USING ERRCODE = '42501';
  END IF;
END;
$guard$;

GRANT CREATE ON SCHEMA f025 TO f025_policy, f025_activation_executor;
GRANT SELECT (restringida_motivo, mfa_verificada_at) ON f01.sesion TO f025_policy;

-- ---------------------------------------------------------------------------
-- 1) Tabla cerrada de autorización de entorno + función verificadora.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS f025.entorno_autorizado (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  entorno text NOT NULL CHECK (entorno IN ('TEST', 'PRODUCCION')),
  habilitado boolean NOT NULL DEFAULT true,
  db_nombre_esperado text NOT NULL CHECK (
    db_nombre_esperado <> 'farmafind_f01_test'
    AND char_length(btrim(db_nombre_esperado)) BETWEEN 1 AND 63
  ),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

INSERT INTO f025.entorno_autorizado(id, entorno, habilitado, db_nombre_esperado)
VALUES (
  true,
  CASE WHEN current_database() ~ '^farmafind_f01_test_[a-f0-9]{12}$' THEN 'TEST' ELSE 'PRODUCCION' END,
  true,
  current_database()
)
ON CONFLICT (id) DO NOTHING;

REVOKE ALL ON f025.entorno_autorizado FROM PUBLIC;
ALTER TABLE f025.entorno_autorizado ENABLE ROW LEVEL SECURITY;
ALTER TABLE f025.entorno_autorizado FORCE ROW LEVEL SECURITY;
GRANT SELECT (id, entorno, habilitado, db_nombre_esperado)
  ON f025.entorno_autorizado TO f025_policy, f025_activation_executor;

DO $pol$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'f025' AND tablename = 'entorno_autorizado' AND policyname = 'f025_entorno_lectura'
  ) THEN
    CREATE POLICY f025_entorno_lectura ON f025.entorno_autorizado
      FOR SELECT TO f025_policy, f025_activation_executor USING (id = true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'f025' AND tablename = 'entorno_autorizado' AND policyname = 'f025_entorno_migrador'
  ) THEN
    EXECUTE format(
      'CREATE POLICY f025_entorno_migrador ON f025.entorno_autorizado FOR ALL TO %I USING (id = true) WITH CHECK (id = true)',
      current_user
    );
  END IF;
END;
$pol$;

CREATE OR REPLACE FUNCTION f025.is_environment_authorized() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, f025
AS $function$
  SELECT current_database() <> 'farmafind_f01_test'
    AND EXISTS (
      SELECT 1 FROM f025.entorno_autorizado e
      WHERE e.id = true
        AND e.habilitado = true
        AND e.db_nombre_esperado = current_database()
        AND (
          (e.entorno = 'TEST' AND current_database() ~ '^farmafind_f01_test_[a-f0-9]{12}$')
          OR (e.entorno = 'PRODUCCION' AND current_database() !~ '^farmafind_f01_test')
        )
    );
$function$;
REVOKE ALL ON FUNCTION f025.is_environment_authorized() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f025.is_environment_authorized() TO f025_policy, f025_activation_executor;
ALTER FUNCTION f025.is_environment_authorized() OWNER TO f025_policy;

-- ---------------------------------------------------------------------------
-- 2) Equivalente idempotente en producción de 014, 015, 016 y 017 (sin DO $guard$ TEST ni $repair$ DEMO).
-- ---------------------------------------------------------------------------

-- 2a) De 014: políticas de perfil privado, tabla f025.perfil_cambio y trigger de auditoría.
DO $p014$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'f01' AND tablename = 'delegacion' AND policyname = 'f025_owner_profile_grant'
  ) THEN
    CREATE POLICY f025_owner_profile_grant ON f01.delegacion
      FOR INSERT TO f025_activation_executor
      WITH CHECK (estado = 'ACTIVA' AND capacidad IN ('pharmacy.profile.read', 'pharmacy.profile.write')
        AND granted_by_usuario_id = f025.authenticated_actor()
        AND EXISTS (SELECT 1 FROM f025.activacion a
          JOIN f025.solicitud s ON s.id = a.solicitud_id
          JOIN f01.usuario_farmacia m ON m.id = a.membresia_dueno_id
          WHERE a.solicitud_id = NULLIF(current_setting('app.f025_application_id', true), '')::uuid
            AND a.membresia_dueno_id = delegacion.membresia_id
            AND a.farmacia_id = delegacion.farmacia_id
            AND a.revisor_id = delegacion.granted_by_usuario_id
            AND s.solicitante_id = m.usuario_id AND s.estado = 'APROBADA'
            AND m.farmacia_id = a.farmacia_id AND m.rol = 'DUENO' AND m.estado = 'ACTIVA'));
  END IF;
END;
$p014$;

DROP POLICY IF EXISTS f025_perfil_tenant_read ON f025.farmacia_perfil;
CREATE POLICY f025_perfil_tenant_read ON f025.farmacia_perfil
  FOR SELECT TO f01_runtime
  USING (farmacia_id = NULLIF(current_setting('app.farmacia_id', true), '')::uuid
    AND f025.authenticated_actor() IS NOT NULL
    AND EXISTS (SELECT 1 FROM f01.usuario_farmacia m
      JOIN f01.farmacia_referencia f ON f.id = m.farmacia_id
      JOIN f01.delegacion d ON d.membresia_id = m.id AND d.farmacia_id = m.farmacia_id
      WHERE m.farmacia_id = farmacia_perfil.farmacia_id
        AND m.usuario_id = f025.authenticated_actor() AND m.rol = 'DUENO'
        AND m.estado = 'ACTIVA' AND f.estado = 'ACTIVA'
        AND d.capacidad = 'pharmacy.profile.read' AND d.estado = 'ACTIVA'));

DROP POLICY IF EXISTS f025_perfil_tenant_contact_update ON f025.farmacia_perfil;
CREATE POLICY f025_perfil_tenant_contact_update ON f025.farmacia_perfil
  FOR UPDATE TO f01_runtime
  USING (farmacia_id = NULLIF(current_setting('app.farmacia_id', true), '')::uuid
    AND f025.authenticated_actor() IS NOT NULL
    AND EXISTS (SELECT 1 FROM f01.usuario_farmacia m
      JOIN f01.farmacia_referencia f ON f.id = m.farmacia_id
      JOIN f01.delegacion r ON r.membresia_id = m.id AND r.farmacia_id = m.farmacia_id
      JOIN f01.delegacion w ON w.membresia_id = m.id AND w.farmacia_id = m.farmacia_id
      WHERE m.farmacia_id = farmacia_perfil.farmacia_id
        AND m.usuario_id = f025.authenticated_actor() AND m.rol = 'DUENO'
        AND m.estado = 'ACTIVA' AND f.estado = 'ACTIVA'
        AND r.capacidad = 'pharmacy.profile.read' AND r.estado = 'ACTIVA'
        AND w.capacidad = 'pharmacy.profile.write' AND w.estado = 'ACTIVA'))
  WITH CHECK (farmacia_id = NULLIF(current_setting('app.farmacia_id', true), '')::uuid
    AND f025.authenticated_actor() IS NOT NULL
    AND EXISTS (SELECT 1 FROM f01.usuario_farmacia m
      JOIN f01.farmacia_referencia f ON f.id = m.farmacia_id
      JOIN f01.delegacion r ON r.membresia_id = m.id AND r.farmacia_id = m.farmacia_id
      JOIN f01.delegacion w ON w.membresia_id = m.id AND w.farmacia_id = m.farmacia_id
      WHERE m.farmacia_id = farmacia_perfil.farmacia_id
        AND m.usuario_id = f025.authenticated_actor() AND m.rol = 'DUENO'
        AND m.estado = 'ACTIVA' AND f.estado = 'ACTIVA'
        AND r.capacidad = 'pharmacy.profile.read' AND r.estado = 'ACTIVA'
        AND w.capacidad = 'pharmacy.profile.write' AND w.estado = 'ACTIVA'));
GRANT UPDATE (contacto, version, updated_at) ON f025.farmacia_perfil TO f01_runtime;

CREATE TABLE IF NOT EXISTS f025.perfil_cambio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farmacia_id uuid NOT NULL REFERENCES f025.farmacia_perfil(farmacia_id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES f01.usuario(id) ON DELETE RESTRICT,
  version_anterior integer NOT NULL,
  version_nueva integer NOT NULL CHECK (version_nueva = version_anterior + 1),
  correlation_id uuid NOT NULL,
  cambiado_en timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON f025.perfil_cambio FROM PUBLIC;
ALTER TABLE f025.perfil_cambio ENABLE ROW LEVEL SECURITY;
ALTER TABLE f025.perfil_cambio FORCE ROW LEVEL SECURITY;
GRANT INSERT ON f025.perfil_cambio TO f025_policy;

DO $pc$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'f025' AND tablename = 'perfil_cambio' AND policyname = 'f025_perfil_cambio_write'
  ) THEN
    CREATE POLICY f025_perfil_cambio_write ON f025.perfil_cambio FOR INSERT TO f025_policy
      WITH CHECK (actor_id = f025.authenticated_actor()
        AND farmacia_id = NULLIF(current_setting('app.farmacia_id', true), '')::uuid);
  END IF;
END;
$pc$;

CREATE OR REPLACE FUNCTION f025.audit_profile_contact() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, f01, f025
AS $function$
BEGIN
  IF NEW.farmacia_id IS DISTINCT FROM OLD.farmacia_id OR
     NEW.direccion IS DISTINCT FROM OLD.direccion OR
     NEW.departamento IS DISTINCT FROM OLD.departamento OR
     NEW.provincia IS DISTINCT FROM OLD.provincia OR
     NEW.distrito IS DISTINCT FROM OLD.distrito OR
     NEW.version IS DISTINCT FROM OLD.version + 1 OR
     NEW.contacto IS NOT DISTINCT FROM OLD.contacto OR
     current_setting('app.f025_profile_correlation', true) IS NULL OR
     f025.authenticated_actor() IS NULL THEN
    RAISE EXCEPTION 'F02.5: edición de perfil no autorizada' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  INSERT INTO f025.perfil_cambio(farmacia_id, actor_id, version_anterior, version_nueva, correlation_id)
    VALUES (OLD.farmacia_id, f025.authenticated_actor(), OLD.version, NEW.version,
      current_setting('app.f025_profile_correlation', true)::uuid);
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION f025.audit_profile_contact() FROM PUBLIC;
ALTER FUNCTION f025.audit_profile_contact() OWNER TO f025_policy;

DO $trg014$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'f025' AND c.relname = 'farmacia_perfil' AND t.tgname = 'f025_profile_contact_audit'
  ) THEN
    CREATE TRIGGER f025_profile_contact_audit BEFORE UPDATE ON f025.farmacia_perfil
      FOR EACH ROW EXECUTE FUNCTION f025.audit_profile_contact();
  END IF;
END;
$trg014$;

-- 2b) De 015: columnas/restricciones del outbox F02.5 y tablas de recepción de solicitudes en F05.
ALTER TABLE f025.outbox_evento ADD COLUMN IF NOT EXISTS reclamo_id uuid;
ALTER TABLE f025.outbox_evento DROP CONSTRAINT IF EXISTS outbox_evento_estado_check;
ALTER TABLE f025.outbox_evento ADD CONSTRAINT outbox_evento_estado_check
  CHECK (estado IN ('PENDIENTE', 'RECLAMADO', 'PUBLICADO', 'FALLIDO', 'BLOQUEADO'));
ALTER TABLE f025.outbox_evento ALTER COLUMN proximo_intento_en DROP NOT NULL;
UPDATE f025.outbox_evento SET proximo_intento_en = NULL
  WHERE estado IN ('PUBLICADO', 'BLOQUEADO') AND proximo_intento_en IS NOT NULL;

DO $c015$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'f025_reclamo_coherente'
      AND conrelid = 'f025.outbox_evento'::regclass
  ) THEN
    ALTER TABLE f025.outbox_evento ADD CONSTRAINT f025_reclamo_coherente
      CHECK ((reclamo_id IS NULL) = (reclamado_hasta IS NULL));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'f025_terminal_sin_proximo'
      AND conrelid = 'f025.outbox_evento'::regclass
  ) THEN
    ALTER TABLE f025.outbox_evento ADD CONSTRAINT f025_terminal_sin_proximo
      CHECK ((estado IN ('PUBLICADO', 'BLOQUEADO')) = (proximo_intento_en IS NULL));
  END IF;
END;
$c015$;

GRANT UPDATE (reclamo_id) ON f025.outbox_evento TO f05_outbox_publisher;
CREATE INDEX IF NOT EXISTS f025_outbox_pendiente_idx
  ON f025.outbox_evento(proximo_intento_en, creado_en, id)
  WHERE estado IN ('PENDIENTE', 'RECLAMADO', 'FALLIDO');

CREATE TABLE IF NOT EXISTS f05.recepcion_solicitud_evento (
  evento_id uuid PRIMARY KEY,
  solicitud_id uuid NOT NULL,
  destinatario_usuario_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('SOLICITUD_ENVIADA', 'SOLICITUD_OBSERVADA',
    'SOLICITUD_APROBADA', 'SOLICITUD_RECHAZADA')),
  version_solicitud integer NOT NULL CHECK (version_solicitud > 0),
  huella text NOT NULL CHECK (huella ~ '^[a-f0-9]{64}$'),
  correlation_id uuid NOT NULL,
  estado text NOT NULL CHECK (estado IN ('RECIBIDO', 'ENTREGADO')),
  recibido_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT f025_notification_logical_once UNIQUE (solicitud_id, tipo, version_solicitud, destinatario_usuario_id)
);
CREATE TABLE IF NOT EXISTS f05.entrega_solicitud_local (
  evento_id uuid PRIMARY KEY REFERENCES f05.recepcion_solicitud_evento(evento_id) ON DELETE RESTRICT,
  destinatario_usuario_id uuid NOT NULL,
  tipo text NOT NULL,
  correlation_id uuid NOT NULL,
  entregado_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS f05.intento_solicitud (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evento_id uuid NOT NULL REFERENCES f05.recepcion_solicitud_evento(evento_id) ON DELETE RESTRICT,
  destinatario_usuario_id uuid NOT NULL,
  numero integer NOT NULL CHECK (numero > 0),
  resultado text NOT NULL CHECK (resultado IN ('EXITO', 'REPETICION', 'CONFLICTO')),
  ocurrido_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (evento_id, numero)
);
CREATE INDEX IF NOT EXISTS f025_notification_recipient_idx
  ON f05.recepcion_solicitud_evento(destinatario_usuario_id, recibido_en DESC);
CREATE INDEX IF NOT EXISTS f025_delivery_recipient_idx
  ON f05.entrega_solicitud_local(destinatario_usuario_id, entregado_en DESC);
CREATE INDEX IF NOT EXISTS f025_attempt_recipient_idx
  ON f05.intento_solicitud(destinatario_usuario_id, ocurrido_en DESC);

REVOKE ALL ON f05.recepcion_solicitud_evento, f05.entrega_solicitud_local, f05.intento_solicitud FROM PUBLIC;
ALTER TABLE f05.recepcion_solicitud_evento ENABLE ROW LEVEL SECURITY;
ALTER TABLE f05.recepcion_solicitud_evento FORCE ROW LEVEL SECURITY;
ALTER TABLE f05.entrega_solicitud_local ENABLE ROW LEVEL SECURITY;
ALTER TABLE f05.entrega_solicitud_local FORCE ROW LEVEL SECURITY;
ALTER TABLE f05.intento_solicitud ENABLE ROW LEVEL SECURITY;
ALTER TABLE f05.intento_solicitud FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON f05.recepcion_solicitud_evento TO f05_notifications_runtime;
GRANT SELECT, INSERT, DELETE ON f05.entrega_solicitud_local, f05.intento_solicitud TO f05_notifications_runtime;

DO $p015$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'f05' AND tablename = 'recepcion_solicitud_evento' AND policyname = 'f025_notification_recipient') THEN
    CREATE POLICY f025_notification_recipient ON f05.recepcion_solicitud_evento
      FOR ALL TO f05_notifications_runtime
      USING (destinatario_usuario_id::text = NULLIF(current_setting('app.f05_recipient_id', true), ''))
      WITH CHECK (destinatario_usuario_id::text = NULLIF(current_setting('app.f05_recipient_id', true), ''));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'f05' AND tablename = 'entrega_solicitud_local' AND policyname = 'f025_delivery_recipient') THEN
    CREATE POLICY f025_delivery_recipient ON f05.entrega_solicitud_local
      FOR ALL TO f05_notifications_runtime
      USING (destinatario_usuario_id::text = NULLIF(current_setting('app.f05_recipient_id', true), ''))
      WITH CHECK (destinatario_usuario_id::text = NULLIF(current_setting('app.f05_recipient_id', true), ''));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'f05' AND tablename = 'intento_solicitud' AND policyname = 'f025_attempt_recipient') THEN
    CREATE POLICY f025_attempt_recipient ON f05.intento_solicitud
      FOR ALL TO f05_notifications_runtime
      USING (destinatario_usuario_id::text = NULLIF(current_setting('app.f05_recipient_id', true), ''))
      WITH CHECK (destinatario_usuario_id::text = NULLIF(current_setting('app.f05_recipient_id', true), ''));
  END IF;
END;
$p015$;

-- 2c) De 016 y 017: políticas de alta de membership.manage y GEO_LOCATION_PROPOSE para el nuevo dueño.
DO $p016_017$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'f01' AND tablename = 'delegacion' AND policyname = 'f025_owner_staff_manage_insert') THEN
    CREATE POLICY f025_owner_staff_manage_insert ON f01.delegacion
      FOR INSERT TO f025_activation_executor
      WITH CHECK (estado = 'ACTIVA' AND capacidad = 'membership.manage'
        AND granted_by_usuario_id = f025.authenticated_actor()
        AND EXISTS (SELECT 1 FROM f025.activacion a
          JOIN f025.solicitud s ON s.id = a.solicitud_id
          JOIN f01.usuario_farmacia m ON m.id = a.membresia_dueno_id
          WHERE a.solicitud_id = NULLIF(current_setting('app.f025_application_id', true), '')::uuid
            AND a.membresia_dueno_id = delegacion.membresia_id
            AND a.farmacia_id = delegacion.farmacia_id
            AND a.revisor_id = delegacion.granted_by_usuario_id
            AND s.solicitante_id = m.usuario_id
            AND s.farmacia_activada_id = a.farmacia_id
            AND s.estado = 'APROBADA'
            AND m.farmacia_id = a.farmacia_id AND m.rol = 'DUENO' AND m.estado = 'ACTIVA'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'f01' AND tablename = 'delegacion' AND policyname = 'f025_owner_location_insert') THEN
    CREATE POLICY f025_owner_location_insert ON f01.delegacion
      FOR INSERT TO f025_activation_executor
      WITH CHECK (estado = 'ACTIVA' AND capacidad = 'GEO_LOCATION_PROPOSE'
        AND granted_by_usuario_id = f025.authenticated_actor()
        AND EXISTS (SELECT 1 FROM f025.activacion a
          JOIN f025.solicitud s ON s.id = a.solicitud_id
          JOIN f01.usuario_farmacia m ON m.id = a.membresia_dueno_id
          WHERE a.solicitud_id = NULLIF(current_setting('app.f025_application_id', true), '')::uuid
            AND a.membresia_dueno_id = delegacion.membresia_id
            AND a.farmacia_id = delegacion.farmacia_id
            AND a.revisor_id = delegacion.granted_by_usuario_id
            AND s.solicitante_id = m.usuario_id
            AND s.farmacia_activada_id = a.farmacia_id
            AND s.estado = 'APROBADA'
            AND m.farmacia_id = a.farmacia_id AND m.rol = 'DUENO' AND m.estado = 'ACTIVA'));
  END IF;
END;
$p016_017$;

-- ---------------------------------------------------------------------------
-- 3) Reemplazo de guardias solo-TEST por f025.is_environment_authorized() en funciones (a).
-- ---------------------------------------------------------------------------

-- 3a) authenticated_actor: añade comprobación de sesión no restringida.
CREATE OR REPLACE FUNCTION f025.authenticated_actor() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, f01, f025
AS $function$
  SELECT u.id FROM f01.sesion s JOIN f01.usuario u ON u.id = s.usuario_id
  WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
    AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
    AND s.restringida_motivo IS NULL
    AND u.estado = 'ACTIVO'
  LIMIT 1;
$function$;
ALTER FUNCTION f025.authenticated_actor() OWNER TO f025_policy;

-- 3a-bis) has_capability (D-01 A): exige segundo factor verificado (mfa_verificada_at IS NOT NULL)
-- y sesión no restringida, igual que f01.has_platform_permission y f02.can_review_catalog.
CREATE OR REPLACE FUNCTION f025.has_capability(required_code text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, f01, f025
AS $function$
  SELECT required_code IN (
    'F025_APPLICATION_READ', 'F025_APPLICATION_REVIEW', 'F025_DOCUMENT_READ',
    'F025_APPLICATION_DECIDE', 'F025_PHARMACY_ACTIVATE'
  ) AND EXISTS (
    SELECT 1
    FROM f01.sesion s
    JOIN f01.usuario u ON u.id = s.usuario_id
    JOIN f01.platform_role_assignment a ON a.usuario_id = u.id
    JOIN f025.platform_capability_grant g ON g.actor_id = a.usuario_id
    WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
      AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
      AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
      AND s.mfa_verificada_at IS NOT NULL AND s.restringida_motivo IS NULL
      AND u.estado = 'ACTIVO'
      AND a.role_code = 'ADMINISTRADOR_PLATAFORMA' AND a.estado = 'ACTIVA'
      AND g.capability_code = required_code AND g.estado = 'ACTIVA'
  );
$function$;
REVOKE ALL ON FUNCTION f025.has_capability(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f025.has_capability(text) TO f01_runtime, f025_activation_executor;
ALTER FUNCTION f025.has_capability(text) OWNER TO f025_policy;

-- 3b) activate_application (004).
CREATE OR REPLACE FUNCTION f025.activate_application(application_id uuid, expected_version integer,
  idempotency_key text, decision_reason text, correlation uuid)
RETURNS TABLE(activated_farmacia_id uuid, owner_membership_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, f01, f025
AS $function$
DECLARE
  actor uuid;
  request_row f025.solicitud%ROWTYPE;
  previous f025.activacion%ROWTYPE;
  pharmacy uuid;
  membership uuid;
BEGIN
  IF NOT f025.is_environment_authorized() THEN
    RAISE EXCEPTION 'F02.5: entorno no autorizado' USING ERRCODE = '42501';
  END IF;
  actor := f025.authenticated_actor();
  IF actor IS NULL OR NOT f025.has_capability('F025_APPLICATION_DECIDE') OR
     NOT f025.has_capability('F025_PHARMACY_ACTIVATE') OR
     application_id IS NULL OR expected_version IS NULL OR expected_version < 1 OR
     idempotency_key IS NULL OR char_length(idempotency_key) NOT BETWEEN 16 AND 200 OR
     decision_reason IS NULL OR char_length(btrim(decision_reason)) NOT BETWEEN 8 AND 500 OR
     correlation IS NULL THEN
    RAISE EXCEPTION 'F02.5: aprobación no autorizada' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.f025_application_id', application_id::text, true);
  SELECT * INTO request_row FROM f025.solicitud s WHERE s.id = application_id FOR UPDATE;
  IF NOT FOUND OR request_row.solicitante_id = actor THEN
    RAISE EXCEPTION 'F02.5: solicitud no visible' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO previous FROM f025.activacion a WHERE a.solicitud_id = application_id;
  IF FOUND THEN
    IF previous.idempotency_key <> idempotency_key OR request_row.estado <> 'APROBADA' THEN
      RAISE EXCEPTION 'F02.5: aprobación duplicada incompatible' USING ERRCODE = '23505';
    END IF;
    activated_farmacia_id := previous.farmacia_id;
    owner_membership_id := previous.membresia_dueno_id;
    RETURN NEXT;
    RETURN;
  END IF;
  IF request_row.estado <> 'EN_REVISION' OR request_row.version <> expected_version THEN
    RAISE EXCEPTION 'F02.5: estado o versión en conflicto' USING ERRCODE = '40001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM f01.usuario u
                 WHERE u.id = request_row.solicitante_id AND u.estado = 'ACTIVO') THEN
    RAISE EXCEPTION 'F02.5: solicitante inactivo' USING ERRCODE = '42501';
  END IF;
  INSERT INTO f01.farmacia_referencia(nombre_publico)
    VALUES (request_row.nombre_comercial) RETURNING id INTO pharmacy;
  UPDATE f025.solicitud SET estado = 'APROBADA', farmacia_activada_id = pharmacy,
    decided_at = now(), updated_at = now(), version = version + 1 WHERE id = application_id;
  INSERT INTO f01.usuario_farmacia(usuario_id, farmacia_id, rol, estado, changed_by_usuario_id)
    VALUES (request_row.solicitante_id, pharmacy, 'DUENO', 'ACTIVA', actor)
    RETURNING id INTO membership;
  INSERT INTO f025.farmacia_perfil(farmacia_id, contacto, direccion, departamento, provincia, distrito)
    VALUES (pharmacy, request_row.contacto, request_row.direccion, request_row.departamento,
      request_row.provincia, request_row.distrito);
  INSERT INTO f025.revision(solicitud_id, actor_id, accion, estado_anterior, estado_nuevo,
    motivo, version_anterior, version_nueva, correlation_id)
    VALUES (application_id, actor, 'APROBAR', 'EN_REVISION', 'APROBADA', decision_reason,
      request_row.version, request_row.version + 1, correlation);
  INSERT INTO f025.activacion(solicitud_id, farmacia_id, membresia_dueno_id, revisor_id,
    idempotency_key, correlation_id)
    VALUES (application_id, pharmacy, membership, actor, idempotency_key, correlation);
  activated_farmacia_id := pharmacy;
  owner_membership_id := membership;
  RETURN NEXT;
END;
$function$;
ALTER FUNCTION f025.activate_application(uuid, integer, text, text, uuid)
  OWNER TO f025_activation_executor;

-- 3c) change_application (006/011).
CREATE OR REPLACE FUNCTION f025.change_application(p_application uuid, p_version integer, p_action text,
  p_reason text, p_correlation uuid)
RETURNS TABLE(application_id uuid, new_state text, new_version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, f01, f025
AS $fn$
DECLARE v_request f025.solicitud%ROWTYPE; v_actor uuid; v_next text; v_event text;
BEGIN
  IF NOT f025.is_environment_authorized() THEN
    RAISE EXCEPTION 'F02.5: entorno no autorizado' USING ERRCODE = '42501';
  END IF;
  v_actor := f025.authenticated_actor();
  IF v_actor IS NULL OR p_application IS NULL OR p_version IS NULL OR p_version < 1
    OR p_correlation IS NULL OR p_action NOT IN
      ('ENVIAR', 'REENVIAR', 'CANCELAR', 'INICIAR_REVISION', 'OBSERVAR', 'RECHAZAR') THEN
    RAISE EXCEPTION 'F02.5: operacion no autorizada' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_request FROM f025.solicitud s WHERE s.id = p_application FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'F02.5: solicitud no visible' USING ERRCODE = '42501'; END IF;
  IF v_request.version <> p_version THEN RAISE EXCEPTION 'F02.5: version en conflicto' USING ERRCODE = '40001'; END IF;
  CASE p_action
    WHEN 'ENVIAR' THEN
      IF v_request.solicitante_id <> v_actor OR v_request.estado <> 'BORRADOR' THEN
        RAISE EXCEPTION 'F02.5: envio no autorizado' USING ERRCODE = '42501'; END IF;
      v_next := 'PENDIENTE'; v_event := 'SOLICITUD_ENVIADA';
    WHEN 'REENVIAR' THEN
      IF v_request.solicitante_id <> v_actor OR v_request.estado <> 'OBSERVADA' THEN
        RAISE EXCEPTION 'F02.5: reenvio no autorizado' USING ERRCODE = '42501'; END IF;
      v_next := 'PENDIENTE'; v_event := 'SOLICITUD_ENVIADA';
    WHEN 'CANCELAR' THEN
      IF v_request.solicitante_id <> v_actor OR v_request.estado NOT IN
        ('BORRADOR', 'PENDIENTE', 'EN_REVISION', 'OBSERVADA') THEN
        RAISE EXCEPTION 'F02.5: cancelacion no autorizada' USING ERRCODE = '42501'; END IF;
      v_next := 'CANCELADA';
    WHEN 'INICIAR_REVISION' THEN
      IF v_request.solicitante_id = v_actor OR v_request.estado <> 'PENDIENTE' OR
        NOT f025.has_capability('F025_APPLICATION_REVIEW') THEN
        RAISE EXCEPTION 'F02.5: revision no autorizada' USING ERRCODE = '42501'; END IF;
      v_next := 'EN_REVISION';
    WHEN 'OBSERVAR' THEN
      IF v_request.solicitante_id = v_actor OR v_request.estado <> 'EN_REVISION' OR
        NOT f025.has_capability('F025_APPLICATION_REVIEW') THEN
        RAISE EXCEPTION 'F02.5: observacion no autorizada' USING ERRCODE = '42501'; END IF;
      v_next := 'OBSERVADA'; v_event := 'SOLICITUD_OBSERVADA';
    WHEN 'RECHAZAR' THEN
      IF v_request.solicitante_id = v_actor OR v_request.estado <> 'EN_REVISION' OR
        NOT f025.has_capability('F025_APPLICATION_DECIDE') THEN
        RAISE EXCEPTION 'F02.5: rechazo no autorizado' USING ERRCODE = '42501'; END IF;
      v_next := 'RECHAZADA'; v_event := 'SOLICITUD_RECHAZADA';
  END CASE;
  IF p_action IN ('OBSERVAR', 'RECHAZAR') AND
    (p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 8 AND 500) THEN
    RAISE EXCEPTION 'F02.5: motivo obligatorio' USING ERRCODE = '22023';
  END IF;
  UPDATE f025.solicitud s SET estado = v_next, version = s.version + 1, updated_at = now(),
    submitted_at = CASE WHEN v_next = 'PENDIENTE' THEN now() ELSE s.submitted_at END,
    decided_at = CASE WHEN v_next = 'RECHAZADA' THEN now() ELSE s.decided_at END
    WHERE s.id = p_application;
  INSERT INTO f025.revision(solicitud_id, actor_id, accion, estado_anterior, estado_nuevo,
    motivo, version_anterior, version_nueva, correlation_id)
    VALUES (p_application, v_actor, p_action, v_request.estado, v_next, p_reason,
      p_version, p_version + 1, p_correlation);
  IF v_event IS NOT NULL THEN
    INSERT INTO f025.outbox_evento(solicitud_id, destinatario_usuario_id, tipo, version_solicitud, correlation_id)
      VALUES (p_application, v_request.solicitante_id, v_event, p_version + 1, p_correlation);
  END IF;
  application_id := p_application; new_state := v_next; new_version := p_version + 1;
  RETURN NEXT;
END;
$fn$;
ALTER FUNCTION f025.change_application(uuid, integer, text, text, uuid) OWNER TO f025_policy;

-- 3d) list_applications y read_application (007).
CREATE OR REPLACE FUNCTION f025.list_applications(p_state text, p_limit integer)
RETURNS TABLE(id uuid, estado text, version integer, nombre_comercial text, solicitante_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, f025
AS $fn$
BEGIN
  IF NOT f025.is_environment_authorized() OR
    NOT f025.has_capability('F025_APPLICATION_READ') OR
    p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR
    (p_state IS NOT NULL AND p_state NOT IN
      ('BORRADOR', 'PENDIENTE', 'EN_REVISION', 'OBSERVADA', 'APROBADA', 'RECHAZADA', 'CANCELADA')) THEN
    RAISE EXCEPTION 'F02.5: lectura no autorizada' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT s.id, s.estado, s.version, s.nombre_comercial, s.solicitante_id
    FROM f025.solicitud s WHERE p_state IS NULL OR s.estado = p_state
    ORDER BY s.created_at DESC, s.id LIMIT p_limit;
END;
$fn$;
ALTER FUNCTION f025.list_applications(text, integer) OWNER TO f025_policy;

CREATE OR REPLACE FUNCTION f025.read_application(p_application uuid)
RETURNS TABLE(id uuid, estado text, version integer, nombre_comercial text, solicitante_id uuid,
  contacto text, direccion text, departamento text, provincia text, distrito text,
  representante text, ruc text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, f025
AS $fn$
BEGIN
  IF NOT f025.is_environment_authorized() OR
    p_application IS NULL OR NOT f025.has_capability('F025_APPLICATION_REVIEW') THEN
    RAISE EXCEPTION 'F02.5: detalle no autorizado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT s.id, s.estado, s.version, s.nombre_comercial, s.solicitante_id,
    s.contacto, s.direccion, s.departamento, s.provincia, s.distrito, s.representante, s.ruc
    FROM f025.solicitud s WHERE s.id = p_application;
END;
$fn$;
ALTER FUNCTION f025.read_application(uuid) OWNER TO f025_policy;

-- 3e) edit_application (008).
CREATE OR REPLACE FUNCTION f025.edit_application(p_id uuid, p_version integer, p_name text, p_contact text,
  p_address text, p_department text, p_province text, p_district text, p_representative text, p_ruc text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, f025
AS $fn$
DECLARE v_request f025.solicitud%ROWTYPE; v_actor uuid;
BEGIN
  IF NOT f025.is_environment_authorized() THEN
    RAISE EXCEPTION 'F02.5: entorno no autorizado' USING ERRCODE = '42501';
  END IF;
  v_actor := f025.authenticated_actor();
  IF v_actor IS NULL OR p_id IS NULL OR p_version IS NULL OR p_version < 1 OR
    p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 160 OR
    p_contact IS NULL OR char_length(btrim(p_contact)) NOT BETWEEN 1 AND 160 OR
    p_address IS NULL OR char_length(btrim(p_address)) NOT BETWEEN 1 AND 240 OR
    p_department IS NULL OR char_length(btrim(p_department)) NOT BETWEEN 1 AND 100 OR
    p_province IS NULL OR char_length(btrim(p_province)) NOT BETWEEN 1 AND 100 OR
    p_district IS NULL OR char_length(btrim(p_district)) NOT BETWEEN 1 AND 100 OR
    p_representative IS NULL OR char_length(btrim(p_representative)) NOT BETWEEN 1 AND 160 OR
    (p_ruc IS NOT NULL AND char_length(btrim(p_ruc)) NOT BETWEEN 1 AND 20) THEN
    RAISE EXCEPTION 'F02.5: entrada no valida' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_request FROM f025.solicitud s WHERE s.id = p_id FOR UPDATE;
  IF NOT FOUND OR v_request.solicitante_id <> v_actor OR
    v_request.estado NOT IN ('BORRADOR', 'OBSERVADA') THEN
    RAISE EXCEPTION 'F02.5: solicitud no visible' USING ERRCODE = '42501';
  END IF;
  IF v_request.version <> p_version THEN
    RAISE EXCEPTION 'F02.5: version en conflicto' USING ERRCODE = '40001';
  END IF;
  UPDATE f025.solicitud s SET nombre_comercial = btrim(p_name), contacto = btrim(p_contact),
    direccion = btrim(p_address), departamento = btrim(p_department), provincia = btrim(p_province),
    distrito = btrim(p_district), representante = btrim(p_representative),
    ruc = CASE WHEN p_ruc IS NULL THEN NULL ELSE btrim(p_ruc) END,
    version = s.version + 1, updated_at = now() WHERE s.id = p_id;
  RETURN p_version + 1;
END;
$fn$;
ALTER FUNCTION f025.edit_application(uuid, integer, text, text, text, text, text, text, text, text)
  OWNER TO f025_policy;

-- ---------------------------------------------------------------------------
-- 4) Disparadores de activación (SECURITY INVOKER): reemplazo de guardias solo-TEST.
-- ---------------------------------------------------------------------------

-- 4a) Inventario del dueño (009).
CREATE OR REPLACE FUNCTION f025.grant_owner_inventory_test() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, f01, f025
AS $function$
DECLARE capability text;
BEGIN
  IF NOT f025.is_environment_authorized()
     OR NEW.solicitud_id IS DISTINCT FROM NULLIF(current_setting('app.f025_application_id', true), '')::uuid
     OR NEW.revisor_id IS DISTINCT FROM f025.authenticated_actor()
     OR NOT f025.has_capability('F025_APPLICATION_DECIDE')
     OR NOT f025.has_capability('F025_PHARMACY_ACTIVATE') THEN
    RAISE EXCEPTION 'F02.5: delegacion de inventario no autorizada' USING ERRCODE = '42501';
  END IF;
  FOREACH capability IN ARRAY ARRAY['inventory.read', 'inventory.write',
    'inventory.import.preview', 'inventory.import.confirm', 'inventory.history'] LOOP
    INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
      VALUES (NEW.membresia_dueno_id, NEW.farmacia_id, capability, 'ACTIVA', NEW.revisor_id);
  END LOOP;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION f025.grant_owner_inventory_test() FROM PUBLIC;

-- 4b) Proyección pública mínima (012).
CREATE OR REPLACE FUNCTION f025.project_approved_pharmacy() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, f025, f03
AS $fn$
DECLARE v_address text;
BEGIN
  IF NOT f025.is_environment_authorized()
     OR NEW.solicitud_id IS DISTINCT FROM NULLIF(current_setting('app.f025_application_id', true), '')::uuid
     OR NOT f025.has_capability('F025_APPLICATION_DECIDE')
     OR NOT f025.has_capability('F025_PHARMACY_ACTIVATE') THEN
    RAISE EXCEPTION 'F02.5: proyeccion no autorizada' USING ERRCODE = '42501';
  END IF;
  SELECT s.direccion INTO v_address FROM f025.solicitud s
    WHERE s.id = NEW.solicitud_id AND s.estado = 'APROBADA'
      AND s.farmacia_activada_id = NEW.farmacia_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'F02.5: farmacia no aprobada' USING ERRCODE = '42501';
  END IF;
  INSERT INTO f03.farmacia_publica(farmacia_id, direccion_texto)
    VALUES (NEW.farmacia_id, v_address);
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION f025.project_approved_pharmacy() FROM PUBLIC;

-- 4c) Reservas del dueño (013).
CREATE OR REPLACE FUNCTION f025.grant_owner_reservations_test() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, f01, f025
AS $function$
DECLARE capability text;
BEGIN
  IF NOT f025.is_environment_authorized()
     OR NEW.solicitud_id IS DISTINCT FROM NULLIF(current_setting('app.f025_application_id', true), '')::uuid
     OR NEW.revisor_id IS DISTINCT FROM f025.authenticated_actor()
     OR NOT f025.has_capability('F025_APPLICATION_DECIDE')
     OR NOT f025.has_capability('F025_PHARMACY_ACTIVATE') THEN
    RAISE EXCEPTION 'F02.5: delegacion de reservas no autorizada' USING ERRCODE = '42501';
  END IF;
  FOREACH capability IN ARRAY ARRAY['reservation.read', 'reservation.accept',
    'reservation.deliver', 'reservation.settings'] LOOP
    INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
      VALUES (NEW.membresia_dueno_id, NEW.farmacia_id, capability, 'ACTIVA', NEW.revisor_id);
  END LOOP;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION f025.grant_owner_reservations_test() FROM PUBLIC;

-- 4d) Perfil del dueño (014).
CREATE OR REPLACE FUNCTION f025.grant_owner_profile_test() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, f01, f025
AS $function$
DECLARE capability text;
BEGIN
  IF NOT f025.is_environment_authorized()
     OR NEW.solicitud_id IS DISTINCT FROM NULLIF(current_setting('app.f025_application_id', true), '')::uuid
     OR NEW.revisor_id IS DISTINCT FROM f025.authenticated_actor()
     OR NOT f025.has_capability('F025_APPLICATION_DECIDE')
     OR NOT f025.has_capability('F025_PHARMACY_ACTIVATE') THEN
    RAISE EXCEPTION 'F02.5: perfil no autorizado' USING ERRCODE = '42501';
  END IF;
  FOREACH capability IN ARRAY ARRAY['pharmacy.profile.read', 'pharmacy.profile.write'] LOOP
    INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
      VALUES (NEW.membresia_dueno_id, NEW.farmacia_id, capability, 'ACTIVA', NEW.revisor_id);
  END LOOP;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION f025.grant_owner_profile_test() FROM PUBLIC;

-- 4e) Gestión de personal del dueño (016).
CREATE OR REPLACE FUNCTION f025.grant_owner_staff_manage_test() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, f01, f025
AS $function$
BEGIN
  IF NOT f025.is_environment_authorized()
     OR NEW.solicitud_id IS DISTINCT FROM NULLIF(current_setting('app.f025_application_id', true), '')::uuid
     OR NEW.revisor_id IS DISTINCT FROM f025.authenticated_actor()
     OR NOT f025.has_capability('F025_APPLICATION_DECIDE')
     OR NOT f025.has_capability('F025_PHARMACY_ACTIVATE') THEN
    RAISE EXCEPTION 'F02.5: gestion de personal no autorizada' USING ERRCODE = '42501';
  END IF;
  INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
    VALUES (NEW.membresia_dueno_id, NEW.farmacia_id, 'membership.manage', 'ACTIVA', NEW.revisor_id);
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION f025.grant_owner_staff_manage_test() FROM PUBLIC;

-- 4f) Propuesta de ubicación del dueño (017).
CREATE OR REPLACE FUNCTION f025.grant_owner_location_test() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, f01, f025
AS $function$
BEGIN
  IF NOT f025.is_environment_authorized()
     OR NEW.solicitud_id IS DISTINCT FROM NULLIF(current_setting('app.f025_application_id', true), '')::uuid
     OR NEW.revisor_id IS DISTINCT FROM f025.authenticated_actor()
     OR NOT f025.has_capability('F025_APPLICATION_DECIDE')
     OR NOT f025.has_capability('F025_PHARMACY_ACTIVATE') THEN
    RAISE EXCEPTION 'F02.5: permiso de ubicacion no autorizado' USING ERRCODE = '42501';
  END IF;
  INSERT INTO f01.delegacion(membresia_id, farmacia_id, capacidad, estado, granted_by_usuario_id)
    VALUES (NEW.membresia_dueno_id, NEW.farmacia_id, 'GEO_LOCATION_PROPOSE', 'ACTIVA', NEW.revisor_id);
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION f025.grant_owner_location_test() FROM PUBLIC;

-- Asegura que los disparadores de 014, 016 y 017 existan cuando esas migraciones solo-TEST se omiten en producción.
DO $trgs$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'f025' AND c.relname = 'activacion' AND t.tgname = 'f025_owner_profile_after_activation'
  ) THEN
    CREATE TRIGGER f025_owner_profile_after_activation AFTER INSERT ON f025.activacion
      FOR EACH ROW EXECUTE FUNCTION f025.grant_owner_profile_test();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'f025' AND c.relname = 'activacion' AND t.tgname = 'f025_owner_staff_manage_after_activation'
  ) THEN
    CREATE TRIGGER f025_owner_staff_manage_after_activation AFTER INSERT ON f025.activacion
      FOR EACH ROW EXECUTE FUNCTION f025.grant_owner_staff_manage_test();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'f025' AND c.relname = 'activacion' AND t.tgname = 'f025_owner_location_after_activation'
  ) THEN
    CREATE TRIGGER f025_owner_location_after_activation AFTER INSERT ON f025.activacion
      FOR EACH ROW EXECUTE FUNCTION f025.grant_owner_location_test();
  END IF;
END;
$trgs$;

REVOKE CREATE ON SCHEMA f025 FROM f025_policy, f025_activation_executor;

-- Concesión y revocación offline de capacidades F02.5 sin superusuario (solo f01_bootstrap_executor).
GRANT USAGE ON SCHEMA f025 TO f01_bootstrap_executor;
GRANT SELECT, INSERT (actor_id, capability_code, estado, approval_id, approval_sha256, reason),
      UPDATE (estado, revoked_at)
  ON f025.platform_capability_grant TO f01_bootstrap_executor;
DO $bootcap$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'f025' AND tablename = 'platform_capability_grant'
      AND policyname = 'f025_capability_bootstrap_manage'
  ) THEN
    CREATE POLICY f025_capability_bootstrap_manage ON f025.platform_capability_grant
      FOR ALL TO f01_bootstrap_executor USING (true) WITH CHECK (true);
  END IF;
END;
$bootcap$;
