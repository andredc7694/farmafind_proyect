-- Spec 029 (paso 3 — Base de datos para uso real) · PROPUESTA SQL (NO aplicada en backend/migrations).
-- Destino tras aprobación: backend/migrations/f04/010_gate6_policy_owner.sql
-- Gate 6: transfiere f04.can_reservation_action y f04.has_live_actor al rol interno f01_policy_owner
-- (NOLOGIN NOSUPERUSER NOBYPASSRLS) y rechaza sesiones restringidas (restringida_motivo IS NULL).

GRANT USAGE, CREATE ON SCHEMA f04 TO f01_policy_owner;

CREATE OR REPLACE FUNCTION f04.can_reservation_action(scope_id uuid, requested_capability text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01, f04
AS $policy$
  SELECT scope_id::text = NULLIF(current_setting('app.farmacia_id', true), '')
    AND requested_capability IN ('reservation.read', 'reservation.accept', 'reservation.deliver', 'reservation.settings')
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
        AND m.rol IN ('DUENO', 'ADMINISTRADOR', 'TRABAJADOR')
        AND d.capacidad = requested_capability AND d.estado = 'ACTIVA'
    );
$policy$;

CREATE OR REPLACE FUNCTION f04.has_live_actor()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $policy$
  SELECT EXISTS (
    SELECT 1 FROM f01.sesion s JOIN f01.usuario u ON u.id = s.usuario_id
    WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
      AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
      AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
      AND s.restringida_motivo IS NULL AND u.estado = 'ACTIVO'
  );
$policy$;

REVOKE ALL ON FUNCTION f04.can_reservation_action(uuid, text), f04.has_live_actor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f04.can_reservation_action(uuid, text) TO f01_runtime, f04_expiration_worker, f04_stock_executor;
GRANT EXECUTE ON FUNCTION f04.has_live_actor() TO f01_runtime, f04_stock_executor;
ALTER FUNCTION f04.can_reservation_action(uuid, text) OWNER TO f01_policy_owner;
ALTER FUNCTION f04.has_live_actor() OWNER TO f01_policy_owner;
REVOKE CREATE ON SCHEMA f04 FROM f01_policy_owner;
