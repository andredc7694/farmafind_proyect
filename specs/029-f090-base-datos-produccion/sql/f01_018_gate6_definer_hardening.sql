-- Spec 029 (paso 3 — Base de datos para uso real) · PROPUESTA SQL (NO aplicada en backend/migrations).
-- Destino tras aprobación: backend/migrations/f01/018_gate6_definer_hardening.sql
-- Gate 6: transfiere las 31 funciones SECURITY DEFINER de f01 desde el rol migrador a dos roles internos
-- NOLOGIN NOSUPERUSER NOBYPASSRLS (f01_policy_owner y f01_bootstrap_owner), cierra la validación de sesión
-- vigente en invitaciones (013), mueve la comprobación de permiso antes de FOR UPDATE en revoke_platform_role
-- (010) y añade comprobación de sesión no restringida en can_manage_local_worker (009).
-- Aditiva; sin DROP ... CASCADE; compatible con FORCE ROW LEVEL SECURITY sin BYPASSRLS.

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'f01_policy_owner') THEN
    CREATE ROLE f01_policy_owner NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'f01_bootstrap_owner') THEN
    CREATE ROLE f01_bootstrap_owner NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname IN ('f01_policy_owner', 'f01_bootstrap_owner')
      AND (rolsuper OR rolbypassrls OR rolcanlogin OR rolcreatedb OR rolcreaterole OR rolreplication)
  ) THEN
    RAISE EXCEPTION 'F01 Gate 6: rol interno con privilegios indebidos';
  END IF;
END;
$roles$;

GRANT USAGE, CREATE ON SCHEMA f01 TO f01_policy_owner, f01_bootstrap_owner;

-- ---------------------------------------------------------------------------
-- 1) Permisos mínimos y políticas RLS explícitas para f01_policy_owner (FORCE RLS).
-- ---------------------------------------------------------------------------
GRANT SELECT (id, email_canonico, alias_canonico, password_hash, estado, email_verificado_at, created_at, updated_at),
      INSERT (alias_canonico, password_hash),
      UPDATE (password_hash, email_canonico, email_verificado_at, updated_at)
  ON f01.usuario TO f01_policy_owner;
GRANT SELECT (id, estado, nombre_publico) ON f01.farmacia_referencia TO f01_policy_owner;
GRANT SELECT (role_code, permission_code) ON f01.platform_role_permission TO f01_policy_owner;
GRANT SELECT, UPDATE (consumed_at, consumed_by_usuario_id) ON f01.privileged_approval TO f01_policy_owner;
GRANT SELECT, INSERT (usuario_id, role_code, approval_id, granted_by_usuario_id),
      UPDATE (estado, revoked_by_usuario_id, revoked_at)
  ON f01.platform_role_assignment TO f01_policy_owner;
GRANT INSERT (actor_usuario_id, target_usuario_id, action, result, approval_id, correlation_id)
  ON f01.global_audit TO f01_policy_owner;

GRANT SELECT, UPDATE (estado, revoked_at, restringida_motivo, mfa_verificada_at)
  ON f01.sesion TO f01_policy_owner;
CREATE POLICY f01_policy_owner_sesion_select ON f01.sesion
  FOR SELECT TO f01_policy_owner USING (true);
CREATE POLICY f01_policy_owner_sesion_update ON f01.sesion
  FOR UPDATE TO f01_policy_owner USING (true) WITH CHECK (true);

GRANT SELECT, INSERT (usuario_id, farmacia_id, rol, estado, changed_by_usuario_id),
      UPDATE (estado, changed_by_usuario_id, updated_at)
  ON f01.usuario_farmacia TO f01_policy_owner;
CREATE POLICY f01_policy_owner_membresia_select ON f01.usuario_farmacia
  FOR SELECT TO f01_policy_owner USING (true);
CREATE POLICY f01_policy_owner_membresia_insert ON f01.usuario_farmacia
  FOR INSERT TO f01_policy_owner
  WITH CHECK (rol = 'TRABAJADOR' AND estado = 'ACTIVA');
CREATE POLICY f01_policy_owner_membresia_update ON f01.usuario_farmacia
  FOR UPDATE TO f01_policy_owner
  USING (rol = 'TRABAJADOR')
  WITH CHECK (rol = 'TRABAJADOR' AND estado IN ('ACTIVA', 'REVOCADA'));

