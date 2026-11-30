-- Spec 029 (paso 3 — Base de datos para uso real) · PROPUESTA SQL (NO aplicada en backend/migrations).
-- Destino tras aprobación: backend/migrations/f07/012_gate6_policy_owner.sql
-- Gate 6 + D-01 A: transfiere f07.can_location_action al rol interno f01_policy_owner (NOLOGIN NOSUPERUSER NOBYPASSRLS),
-- rechaza sesiones restringidas (restringida_motivo IS NULL) en f07.can_location_action y f07.location_actor,
-- y exige segundo factor verificado (mfa_verificada_at IS NOT NULL) en f07.can_platform_location_review.

GRANT USAGE, CREATE ON SCHEMA f07 TO f01_policy_owner;
GRANT CREATE ON SCHEMA f07 TO f071_policy;
GRANT SELECT (restringida_motivo, mfa_verificada_at) ON f01.sesion TO f071_policy;

CREATE OR REPLACE FUNCTION f07.can_location_action(scope_id uuid, requested_capability text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01, f07
AS $policy$
  SELECT scope_id::text = NULLIF(current_setting('app.farmacia_id', true), '')
    AND requested_capability IN ('GEO_LOCATION_PROPOSE', 'GEO_LOCATION_REVIEW')
    AND EXISTS (
      SELECT 1 FROM f01.sesion s
      JOIN f01.usuario u ON u.id = s.usuario_id
      JOIN f01.usuario_farmacia m ON m.usuario_id = u.id AND m.farmacia_id = scope_id
      JOIN f01.farmacia_referencia f ON f.id = m.farmacia_id
      JOIN f01.delegacion d ON d.membresia_id = m.id AND d.farmacia_id = scope_id
      WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
        AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
        AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
        AND s.restringida_motivo IS NULL
        AND u.estado = 'ACTIVO' AND m.estado = 'ACTIVA' AND f.estado = 'ACTIVA'
        AND d.capacidad = requested_capability AND d.estado = 'ACTIVA'
    );
$policy$;

REVOKE ALL ON FUNCTION f07.can_location_action(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f07.can_location_action(uuid, text) TO f01_runtime;
ALTER FUNCTION f07.can_location_action(uuid, text) OWNER TO f01_policy_owner;

-- D-01 A: f07.location_actor rechaza sesiones restringidas y f07.can_platform_location_review exige 2FA verificado.
CREATE OR REPLACE FUNCTION f07.location_actor() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, f01, f07
AS $function$
  SELECT u.id FROM f01.sesion s JOIN f01.usuario u ON u.id = s.usuario_id
  WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
    AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
    AND s.restringida_motivo IS NULL
    AND u.estado = 'ACTIVO'
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION f07.location_actor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f07.location_actor() TO f01_runtime;
ALTER FUNCTION f07.location_actor() OWNER TO f071_policy;

CREATE OR REPLACE FUNCTION f07.can_platform_location_review(scope_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, f01, f07
AS $function$
  SELECT scope_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM f01.sesion s
    JOIN f01.usuario u ON u.id = s.usuario_id AND u.estado = 'ACTIVO'
    JOIN f01.platform_role_assignment r ON r.usuario_id = u.id
      AND r.role_code = 'ADMINISTRADOR_PLATAFORMA' AND r.estado = 'ACTIVA'
    JOIN f07.platform_location_grant g ON g.actor_id = u.id AND g.estado = 'ACTIVA'
    WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
      AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
      AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
      AND s.mfa_verificada_at IS NOT NULL AND s.restringida_motivo IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM f01.usuario_farmacia m
        WHERE m.usuario_id = u.id AND m.farmacia_id = scope_id
      )
  );
$function$;
REVOKE ALL ON FUNCTION f07.can_platform_location_review(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f07.can_platform_location_review(uuid) TO f01_runtime;
ALTER FUNCTION f07.can_platform_location_review(uuid) OWNER TO f071_policy;

REVOKE CREATE ON SCHEMA f07 FROM f01_policy_owner, f071_policy;

-- Concesión y revocación offline de revisores de ubicación sin superusuario (solo f01_bootstrap_executor).
GRANT USAGE ON SCHEMA f07 TO f01_bootstrap_executor;
GRANT SELECT, INSERT (actor_id, estado, approval_id, approval_sha256, reason),
      UPDATE (estado, revoked_at)
  ON f07.platform_location_grant TO f01_bootstrap_executor;
CREATE POLICY f071_location_grant_bootstrap ON f07.platform_location_grant
  FOR ALL TO f01_bootstrap_executor USING (true) WITH CHECK (true);
