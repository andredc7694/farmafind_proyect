-- Spec 029 (paso 3 — Base de datos para uso real) · PROPUESTA SQL (NO aplicada en backend/migrations).
-- Destino tras aprobación: backend/migrations/f025/019_pharmacy_suspension.sql
-- F025-RF23 (opción recomendada): suspensión y reactivación de farmacias por administrador de plataforma
-- con segundo factor verificado (mfa_verificada_at IS NOT NULL), capacidad explícita (F025_PHARMACY_SUSPEND /
-- F025_PHARMACY_REACTIVATE) y separación de conflictos (nunca miembro en ningún estado de esa farmacia).
-- Efectos atómicos al suspender:
--   1) f01.farmacia_referencia.estado = 'INACTIVA' (retira la farmacia de búsquedas F03, mapa/horarios F07,
--      impide nuevas reservas F04 y bloquea la operación de sus miembros bajo las políticas f.estado='ACTIVA'),
--   2) cancela atómicamente reservas abiertas (PENDIENTE y CONFIRMADA), libera cantidad_comprometida una vez
--      sin alterar cantidad_fisica, registra transición (origen='PLATAFORMA') y encola RESERVA_CANCELADA en F04,
--   3) registra auditoría inmutable en f025.farmacia_estado_auditoria y encola aviso mínimo (sin motivo libre)
--      en f025.farmacia_outbox_evento para el servicio independiente F05.
-- Aditiva; sin DROP ... CASCADE; rol ejecutor dedicado NOLOGIN NOSUPERUSER NOBYPASSRLS.

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'f025_suspension_executor') THEN
    CREATE ROLE f025_suspension_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'f025_suspension_executor'
      AND (rolsuper OR rolbypassrls OR rolcanlogin OR rolcreatedb OR rolcreaterole OR rolreplication)
  ) THEN
    RAISE EXCEPTION 'F025-RF23: rol interno con privilegios indebidos';
  END IF;
END;
$roles$;

-- 1) Ampliar catálogo de capacidades de plataforma F02.5 (sin tocar GLO-01 ni concederlas a nadie).
ALTER TABLE f025.platform_capability_grant DROP CONSTRAINT platform_capability_grant_capability_code_check;
ALTER TABLE f025.platform_capability_grant ADD CONSTRAINT platform_capability_grant_capability_code_check
  CHECK (capability_code IN (
    'F025_APPLICATION_READ', 'F025_APPLICATION_REVIEW', 'F025_DOCUMENT_READ',
    'F025_APPLICATION_DECIDE', 'F025_PHARMACY_ACTIVATE',
    'F025_PHARMACY_SUSPEND', 'F025_PHARMACY_REACTIVATE'
  ));

-- 2) Permitir origen='PLATAFORMA' en transiciones de reserva y cancelación controlada por f025_suspension_executor.
ALTER TABLE f04.transicion_reserva DROP CONSTRAINT transicion_reserva_origen_check;
ALTER TABLE f04.transicion_reserva ADD CONSTRAINT transicion_reserva_origen_check
  CHECK (origen IN ('USUARIO', 'FARMACIA', 'WORKER', 'PLATAFORMA'));

CREATE OR REPLACE FUNCTION f04.guard_reservation_update() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, f04
AS $body$
BEGIN
  IF NEW.usuario_id <> OLD.usuario_id OR NEW.farmacia_id <> OLD.farmacia_id OR
     NEW.inventario_id <> OLD.inventario_id OR NEW.medicamento_id <> OLD.medicamento_id OR
     NEW.cantidad <> OLD.cantidad OR NEW.respuesta_expira_en <> OLD.respuesta_expira_en OR NEW.creado_en <> OLD.creado_en THEN
    RAISE EXCEPTION 'campos inmutables de reserva';
  END IF;
  IF OLD.estado IN ('ENTREGADA', 'CANCELADA', 'EXPIRADA') THEN RAISE EXCEPTION 'estado terminal'; END IF;
  IF NEW.estado = OLD.estado THEN RETURN NEW; END IF;
  IF NOT ((OLD.estado = 'PENDIENTE' AND NEW.estado IN ('CONFIRMADA', 'CANCELADA', 'EXPIRADA')) OR
          (OLD.estado = 'CONFIRMADA' AND NEW.estado IN ('ENTREGADA', 'CANCELADA', 'EXPIRADA'))) THEN
    RAISE EXCEPTION 'transicion no permitida';
  END IF;
  IF NEW.estado = 'CONFIRMADA' AND NOT f04.can_reservation_action(OLD.farmacia_id, 'reservation.accept') THEN RAISE EXCEPTION 'sin permiso accept'; END IF;
  IF NEW.estado = 'ENTREGADA' AND NOT f04.can_reservation_action(OLD.farmacia_id, 'reservation.deliver') THEN RAISE EXCEPTION 'sin permiso deliver'; END IF;
  IF NEW.estado = 'CANCELADA' AND NOT (
    OLD.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    OR f04.can_reservation_action(OLD.farmacia_id, 'reservation.accept')
    OR current_user = 'f025_suspension_executor'
  ) THEN RAISE EXCEPTION 'sin permiso cancel'; END IF;
  IF NEW.estado = 'EXPIRADA' AND current_user <> 'f04_expiration_worker' THEN RAISE EXCEPTION 'sin permiso worker'; END IF;
  IF OLD.recogida_expira_en IS NOT NULL AND NEW.recogida_expira_en IS DISTINCT FROM OLD.recogida_expira_en THEN
    RAISE EXCEPTION 'vencimiento inmutable';
  END IF;
  NEW.version = OLD.version + 1; NEW.actualizado_en = now(); RETURN NEW;