GRANT SELECT, INSERT (membresia_id, farmacia_id, capacidad, granted_by_usuario_id),
      UPDATE (estado, revoked_at, granted_by_usuario_id, granted_at)
  ON f01.delegacion TO f01_policy_owner;
CREATE POLICY f01_policy_owner_delegacion_select ON f01.delegacion
  FOR SELECT TO f01_policy_owner USING (true);
CREATE POLICY f01_policy_owner_delegacion_insert ON f01.delegacion
  FOR INSERT TO f01_policy_owner
  WITH CHECK (capacidad IN (
    'reservation.read', 'reservation.accept', 'reservation.deliver', 'reservation.settings',
    'inventory.read', 'inventory.write', 'inventory.import.preview', 'inventory.import.confirm', 'inventory.history'
  ));
CREATE POLICY f01_policy_owner_delegacion_update ON f01.delegacion
  FOR UPDATE TO f01_policy_owner
  USING (true)
  WITH CHECK (estado = 'REVOCADA' OR capacidad IN (
    'reservation.read', 'reservation.accept', 'reservation.deliver', 'reservation.settings',
    'inventory.read', 'inventory.write', 'inventory.import.preview', 'inventory.import.confirm', 'inventory.history'
  ));

GRANT SELECT, INSERT (usuario_id, clave_hash, farmacia_id, emitida_por_usuario_id, motivo, emitida_at, expira_at),
      UPDATE (clave_hash, emitida_por_usuario_id, motivo, emitida_at, expira_at, consumida_at)
  ON f01.credencial_temporal TO f01_policy_owner;
CREATE POLICY f01_policy_owner_credencial ON f01.credencial_temporal
  FOR ALL TO f01_policy_owner USING (true) WITH CHECK (true);

GRANT SELECT, INSERT (farmacia_id, usuario_destino_id, invitado_por_usuario_id, expira_at),
      UPDATE (estado, resuelta_at)
  ON f01.invitacion_personal TO f01_policy_owner;
CREATE POLICY f01_policy_owner_invitacion ON f01.invitacion_personal
  FOR ALL TO f01_policy_owner USING (true) WITH CHECK (true);

GRANT SELECT, UPDATE (usado_at) ON f01.token_cuenta TO f01_policy_owner;
CREATE POLICY f01_policy_owner_token_select ON f01.token_cuenta
  FOR SELECT TO f01_policy_owner USING (true);
CREATE POLICY f01_policy_owner_token_update ON f01.token_cuenta
  FOR UPDATE TO f01_policy_owner USING (usado_at IS NULL) WITH CHECK (usado_at IS NOT NULL);

GRANT SELECT, INSERT (usuario_id, secreto_cifrado, nonce, estado),
      UPDATE (secreto_cifrado, nonce, estado, ultimo_paso_usado, activado_at, creado_at)
  ON f01.mfa_totp TO f01_policy_owner;
CREATE POLICY f01_policy_owner_mfa ON f01.mfa_totp
  FOR ALL TO f01_policy_owner USING (true) WITH CHECK (true);

GRANT SELECT, INSERT (usuario_id, nombre),
      UPDATE (nombre, telefono, tema, notif_reservas, notif_seguridad, updated_at)
  ON f01.perfil_usuario TO f01_policy_owner;
CREATE POLICY f01_policy_owner_perfil ON f01.perfil_usuario
  FOR ALL TO f01_policy_owner USING (true) WITH CHECK (true);

GRANT INSERT (actor_usuario_id, objetivo_usuario_id, farmacia_id, accion, resultado, correlation_id)
  ON f01.auditoria_identidad TO f01_policy_owner;
CREATE POLICY f01_policy_owner_auditoria_insert ON f01.auditoria_identidad
  FOR INSERT TO f01_policy_owner WITH CHECK (true);

-- ---------------------------------------------------------------------------
-- 2) Permisos mínimos y políticas RLS explícitas para f01_bootstrap_owner (solo BOOT/GLO).
-- ---------------------------------------------------------------------------
GRANT SELECT (id, estado) ON f01.usuario TO f01_bootstrap_owner;
GRANT SELECT, INSERT (id, operation, target_usuario_id, scope_farmacia_id, role_code, reason, expires_at, integrity_hash),
      UPDATE (consumed_at)
  ON f01.privileged_approval TO f01_bootstrap_owner;
