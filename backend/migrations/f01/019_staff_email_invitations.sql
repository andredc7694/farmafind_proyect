-- F01 019 · Invitación de personal a un correo que todavía no tiene cuenta.
-- Aditiva: no borra datos ni la función f01.invite_staff (la versión anterior de la API la sigue usando).
-- Una invitación sin cuenta solo la ve y responde quien tenga ese correo VERIFICADO.
-- RLS sin cambios (FORCE); funciones SECURITY DEFINER propiedad de f01_policy_owner, sin BYPASSRLS.

ALTER TABLE f01.invitacion_personal ALTER COLUMN usuario_destino_id DROP NOT NULL;
ALTER TABLE f01.invitacion_personal ADD COLUMN correo_destino text
  CHECK (correo_destino IS NULL OR correo_destino = lower(btrim(correo_destino)));
ALTER TABLE f01.invitacion_personal ADD CONSTRAINT invitacion_con_destino
  CHECK (usuario_destino_id IS NOT NULL OR correo_destino IS NOT NULL);
CREATE UNIQUE INDEX invitacion_pendiente_correo_unica
  ON f01.invitacion_personal(farmacia_id, correo_destino) WHERE estado = 'PENDIENTE' AND usuario_destino_id IS NULL;
CREATE INDEX invitacion_correo_estado_idx
  ON f01.invitacion_personal(correo_destino, estado) WHERE usuario_destino_id IS NULL;

GRANT INSERT (correo_destino), UPDATE (usuario_destino_id) ON f01.invitacion_personal TO f01_policy_owner;

-- Resultado explícito para la pantalla. CREADA es igual exista o no la cuenta.
CREATE FUNCTION f01.invite_staff_by_email(p_pharmacy uuid, p_email text)
RETURNS TABLE (outcome text, pharmacy_name text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
DECLARE
  v_actor uuid := NULLIF(current_setting('app.actor_user_id', true), '')::uuid;
  v_email text := lower(btrim(p_email));
  v_target uuid;
  v_name text;
BEGIN
  IF NOT f01.can_manage_local_worker(p_pharmacy, NULL) THEN
    RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501';
  END IF;
  SELECT f.nombre_publico INTO v_name FROM f01.farmacia_referencia f WHERE f.id = p_pharmacy;
  SELECT u.id INTO v_target FROM f01.usuario u WHERE u.email_canonico = v_email AND u.estado = 'ACTIVO';
  IF v_target = v_actor THEN RETURN QUERY SELECT 'CORREO_PROPIO'::text, v_name; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM f01.usuario_farmacia m
              WHERE m.usuario_id = v_target AND m.farmacia_id = p_pharmacy AND m.estado = 'ACTIVA') THEN
    RETURN QUERY SELECT 'YA_MIEMBRO'::text, v_name; RETURN;
  END IF;
  UPDATE f01.invitacion_personal i SET estado = 'VENCIDA', resuelta_at = now()
   WHERE i.farmacia_id = p_pharmacy AND i.estado = 'PENDIENTE' AND i.expira_at <= now()
     AND (i.usuario_destino_id = v_target OR (i.usuario_destino_id IS NULL AND i.correo_destino = v_email));
  IF EXISTS (SELECT 1 FROM f01.invitacion_personal i
              WHERE i.farmacia_id = p_pharmacy AND i.estado = 'PENDIENTE'
                AND (i.usuario_destino_id = v_target OR (i.usuario_destino_id IS NULL AND i.correo_destino = v_email))) THEN
    RETURN QUERY SELECT 'YA_PENDIENTE'::text, v_name; RETURN;
  END IF;
  BEGIN
    INSERT INTO f01.invitacion_personal(farmacia_id, usuario_destino_id, invitado_por_usuario_id, correo_destino, expira_at)
      VALUES (p_pharmacy, v_target, v_actor, CASE WHEN v_target IS NULL THEN v_email END, now() + interval '7 days');
  EXCEPTION WHEN unique_violation THEN
    RETURN QUERY SELECT 'YA_PENDIENTE'::text, v_name; RETURN;
  END;
  INSERT INTO f01.auditoria_identidad(actor_usuario_id, objetivo_usuario_id, farmacia_id, accion, resultado, correlation_id)
    VALUES (v_actor, v_target, p_pharmacy, 'INVITE_CREATE', 'PERMITIDO', gen_random_uuid());
  RETURN QUERY SELECT 'CREADA'::text, v_name;