END;
$body$;

-- 3) Auditoría inmutable de suspensión/reactivación y Outbox independiente de estado de farmacia.
CREATE TABLE f025.farmacia_estado_auditoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farmacia_id uuid NOT NULL REFERENCES f01.farmacia_referencia(id) ON DELETE RESTRICT,
  actor_usuario_id uuid NOT NULL REFERENCES f01.usuario(id) ON DELETE RESTRICT,
  accion text NOT NULL CHECK (accion IN ('SUSPENDER', 'REACTIVAR')),
  estado_anterior text NOT NULL CHECK (estado_anterior IN ('ACTIVA', 'INACTIVA')),
  estado_nuevo text NOT NULL CHECK (estado_nuevo IN ('ACTIVA', 'INACTIVA')),
  motivo text NOT NULL CHECK (char_length(btrim(motivo)) BETWEEN 8 AND 500),
  reservas_canceladas integer NOT NULL DEFAULT 0 CHECK (reservas_canceladas >= 0),
  correlation_id uuid NOT NULL,
  ocurrido_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT farmacia_estado_transicion_valida CHECK (
    (accion = 'SUSPENDER' AND estado_anterior = 'ACTIVA' AND estado_nuevo = 'INACTIVA') OR
    (accion = 'REACTIVAR' AND estado_anterior = 'INACTIVA' AND estado_nuevo = 'ACTIVA' AND reservas_canceladas = 0)
  )
);
CREATE INDEX farmacia_estado_auditoria_farmacia_idx
  ON f025.farmacia_estado_auditoria(farmacia_id, ocurrido_en DESC, id);

CREATE TABLE f025.farmacia_outbox_evento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auditoria_id uuid NOT NULL REFERENCES f025.farmacia_estado_auditoria(id) ON DELETE RESTRICT,
  farmacia_id uuid NOT NULL REFERENCES f01.farmacia_referencia(id) ON DELETE RESTRICT,
  destinatario_usuario_id uuid NOT NULL REFERENCES f01.usuario(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('FARMACIA_SUSPENDIDA', 'FARMACIA_REACTIVADA')),
  correlation_id uuid NOT NULL,
  estado text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'RECLAMADO', 'PUBLICADO', 'FALLIDO', 'BLOQUEADO')),
  intentos integer NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  creado_en timestamptz NOT NULL DEFAULT now(),
  proximo_intento_en timestamptz DEFAULT now(),
  reclamo_id uuid,
  reclamado_hasta timestamptz,
  ultimo_error_codigo text,
  publicado_en timestamptz,
  CONSTRAINT f025_farmacia_outbox_unico UNIQUE (auditoria_id, destinatario_usuario_id, tipo),
  CONSTRAINT f025_farmacia_outbox_reclamo CHECK ((reclamo_id IS NULL) = (reclamado_hasta IS NULL)),
  CONSTRAINT f025_farmacia_outbox_terminal CHECK (
    (estado IN ('PUBLICADO', 'BLOQUEADO')) = (proximo_intento_en IS NULL)
  ),
  CONSTRAINT f025_farmacia_outbox_publicado CHECK (
    (estado = 'PUBLICADO' AND publicado_en IS NOT NULL) OR
    (estado <> 'PUBLICADO' AND publicado_en IS NULL)
  )
);
CREATE INDEX f025_farmacia_outbox_pendiente_idx
  ON f025.farmacia_outbox_evento(proximo_intento_en, creado_en, id)
  WHERE estado IN ('PENDIENTE', 'RECLAMADO', 'FALLIDO');

