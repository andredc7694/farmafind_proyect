-- Spec 036 (Etapa 036b · Suspensión de farmacias compatible con stock en unidades base) · PROPUESTA SQL (NO aplicada).
-- Destino tras aprobación: backend/migrations/f025/020_fractional_suspension.sql (copia literal, SHA-256 sobre LF).
-- Orden del migrador: f025 se aplica DESPUÉS de f04 (f01 -> f02 -> f03 -> f04 -> f05 -> f07 -> f025).
-- Propósito:
--   1) Otorga SELECT (unidades_base) sobre f04.reserva a f025_suspension_executor (f025/019 concedió SELECT por columna).
--   2) Reemplaza f025.suspend_pharmacy para liberar cantidad_comprometida restando v_res.unidades_base (en lugar de
--      v_res.cantidad), evitando dejar stock comprometido residual al suspender farmacias con reservas en unidades base.
--   3) Reafirma f04.guard_reservation_update() con los 6 campos inmutables nuevos de f04/012 + permiso de
--      f025_suspension_executor (porque en bases vacías f025/019 se ejecuta después de f04/012 y sobreescribe el trigger).
-- Migración de producción (NO excluida en F025_PRODUCTION_EXCLUDED).
-- Sin DROP ... CASCADE, sin BYPASSRLS, sin editar migraciones aprobadas, Gate 6 = 0 violaciones.

-- ---------------------------------------------------------------------------
-- 1) Permiso mínimo adicional sobre f04.reserva para leer unidades_base.
-- ---------------------------------------------------------------------------
GRANT SELECT (unidades_base) ON f04.reserva TO f025_suspension_executor;

-- ---------------------------------------------------------------------------
-- 2) Reafirmar trigger f04.guard_reservation_update() (inmutabilidad 036 + suspensión F025).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION f04.guard_reservation_update() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, f04
AS $body$
BEGIN
  IF NEW.usuario_id <> OLD.usuario_id OR NEW.farmacia_id <> OLD.farmacia_id OR
     NEW.inventario_id <> OLD.inventario_id OR NEW.medicamento_id <> OLD.medicamento_id OR
     NEW.cantidad <> OLD.cantidad OR NEW.nivel_venta <> OLD.nivel_venta OR
     NEW.etiqueta_nivel <> OLD.etiqueta_nivel OR NEW.factor_unidades_base <> OLD.factor_unidades_base OR
     NEW.unidades_base <> OLD.unidades_base OR
     NEW.precio_nivel_centavos IS DISTINCT FROM OLD.precio_nivel_centavos OR
     NEW.precio_total_centavos IS DISTINCT FROM OLD.precio_total_centavos OR
     NEW.respuesta_expira_en <> OLD.respuesta_expira_en OR NEW.creado_en <> OLD.creado_en THEN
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

-- ---------------------------------------------------------------------------
-- 3) Suspensión atómica de una farmacia (F025-RF23) liberando unidades_base.
-- ---------------------------------------------------------------------------
GRANT USAGE, CREATE ON SCHEMA f025 TO f025_suspension_executor;

CREATE OR REPLACE FUNCTION f025.suspend_pharmacy(p_farmacia_id uuid, p_motivo text, p_correlation uuid)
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
    SELECT r.id, r.inventario_id, r.unidades_base, r.estado
    FROM f04.reserva r
    WHERE r.farmacia_id = p_farmacia_id AND r.estado IN ('PENDIENTE', 'CONFIRMADA')
    ORDER BY r.id
    FOR UPDATE
  LOOP
    UPDATE f02.inventario i
      SET cantidad_comprometida = i.cantidad_comprometida - v_res.unidades_base,
          version = i.version + 1
      WHERE i.id = v_res.inventario_id AND i.farmacia_id = p_farmacia_id
        AND i.cantidad_comprometida >= v_res.unidades_base;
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
        jsonb_build_object(
          'reservationId', v_res.id,
          'state', 'CANCELADA',
          'reason', 'FARMACIA_SUSPENDIDA',
          'baseUnits', v_res.unidades_base
        ),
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
REVOKE CREATE ON SCHEMA f025 FROM f025_suspension_executor;