GRANT SELECT, INSERT (usuario_id, role_code, approval_id)
  ON f01.platform_role_assignment TO f01_bootstrap_owner;
GRANT SELECT, INSERT (idempotency_key, operation, target_usuario_id, scope_farmacia_id, approval_id)
  ON f01.bootstrap_execution TO f01_bootstrap_owner;
GRANT INSERT (actor_usuario_id, target_usuario_id, action, result, approval_id, correlation_id)
  ON f01.global_audit TO f01_bootstrap_owner;
GRANT SELECT (id, farmacia_id, rol, estado),
      INSERT (usuario_id, farmacia_id, rol, estado, changed_by_usuario_id)
  ON f01.usuario_farmacia TO f01_bootstrap_owner;
CREATE POLICY f01_bootstrap_owner_dueno_select ON f01.usuario_farmacia
  FOR SELECT TO f01_bootstrap_owner USING (rol = 'DUENO');
CREATE POLICY f01_bootstrap_owner_dueno_insert ON f01.usuario_farmacia
  FOR INSERT TO f01_bootstrap_owner
  WITH CHECK (rol = 'DUENO' AND estado = 'ACTIVA');

-- ---------------------------------------------------------------------------
-- 3) Endurecimiento puntual de funciones detectadas en la revisión Gate 6.
-- ---------------------------------------------------------------------------

-- 3a) can_manage_local_worker: rechaza también sesiones restringidas (CAMBIO_CLAVE / MFA_PENDIENTE).
CREATE OR REPLACE FUNCTION f01.can_manage_local_worker(scope_id uuid, target_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $policy$
  SELECT
    scope_id::text = NULLIF(current_setting('app.farmacia_id', true), '')
    AND EXISTS (
      SELECT 1
      FROM f01.sesion AS s
      JOIN f01.usuario AS u ON u.id = s.usuario_id
      JOIN f01.usuario_farmacia AS m ON m.usuario_id = u.id AND m.farmacia_id = scope_id
      JOIN f01.farmacia_referencia AS f ON f.id = m.farmacia_id
      JOIN f01.delegacion AS d ON d.membresia_id = m.id AND d.farmacia_id = scope_id
      WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
        AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
        AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
        AND s.restringida_motivo IS NULL
        AND u.estado = 'ACTIVO'
        AND m.estado = 'ACTIVA' AND m.rol IN ('DUENO', 'ADMINISTRADOR')
        AND f.estado = 'ACTIVA'
        AND d.capacidad = 'membership.manage' AND d.estado = 'ACTIVA'
        AND (target_user_id IS NULL OR target_user_id <> u.id)
    );
$policy$;

-- 3b) revoke_platform_role: validar permiso ANTES de adquirir bloqueo FOR UPDATE.
CREATE OR REPLACE FUNCTION f01.revoke_platform_role(assignment uuid, approval uuid, correlation uuid)
RETURNS TABLE(id uuid, usuario_id uuid, role_code text, estado text, granted_at timestamptz, revoked_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $function$
DECLARE actor uuid := NULLIF(current_setting('app.actor_user_id', true), '')::uuid;
DECLARE target uuid;
DECLARE approved f01.privileged_approval%ROWTYPE;
BEGIN
  IF actor IS NULL OR NOT f01.has_platform_permission('PLATFORM_GLOBAL_AUTH_MANAGE') THEN
    RAISE EXCEPTION 'permiso insuficiente' USING ERRCODE = '42501';
  END IF;
  SELECT a.usuario_id INTO target FROM f01.platform_role_assignment a
    WHERE a.id = assignment AND a.estado = 'ACTIVA' FOR UPDATE;
  IF target IS NULL OR actor = target THEN
    RAISE EXCEPTION 'permiso insuficiente' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM f01.platform_role_assignment WHERE platform_role_assignment.estado = 'ACTIVA') <= 1 THEN
    RAISE EXCEPTION 'ultimo administrador' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO approved FROM f01.privileged_approval WHERE privileged_approval.id = approval FOR UPDATE;
  IF NOT FOUND OR approved.operation <> 'REVOKE_PLATFORM_ROLE' OR approved.target_usuario_id <> target OR
     approved.role_code <> 'ADMINISTRADOR_PLATAFORMA' OR approved.scope_farmacia_id IS NOT NULL OR
     approved.consumed_at IS NOT NULL OR approved.expires_at <= now() THEN
    RAISE EXCEPTION 'aprobacion invalida' USING ERRCODE = '42501';
  END IF;
  UPDATE f01.platform_role_assignment a SET estado = 'REVOCADA', revoked_by_usuario_id = actor, revoked_at = now()
    WHERE a.id = assignment
    RETURNING a.id, a.usuario_id, a.role_code, a.estado, a.granted_at, a.revoked_at
      INTO id, usuario_id, role_code, estado, granted_at, revoked_at;
  UPDATE f01.sesion SET estado = 'REVOCADA', revoked_at = now()
    WHERE sesion.usuario_id = target AND sesion.estado = 'VIGENTE';
  UPDATE f01.privileged_approval SET consumed_at = now(), consumed_by_usuario_id = actor
    WHERE privileged_approval.id = approval;
  INSERT INTO f01.global_audit(actor_usuario_id, target_usuario_id, action, result, approval_id, correlation_id)
    VALUES (actor, target, 'PLATFORM_ROLE_REVOKE', 'PERMITIDO', approval, correlation);
  RETURN NEXT;