REVOKE ALL ON f025.farmacia_estado_auditoria, f025.farmacia_outbox_evento FROM PUBLIC;
ALTER TABLE f025.farmacia_estado_auditoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE f025.farmacia_estado_auditoria FORCE ROW LEVEL SECURITY;
ALTER TABLE f025.farmacia_outbox_evento ENABLE ROW LEVEL SECURITY;
ALTER TABLE f025.farmacia_outbox_evento FORCE ROW LEVEL SECURITY;

-- 4) Permisos mínimos y políticas RLS estrictamente acotadas para f025_suspension_executor.
GRANT USAGE ON SCHEMA f01, f02, f04, f025 TO f025_suspension_executor;
GRANT CREATE ON SCHEMA f025 TO f025_suspension_executor;
GRANT EXECUTE ON FUNCTION f025.is_environment_authorized() TO f025_suspension_executor;
GRANT EXECUTE ON FUNCTION f04.can_reservation_action(uuid, text) TO f025_suspension_executor;

GRANT SELECT (usuario_id, token_fingerprint, estado, idle_expires_at, absolute_expires_at,
  mfa_verificada_at, restringida_motivo) ON f01.sesion TO f025_suspension_executor;
CREATE POLICY f025_suspension_sesion ON f01.sesion
  FOR SELECT TO f025_suspension_executor
  USING (token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex'));

GRANT SELECT (id, estado) ON f01.usuario TO f025_suspension_executor;
GRANT SELECT (usuario_id, role_code, estado) ON f01.platform_role_assignment TO f025_suspension_executor;
GRANT SELECT (actor_id, capability_code, estado) ON f025.platform_capability_grant TO f025_suspension_executor;
CREATE POLICY f025_suspension_capability ON f025.platform_capability_grant
  FOR SELECT TO f025_suspension_executor
  USING (actor_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid);

GRANT SELECT (id, estado, nombre_publico), UPDATE (estado) ON f01.farmacia_referencia TO f025_suspension_executor;
GRANT SELECT (usuario_id, farmacia_id, rol, estado) ON f01.usuario_farmacia TO f025_suspension_executor;
CREATE POLICY f025_suspension_membresias ON f01.usuario_farmacia
  FOR SELECT TO f025_suspension_executor
  USING (
    usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    OR farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid
  );

GRANT SELECT (id, farmacia_id, cantidad_comprometida, version),
      UPDATE (cantidad_comprometida, version)
  ON f02.inventario TO f025_suspension_executor;
CREATE POLICY f025_suspension_inventario_select ON f02.inventario
  FOR SELECT TO f025_suspension_executor
  USING (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid);
CREATE POLICY f025_suspension_inventario_update ON f02.inventario
  FOR UPDATE TO f025_suspension_executor
  USING (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid)
  WITH CHECK (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid);

GRANT SELECT (id, farmacia_id, inventario_id, cantidad, estado, usuario_id, medicamento_id,
  respuesta_expira_en, recogida_expira_en, creado_en, version),
      UPDATE (estado, motivo_cierre, version, actualizado_en)
  ON f04.reserva TO f025_suspension_executor;
CREATE POLICY f025_suspension_reserva_select ON f04.reserva
  FOR SELECT TO f025_suspension_executor
  USING (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid);
CREATE POLICY f025_suspension_reserva_update ON f04.reserva
  FOR UPDATE TO f025_suspension_executor
  USING (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid
    AND estado IN ('PENDIENTE', 'CONFIRMADA'))
  WITH CHECK (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid
    AND estado = 'CANCELADA' AND motivo_cierre = 'FARMACIA_SUSPENDIDA');

GRANT INSERT (reserva_id, farmacia_id, estado_origen, estado_destino, actor_usuario_id, origen, motivo, correlacion_id)
  ON f04.transicion_reserva TO f025_suspension_executor;
CREATE POLICY f025_suspension_transicion_insert ON f04.transicion_reserva
  FOR INSERT TO f025_suspension_executor
  WITH CHECK (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid
    AND origen = 'PLATAFORMA' AND estado_destino = 'CANCELADA' AND motivo = 'FARMACIA_SUSPENDIDA');

GRANT SELECT (id, reserva_id, tipo), INSERT (farmacia_id, reserva_id, tipo, payload, correlacion_id)
  ON f04.outbox_evento TO f025_suspension_executor;
CREATE POLICY f025_suspension_f04_outbox_select ON f04.outbox_evento
  FOR SELECT TO f025_suspension_executor
  USING (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid);
CREATE POLICY f025_suspension_f04_outbox_insert ON f04.outbox_evento
  FOR INSERT TO f025_suspension_executor
  WITH CHECK (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid
    AND tipo = 'RESERVA_CANCELADA');

GRANT SELECT, INSERT ON f025.farmacia_estado_auditoria TO f025_suspension_executor;
CREATE POLICY f025_suspension_auditoria_read ON f025.farmacia_estado_auditoria
  FOR SELECT TO f025_suspension_executor
  USING (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid);
CREATE POLICY f025_suspension_auditoria_write ON f025.farmacia_estado_auditoria
  FOR INSERT TO f025_suspension_executor
  WITH CHECK (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid
    AND actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid);

GRANT SELECT (id, auditoria_id, destinatario_usuario_id, tipo),
      INSERT (auditoria_id, farmacia_id, destinatario_usuario_id, tipo, correlation_id)
  ON f025.farmacia_outbox_evento TO f025_suspension_executor;
CREATE POLICY f025_suspension_outbox_read ON f025.farmacia_outbox_evento
  FOR SELECT TO f025_suspension_executor
  USING (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid);
CREATE POLICY f025_suspension_outbox_write ON f025.farmacia_outbox_evento
  FOR INSERT TO f025_suspension_executor
  WITH CHECK (farmacia_id = NULLIF(current_setting('app.f025_suspend_pharmacy_id', true), '')::uuid
    AND estado = 'PENDIENTE' AND intentos = 0);

-- Publicador F05 (consume eventos mínimos de suspensión/reactivación sin acceso a motivo libre ni tablas privadas).
GRANT SELECT ON f025.farmacia_outbox_evento TO f05_outbox_publisher;
GRANT UPDATE (estado, intentos, proximo_intento_en, reclamo_id, reclamado_hasta, ultimo_error_codigo, publicado_en)
  ON f025.farmacia_outbox_evento TO f05_outbox_publisher;
CREATE POLICY f025_farmacia_outbox_publisher_read ON f025.farmacia_outbox_evento
  FOR SELECT TO f05_outbox_publisher USING (true);
CREATE POLICY f025_farmacia_outbox_publisher_update ON f025.farmacia_outbox_evento
  FOR UPDATE TO f05_outbox_publisher USING (true) WITH CHECK (true);

-- 5) Autorización estricta (2FA obligatorio + capacidad + nunca miembro de la farmacia).
CREATE FUNCTION f025.can_manage_pharmacy_status(p_farmacia_id uuid, p_capability text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, f01, f025
AS $function$
  SELECT p_farmacia_id IS NOT NULL
    AND p_capability IN ('F025_PHARMACY_SUSPEND', 'F025_PHARMACY_REACTIVATE')
    AND EXISTS (
      SELECT 1
      FROM f01.sesion s
      JOIN f01.usuario u ON u.id = s.usuario_id AND u.estado = 'ACTIVO'
      JOIN f01.platform_role_assignment r ON r.usuario_id = u.id
        AND r.role_code = 'ADMINISTRADOR_PLATAFORMA' AND r.estado = 'ACTIVA'
      JOIN f025.platform_capability_grant g ON g.actor_id = u.id
        AND g.capability_code = p_capability AND g.estado = 'ACTIVA'
      WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
        AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
        AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
        AND s.mfa_verificada_at IS NOT NULL AND s.restringida_motivo IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM f01.usuario_farmacia m
          WHERE m.usuario_id = u.id AND m.farmacia_id = p_farmacia_id
        )
    );