END;
$fn$;
REVOKE ALL ON FUNCTION f01.invite_staff_by_email(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f01.invite_staff_by_email(uuid, text) TO f01_runtime;
ALTER FUNCTION f01.invite_staff_by_email(uuid, text) OWNER TO f01_policy_owner;

CREATE OR REPLACE FUNCTION f01.list_invitations(p_pharmacy uuid)
RETURNS TABLE (id uuid, destination text, state text, created_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
BEGIN
  IF NOT f01.can_manage_local_worker(p_pharmacy, NULL) THEN
    RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT i.id,
           COALESCE(u.alias_canonico, p.nombre,
                    left(COALESCE(u.email_canonico, i.correo_destino), 1) || '***'
                    || substring(COALESCE(u.email_canonico, i.correo_destino)
                                 from position('@' in COALESCE(u.email_canonico, i.correo_destino)))),
           CASE WHEN i.estado = 'PENDIENTE' AND i.expira_at <= now() THEN 'VENCIDA' ELSE i.estado END,
           i.creada_at, i.expira_at
      FROM f01.invitacion_personal i
      LEFT JOIN f01.usuario u ON u.id = i.usuario_destino_id
      LEFT JOIN f01.perfil_usuario p ON p.usuario_id = u.id
     WHERE i.farmacia_id = p_pharmacy
     ORDER BY i.creada_at DESC, i.id;
END;
$fn$;

CREATE OR REPLACE FUNCTION f01.revoke_staff_invitation(p_pharmacy uuid, p_invitation uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
DECLARE
  v_actor uuid := NULLIF(current_setting('app.actor_user_id', true), '')::uuid;
  v_target uuid;
BEGIN
  IF NOT f01.can_manage_local_worker(p_pharmacy, NULL) THEN
    RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501';
  END IF;
  UPDATE f01.invitacion_personal SET estado = 'REVOCADA', resuelta_at = now()
   WHERE id = p_invitation AND farmacia_id = p_pharmacy AND estado = 'PENDIENTE'
   RETURNING usuario_destino_id INTO v_target;
  IF NOT FOUND THEN RAISE EXCEPTION 'No visible' USING ERRCODE = 'F0404'; END IF;
  INSERT INTO f01.auditoria_identidad(actor_usuario_id, objetivo_usuario_id, farmacia_id, accion, resultado, correlation_id)
    VALUES (v_actor, v_target, p_pharmacy, 'INVITE_REVOKE', 'PERMITIDO', gen_random_uuid());
END;
$fn$;

-- Invitaciones propias: mismas comprobaciones de sesión de la 018, más el correo verificado.
CREATE OR REPLACE FUNCTION f01.list_my_invitations()
RETURNS TABLE (id uuid, pharmacy_name text, state text, expires_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
DECLARE
  v_actor uuid;
  v_email text;
BEGIN
  SELECT u.id INTO v_actor
    FROM f01.sesion s JOIN f01.usuario u ON u.id = s.usuario_id
   WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
     AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
     AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
     AND s.restringida_motivo IS NULL AND u.estado = 'ACTIVO'
   LIMIT 1;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501'; END IF;
  SELECT u.email_canonico INTO v_email FROM f01.usuario u WHERE u.id = v_actor AND u.email_verificado_at IS NOT NULL;
  RETURN QUERY
    SELECT i.id, f.nombre_publico, i.estado, i.expira_at
      FROM f01.invitacion_personal i JOIN f01.farmacia_referencia f ON f.id = i.farmacia_id
     WHERE (i.usuario_destino_id = v_actor OR (i.usuario_destino_id IS NULL AND i.correo_destino = v_email AND i.invitado_por_usuario_id <> v_actor)) AND i.estado = 'PENDIENTE' AND i.expira_at > now() AND f.estado = 'ACTIVA'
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
  v_email text;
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
  SELECT u.email_canonico INTO v_email FROM f01.usuario u WHERE u.id = v_actor AND u.email_verificado_at IS NOT NULL;
  SELECT * INTO v_inv FROM f01.invitacion_personal WHERE id = p_invitation AND (usuario_destino_id = v_actor OR (usuario_destino_id IS NULL AND correo_destino = v_email AND invitado_por_usuario_id <> v_actor)) FOR UPDATE;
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
  UPDATE f01.invitacion_personal SET estado = 'ACEPTADA', resuelta_at = now(), usuario_destino_id = v_actor WHERE id = v_inv.id;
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
  v_email text;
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
  SELECT u.email_canonico INTO v_email FROM f01.usuario u WHERE u.id = v_actor AND u.email_verificado_at IS NOT NULL;
  UPDATE f01.invitacion_personal SET estado = 'RECHAZADA', resuelta_at = now(), usuario_destino_id = v_actor
   WHERE id = p_invitation AND (usuario_destino_id = v_actor OR (usuario_destino_id IS NULL AND correo_destino = v_email AND invitado_por_usuario_id <> v_actor)) AND estado = 'PENDIENTE' AND expira_at > now()
   RETURNING farmacia_id INTO v_pharmacy;
  IF v_pharmacy IS NULL THEN RAISE EXCEPTION 'No visible' USING ERRCODE = 'F0404'; END IF;
  INSERT INTO f01.auditoria_identidad(actor_usuario_id, objetivo_usuario_id, farmacia_id, accion, resultado, correlation_id)
    VALUES (v_actor, v_actor, v_pharmacy, 'INVITE_DECLINE', 'PERMITIDO', gen_random_uuid());
END;
$fn$;