END;
$function$;

-- 3c) Invitaciones propias (013): exigir sesión vigente, no restringida y usuario ACTIVO en la BD.
CREATE OR REPLACE FUNCTION f01.list_my_invitations()
RETURNS TABLE (id uuid, pharmacy_name text, state text, expires_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
DECLARE
  v_actor uuid;
BEGIN
  SELECT u.id INTO v_actor
    FROM f01.sesion s JOIN f01.usuario u ON u.id = s.usuario_id
   WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
     AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
     AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
     AND s.restringida_motivo IS NULL AND u.estado = 'ACTIVO'
   LIMIT 1;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT i.id, f.nombre_publico, i.estado, i.expira_at
      FROM f01.invitacion_personal i JOIN f01.farmacia_referencia f ON f.id = i.farmacia_id
     WHERE i.usuario_destino_id = v_actor AND i.estado = 'PENDIENTE' AND i.expira_at > now() AND f.estado = 'ACTIVA'
     ORDER BY i.creada_at DESC, i.id;
END;
$fn$;

CREATE OR REPLACE FUNCTION f01.accept_staff_invitation(p_invitation uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
DECLARE
  v_actor uuid;
  v_inv f01.invitacion_personal%ROWTYPE;
  v_membership f01.usuario_farmacia%ROWTYPE;
  v_id uuid;
BEGIN
  SELECT u.id INTO v_actor
    FROM f01.sesion s JOIN f01.usuario u ON u.id = s.usuario_id
   WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
     AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
     AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
     AND s.restringida_motivo IS NULL AND u.estado = 'ACTIVO'
   LIMIT 1;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_inv FROM f01.invitacion_personal WHERE id = p_invitation AND usuario_destino_id = v_actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No visible' USING ERRCODE = 'F0404'; END IF;
  IF v_inv.estado <> 'PENDIENTE' OR v_inv.expira_at <= now()
     OR NOT EXISTS (SELECT 1 FROM f01.farmacia_referencia WHERE id = v_inv.farmacia_id AND estado = 'ACTIVA') THEN
    RAISE EXCEPTION 'Conflicto' USING ERRCODE = 'F0409';
  END IF;
  SELECT * INTO v_membership FROM f01.usuario_farmacia WHERE usuario_id = v_actor AND farmacia_id = v_inv.farmacia_id FOR UPDATE;
  IF FOUND THEN
    IF v_membership.estado = 'REVOCADA' AND v_membership.rol = 'TRABAJADOR' THEN
      UPDATE f01.usuario_farmacia SET estado = 'ACTIVA', changed_by_usuario_id = v_inv.invitado_por_usuario_id, updated_at = now()
       WHERE id = v_membership.id;
      v_id := v_membership.id;
    ELSE
      RAISE EXCEPTION 'Conflicto' USING ERRCODE = 'F0409';
    END IF;
  ELSE
    INSERT INTO f01.usuario_farmacia(usuario_id, farmacia_id, rol, estado, changed_by_usuario_id)
      VALUES (v_actor, v_inv.farmacia_id, 'TRABAJADOR', 'ACTIVA', v_inv.invitado_por_usuario_id) RETURNING id INTO v_id;
  END IF;
  UPDATE f01.invitacion_personal SET estado = 'ACEPTADA', resuelta_at = now() WHERE id = v_inv.id;
  INSERT INTO f01.auditoria_identidad(actor_usuario_id, objetivo_usuario_id, farmacia_id, accion, resultado, correlation_id)
    VALUES (v_actor, v_actor, v_inv.farmacia_id, 'INVITE_ACCEPT', 'PERMITIDO', gen_random_uuid());
  RETURN v_id;
END;
$fn$;

CREATE OR REPLACE FUNCTION f01.decline_staff_invitation(p_invitation uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
DECLARE
  v_actor uuid;
  v_pharmacy uuid;
BEGIN
  SELECT u.id INTO v_actor
    FROM f01.sesion s JOIN f01.usuario u ON u.id = s.usuario_id
   WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
     AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
     AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
     AND s.restringida_motivo IS NULL AND u.estado = 'ACTIVO'
   LIMIT 1;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501'; END IF;
  UPDATE f01.invitacion_personal SET estado = 'RECHAZADA', resuelta_at = now()
   WHERE id = p_invitation AND usuario_destino_id = v_actor AND estado = 'PENDIENTE' AND expira_at > now()
   RETURNING farmacia_id INTO v_pharmacy;
  IF v_pharmacy IS NULL THEN RAISE EXCEPTION 'No visible' USING ERRCODE = 'F0404'; END IF;
  INSERT INTO f01.auditoria_identidad(actor_usuario_id, objetivo_usuario_id, farmacia_id, accion, resultado, correlation_id)
    VALUES (v_actor, v_actor, v_pharmacy, 'INVITE_DECLINE', 'PERMITIDO', gen_random_uuid());
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 4) Transferencia de propiedad de las 31 funciones SECURITY DEFINER de f01.
-- ---------------------------------------------------------------------------
ALTER FUNCTION f01.can_manage_local_worker(uuid, uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.has_platform_permission(text) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.list_platform_role_assignments() OWNER TO f01_policy_owner;
ALTER FUNCTION f01.grant_platform_role(uuid, text, uuid, uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.revoke_platform_role(uuid, uuid, uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.create_staff_account(uuid, text, text, text, text, text[]) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.list_staff(uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.complete_password_change(text) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.invite_staff(uuid, text) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.list_invitations(uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.revoke_staff_invitation(uuid, uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.list_my_invitations() OWNER TO f01_policy_owner;
ALTER FUNCTION f01.accept_staff_invitation(uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.decline_staff_invitation(uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.set_staff_capabilities(uuid, uuid, text[]) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.revoke_staff_membership(uuid, uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.complete_password_reset(bytea, text) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.verify_email(bytea) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.issue_temporary_key(uuid, uuid, text) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.mfa_requirement() OWNER TO f01_policy_owner;
ALTER FUNCTION f01.begin_mfa_enrollment(bytea, bytea) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.complete_mfa(text, bigint) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.own_session_user() OWNER TO f01_policy_owner;
ALTER FUNCTION f01.get_own_profile() OWNER TO f01_policy_owner;
ALTER FUNCTION f01.update_own_profile(jsonb) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.list_own_sessions() OWNER TO f01_policy_owner;
ALTER FUNCTION f01.revoke_own_session(uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f01.revoke_other_sessions() OWNER TO f01_policy_owner;
ALTER FUNCTION f01.change_own_password(text) OWNER TO f01_policy_owner;

ALTER FUNCTION f01.record_privileged_approval(uuid, text, uuid, uuid, text, text, timestamptz, text)
  OWNER TO f01_bootstrap_owner;
ALTER FUNCTION f01.execute_initial_bootstrap(uuid, text, uuid)
  OWNER TO f01_bootstrap_owner;

REVOKE CREATE ON SCHEMA f01 FROM f01_policy_owner, f01_bootstrap_owner;

-- 5) Comprobación automática Gate 6 sobre f01.
DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_roles r ON r.oid = p.proowner
    WHERE n.nspname = 'f01' AND p.prosecdef
      AND (r.rolsuper OR r.rolbypassrls OR r.rolcanlogin
           OR has_function_privilege('public', p.oid, 'EXECUTE')
           OR p.proconfig IS NULL)
  ) THEN
    RAISE EXCEPTION 'F01 Gate 6: persiste una función SECURITY DEFINER fuera de norma';
  END IF;
END;
$verify$;