$function$;
REVOKE ALL ON FUNCTION f025.can_manage_pharmacy_status(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f025.can_manage_pharmacy_status(uuid, text) TO f01_runtime;
ALTER FUNCTION f025.can_manage_pharmacy_status(uuid, text) OWNER TO f025_suspension_executor;

-- Lectura acotada del historial para el revisor autorizado (nunca de su farmacia) y para el DUENO (sin actor_usuario_id).
GRANT SELECT (id, farmacia_id, accion, estado_anterior, estado_nuevo, motivo, reservas_canceladas, ocurrido_en)
  ON f025.farmacia_estado_auditoria TO f01_runtime;
CREATE POLICY f025_estado_auditoria_plataforma ON f025.farmacia_estado_auditoria
  FOR SELECT TO f01_runtime
  USING (
    f025.can_manage_pharmacy_status(farmacia_id, 'F025_PHARMACY_SUSPEND')
    OR f025.can_manage_pharmacy_status(farmacia_id, 'F025_PHARMACY_REACTIVATE')
  );
CREATE POLICY f025_estado_auditoria_dueno ON f025.farmacia_estado_auditoria
  FOR SELECT TO f01_runtime
  USING (EXISTS (
    SELECT 1 FROM f01.usuario_farmacia m
    WHERE m.farmacia_id = farmacia_estado_auditoria.farmacia_id
      AND m.usuario_id = f025.authenticated_actor()
      AND m.rol = 'DUENO' AND m.estado = 'ACTIVA'
  ));

-- 6) Suspensión atómica de una farmacia (F025-RF23).
CREATE FUNCTION f025.suspend_pharmacy(p_farmacia_id uuid, p_motivo text, p_correlation uuid)
RETURNS TABLE(auditoria_id uuid, estado_nuevo text, reservas_canceladas integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, f01, f02, f04, f025
AS $function$
DECLARE
  v_actor uuid := NULLIF(current_setting('app.actor_user_id', true), '')::uuid;
  v_estado text;
  v_res record;
  v_cancelled integer := 0;
  v_audit uuid;
BEGIN
  IF NOT f025.is_environment_authorized() THEN
    RAISE EXCEPTION 'F025-RF23: entorno no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_farmacia_id IS NULL OR p_correlation IS NULL OR
     NOT f025.can_manage_pharmacy_status(p_farmacia_id, 'F025_PHARMACY_SUSPEND') THEN
    RAISE EXCEPTION 'F025-RF23: suspensión no autorizada' USING ERRCODE = '42501';
  END IF;
  IF p_motivo IS NULL OR char_length(btrim(p_motivo)) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION 'F025-RF23: motivo obligatorio (8 a 500 caracteres)' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.f025_suspend_pharmacy_id', p_farmacia_id::text, true);

  SELECT f.estado INTO v_estado FROM f01.farmacia_referencia f
    WHERE f.id = p_farmacia_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'F025-RF23: farmacia no visible' USING ERRCODE = '42501';
  END IF;
  IF v_estado <> 'ACTIVA' THEN
    RAISE EXCEPTION 'F025-RF23: la farmacia ya no está activa' USING ERRCODE = '40001';
  END IF;

  UPDATE f01.farmacia_referencia SET estado = 'INACTIVA' WHERE id = p_farmacia_id;

  FOR v_res IN
    SELECT r.id, r.inventario_id, r.cantidad, r.estado
    FROM f04.reserva r
    WHERE r.farmacia_id = p_farmacia_id AND r.estado IN ('PENDIENTE', 'CONFIRMADA')
    ORDER BY r.id
    FOR UPDATE
  LOOP
    UPDATE f02.inventario i
      SET cantidad_comprometida = i.cantidad_comprometida - v_res.cantidad,
          version = i.version + 1
      WHERE i.id = v_res.inventario_id AND i.farmacia_id = p_farmacia_id
        AND i.cantidad_comprometida >= v_res.cantidad;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'F025-RF23: stock comprometido inconsistente' USING ERRCODE = '23514';
    END IF;
    UPDATE f04.reserva r
      SET estado = 'CANCELADA', motivo_cierre = 'FARMACIA_SUSPENDIDA'
      WHERE r.id = v_res.id AND r.farmacia_id = p_farmacia_id;
    INSERT INTO f04.transicion_reserva(reserva_id, farmacia_id, estado_origen, estado_destino,
      actor_usuario_id, origen, motivo, correlacion_id)
      VALUES (v_res.id, p_farmacia_id, v_res.estado, 'CANCELADA', v_actor,
        'PLATAFORMA', 'FARMACIA_SUSPENDIDA', p_correlation);
    INSERT INTO f04.outbox_evento(farmacia_id, reserva_id, tipo, payload, correlacion_id)
      VALUES (p_farmacia_id, v_res.id, 'RESERVA_CANCELADA',
        jsonb_build_object('reservationId', v_res.id, 'state', 'CANCELADA', 'reason', 'FARMACIA_SUSPENDIDA'),
        p_correlation)
      ON CONFLICT (reserva_id, tipo) DO NOTHING;
    v_cancelled := v_cancelled + 1;
  END LOOP;

  INSERT INTO f025.farmacia_estado_auditoria(farmacia_id, actor_usuario_id, accion,
    estado_anterior, estado_nuevo, motivo, reservas_canceladas, correlation_id)
    VALUES (p_farmacia_id, v_actor, 'SUSPENDER', 'ACTIVA', 'INACTIVA', btrim(p_motivo), v_cancelled, p_correlation)
    RETURNING id INTO v_audit;

  INSERT INTO f025.farmacia_outbox_evento(auditoria_id, farmacia_id, destinatario_usuario_id, tipo, correlation_id)
    SELECT v_audit, p_farmacia_id, m.usuario_id, 'FARMACIA_SUSPENDIDA', p_correlation
    FROM f01.usuario_farmacia m
    WHERE m.farmacia_id = p_farmacia_id AND m.rol = 'DUENO' AND m.estado = 'ACTIVA'
    ON CONFLICT ON CONSTRAINT f025_farmacia_outbox_unico DO NOTHING;

  auditoria_id := v_audit;
  estado_nuevo := 'INACTIVA';
  reservas_canceladas := v_cancelled;
  RETURN NEXT;
END;
$function$;
REVOKE ALL ON FUNCTION f025.suspend_pharmacy(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f025.suspend_pharmacy(uuid, text, uuid) TO f01_runtime;
ALTER FUNCTION f025.suspend_pharmacy(uuid, text, uuid) OWNER TO f025_suspension_executor;

-- 7) Reactivación atómica de una farmacia (F025-RF23).
CREATE FUNCTION f025.reactivate_pharmacy(p_farmacia_id uuid, p_motivo text, p_correlation uuid)
RETURNS TABLE(auditoria_id uuid, estado_nuevo text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, f01, f025
AS $function$
DECLARE
  v_actor uuid := NULLIF(current_setting('app.actor_user_id', true), '')::uuid;
  v_estado text;
  v_audit uuid;
BEGIN
  IF NOT f025.is_environment_authorized() THEN
    RAISE EXCEPTION 'F025-RF23: entorno no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_farmacia_id IS NULL OR p_correlation IS NULL OR
     NOT f025.can_manage_pharmacy_status(p_farmacia_id, 'F025_PHARMACY_REACTIVATE') THEN
    RAISE EXCEPTION 'F025-RF23: reactivación no autorizada' USING ERRCODE = '42501';
  END IF;
  IF p_motivo IS NULL OR char_length(btrim(p_motivo)) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION 'F025-RF23: motivo obligatorio (8 a 500 caracteres)' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.f025_suspend_pharmacy_id', p_farmacia_id::text, true);

  SELECT f.estado INTO v_estado FROM f01.farmacia_referencia f
    WHERE f.id = p_farmacia_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'F025-RF23: farmacia no visible' USING ERRCODE = '42501';
  END IF;
  IF v_estado <> 'INACTIVA' THEN
    RAISE EXCEPTION 'F025-RF23: la farmacia ya está activa' USING ERRCODE = '40001';
  END IF;

  UPDATE f01.farmacia_referencia SET estado = 'ACTIVA' WHERE id = p_farmacia_id;

  INSERT INTO f025.farmacia_estado_auditoria(farmacia_id, actor_usuario_id, accion,
    estado_anterior, estado_nuevo, motivo, reservas_canceladas, correlation_id)
    VALUES (p_farmacia_id, v_actor, 'REACTIVAR', 'INACTIVA', 'ACTIVA', btrim(p_motivo), 0, p_correlation)
    RETURNING id INTO v_audit;

  INSERT INTO f025.farmacia_outbox_evento(auditoria_id, farmacia_id, destinatario_usuario_id, tipo, correlation_id)
    SELECT v_audit, p_farmacia_id, m.usuario_id, 'FARMACIA_REACTIVADA', p_correlation
    FROM f01.usuario_farmacia m
    WHERE m.farmacia_id = p_farmacia_id AND m.rol = 'DUENO' AND m.estado = 'ACTIVA'
    ON CONFLICT ON CONSTRAINT f025_farmacia_outbox_unico DO NOTHING;

  auditoria_id := v_audit;
  estado_nuevo := 'ACTIVA';
  RETURN NEXT;
END;
$function$;
REVOKE ALL ON FUNCTION f025.reactivate_pharmacy(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f025.reactivate_pharmacy(uuid, text, uuid) TO f01_runtime;
ALTER FUNCTION f025.reactivate_pharmacy(uuid, text, uuid) OWNER TO f025_suspension_executor;

REVOKE CREATE ON SCHEMA f025 FROM f025_suspension_executor;
