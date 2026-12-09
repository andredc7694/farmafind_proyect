-- Spec 036 (Etapa 036b/036c · Reservas por nivel y conversión atómica a unidades base) · PROPUESTA SQL (NO aplicada).
-- Destino tras aprobación: backend/migrations/f04/012_fractional_reservations.sql (copia literal, SHA-256 sobre LF).
-- Orden del migrador: f04 se aplica DESPUÉS de f02 y f03, por lo que f02.medicamento, f02.inventario,
-- f02.configuracion_venta_farmacia y f04.reserva existen garantizadamente aquí.
-- Esta migración ejecuta:
--   1) Columnas aditivas en f04.reserva (nivel_venta, etiqueta_nivel, factor_unidades_base, unidades_base,
--      precio_nivel_centavos, precio_total_centavos) y permisos mínimos para f04_stock_executor.
--   2) Conversión ATÓMICA de datos existentes en f02.inventario + f04.reserva (todos quedan en solo envase,
--      convertidos a unidades base) con 5 ASERCIONES matemáticas obligatorias que revierten ante cualquier desvío.
--   3) Actualización de f04.guard_reservation_update, f04.reserve_stock_level (7 args), f04.reserve_stock (6 args
--      delegando a ENVASE) y f04.close_reservation_stock (descontando/liberando unidades_base).
-- Sin DROP ... CASCADE, sin BYPASSRLS, sin editar migraciones aprobadas, Gate 6 = 0 violaciones.

-- ---------------------------------------------------------------------------
-- 1) Permisos acotados de f04_stock_executor sobre las columnas nuevas de f02.
-- ---------------------------------------------------------------------------
GRANT SELECT (id, estado, forma_farmaceutica) ON f02.medicamento TO f04_stock_executor;
GRANT SELECT (farmacia_id, precio_minimo_unidad_centavos) ON f02.configuracion_venta_farmacia TO f04_stock_executor;
GRANT INSERT (escala_cantidad, unidades_por_envase) ON f02.movimiento TO f04_stock_executor;
GRANT EXECUTE ON FUNCTION f02.envase_label_for_form(text) TO f04_stock_executor;

DROP POLICY IF EXISTS f04_stock_config_venta_select ON f02.configuracion_venta_farmacia;
CREATE POLICY f04_stock_config_venta_select ON f02.configuracion_venta_farmacia
  FOR SELECT TO f04_stock_executor USING (true);

-- ---------------------------------------------------------------------------
-- 2) Columnas aditivas en f04.reserva (inmutables tras creación).
-- ---------------------------------------------------------------------------
ALTER TABLE f04.reserva
  ADD COLUMN IF NOT EXISTS nivel_venta text NOT NULL DEFAULT 'ENVASE'
    CHECK (nivel_venta IN ('ENVASE', 'FRACCION', 'UNIDAD')),
  ADD COLUMN IF NOT EXISTS etiqueta_nivel text NOT NULL DEFAULT 'envase'
    CHECK (char_length(btrim(etiqueta_nivel)) BETWEEN 1 AND 30),
  ADD COLUMN IF NOT EXISTS factor_unidades_base integer NOT NULL DEFAULT 1
    CHECK (factor_unidades_base BETWEEN 1 AND 100000),
  ADD COLUMN IF NOT EXISTS unidades_base integer NOT NULL DEFAULT 1
    CHECK (unidades_base >= 1),
  ADD COLUMN IF NOT EXISTS precio_nivel_centavos bigint
    CHECK (precio_nivel_centavos IS NULL OR precio_nivel_centavos >= 0),
  ADD COLUMN IF NOT EXISTS precio_total_centavos bigint
    CHECK (precio_total_centavos IS NULL OR precio_total_centavos >= 0);

-- ---------------------------------------------------------------------------
-- 3) Conversión ATÓMICA de datos existentes (solo envase -> unidades base)
--    + 5 aserciones de verificación (0 diferencias en físico, comprometido y disponible).
-- ---------------------------------------------------------------------------
DO $migrate$
DECLARE
  v_overflow integer;
  v_row_mismatch integer;
  v_pharmacy_mismatch integer;
  v_commit_mismatch integer;
  v_non_divisible_bad integer;
  v_non_envase_only integer;
BEGIN
  CREATE TEMP TABLE _ff036_inv_before ON COMMIT DROP AS
  SELECT
    i.id AS inventario_id,
    i.farmacia_id,
    i.medicamento_id,
    m.forma_farmaceutica,
    f02.deduce_pack_units(m.presentacion, m.forma_farmaceutica) AS factor_deducido,
    i.cantidad_fisica AS fisico_antes,
    i.cantidad_comprometida AS comprometido_antes,
    (i.cantidad_fisica - i.cantidad_comprometida) AS disponible_antes
  FROM f02.inventario i
  JOIN f02.medicamento m ON m.id = i.medicamento_id;

  -- Guardia contra desbordamiento de integer (32 bits) al escalar a unidades base.
  SELECT count(*)::int INTO v_overflow
  FROM _ff036_inv_before
  WHERE fisico_antes::bigint * factor_deducido::bigint > 2147483647
     OR comprometido_antes::bigint * factor_deducido::bigint > 2147483647;
  IF v_overflow > 0 THEN
    RAISE EXCEPTION 'Spec 036 migración abortada: % filas exceden integer al convertir a unidades base', v_overflow;
  END IF;

  -- Convertir f02.inventario a unidades base dejando todos los productos como solo envase.
  UPDATE f02.inventario i
  SET
    unidades_por_envase = s.factor_deducido,
    cantidad_fisica = (s.fisico_antes::bigint * s.factor_deducido::bigint)::integer,
    cantidad_comprometida = (s.comprometido_antes::bigint * s.factor_deducido::bigint)::integer,
    unidades_por_fraccion = NULL,
    precio_fraccion_centavos = NULL,
    precio_unidad_centavos = NULL
  FROM _ff036_inv_before s
  WHERE i.id = s.inventario_id;

  -- Convertir f04.reserva existentes (envases -> unidades_base). Se suspende y rehabilita reserva_guard
  -- únicamente dentro de esta transacción de migración para actualizar también filas terminales históricas.
  ALTER TABLE f04.reserva DISABLE TRIGGER reserva_guard;

  UPDATE f04.reserva r
  SET
    nivel_venta = 'ENVASE',
    etiqueta_nivel = f02.envase_label_for_form(m.forma_farmaceutica),
    factor_unidades_base = i.unidades_por_envase,
    unidades_base = (r.cantidad::bigint * i.unidades_por_envase::bigint)::integer
  FROM f02.inventario i
  JOIN f02.medicamento m ON m.id = i.medicamento_id
  WHERE r.inventario_id = i.id AND r.farmacia_id = i.farmacia_id;

  ALTER TABLE f04.reserva ENABLE TRIGGER reserva_guard;

  -- Aserción 1: equivalencia exacta fila por fila (físico, comprometido, disponible y resto 0).
  SELECT count(*)::int INTO v_row_mismatch
  FROM _ff036_inv_before s
  JOIN f02.inventario i ON i.id = s.inventario_id
  WHERE i.unidades_por_envase <> s.factor_deducido
     OR (i.cantidad_fisica % i.unidades_por_envase) <> 0
     OR (i.cantidad_comprometida % i.unidades_por_envase) <> 0
     OR (i.cantidad_fisica / i.unidades_por_envase) <> s.fisico_antes
     OR (i.cantidad_comprometida / i.unidades_por_envase) <> s.comprometido_antes
     OR ((i.cantidad_fisica - i.cantidad_comprometida) / i.unidades_por_envase) <> s.disponible_antes;
  IF v_row_mismatch > 0 THEN
    RAISE EXCEPTION 'Spec 036 verificación fallida (Aserción 1): % filas difieren en físico/comprometido/disponible', v_row_mismatch;
  END IF;

  -- Aserción 2: equivalencia agregada por farmacia.
  SELECT count(*)::int INTO v_pharmacy_mismatch
  FROM (
    SELECT farmacia_id,
      sum(fisico_antes) AS f_antes,
      sum(comprometido_antes) AS c_antes,
      sum(disponible_antes) AS d_antes
    FROM _ff036_inv_before
    GROUP BY farmacia_id
  ) b
  FULL OUTER JOIN (
    SELECT farmacia_id,
      sum(cantidad_fisica / unidades_por_envase) AS f_despues,
      sum(cantidad_comprometida / unidades_por_envase) AS c_despues,
      sum((cantidad_fisica - cantidad_comprometida) / unidades_por_envase) AS d_despues
    FROM f02.inventario
    GROUP BY farmacia_id
  ) a ON a.farmacia_id = b.farmacia_id
  WHERE b.farmacia_id IS NULL OR a.farmacia_id IS NULL
     OR b.f_antes <> a.f_despues OR b.c_antes <> a.c_despues OR b.d_antes <> a.d_despues;
  IF v_pharmacy_mismatch > 0 THEN
    RAISE EXCEPTION 'Spec 036 verificación fallida (Aserción 2): % farmacias difieren en totales agregados', v_pharmacy_mismatch;
  END IF;

  -- Aserción 3: comprometido en f02.inventario igual a suma de unidades_base de reservas vivas.
  SELECT count(*)::int INTO v_commit_mismatch
  FROM f02.inventario i
  LEFT JOIN (
    SELECT inventario_id, farmacia_id, coalesce(sum(unidades_base), 0)::bigint AS reservado_base
    FROM f04.reserva
    WHERE estado IN ('PENDIENTE', 'CONFIRMADA')
    GROUP BY inventario_id, farmacia_id
  ) r ON r.inventario_id = i.id AND r.farmacia_id = i.farmacia_id
  WHERE i.cantidad_comprometida::bigint <> coalesce(r.reservado_base, 0);
  IF v_commit_mismatch > 0 THEN
    RAISE EXCEPTION 'Spec 036 verificación fallida (Aserción 3): % filas con comprometido distinto a reservas activas', v_commit_mismatch;
  END IF;

  -- Aserción 4: ninguna forma líquida, tópica, spray, inhalador o vacía tiene unidades_por_envase <> 1.
  SELECT count(*)::int INTO v_non_divisible_bad
  FROM f02.inventario i
  JOIN f02.medicamento m ON m.id = i.medicamento_id
  WHERE m.forma_farmaceutica NOT IN ('tableta', 'capsula', 'inyectable', 'sobre', 'parche', 'supositorio', 'ovulo')
    AND i.unidades_por_envase <> 1;
  IF v_non_divisible_bad > 0 THEN
    RAISE EXCEPTION 'Spec 036 verificación fallida (Aserción 4): % productos no fraccionables con factor > 1', v_non_divisible_bad;
  END IF;

  -- Aserción 5: todos los productos existentes quedan estrictamente como solo envase.
  SELECT count(*)::int INTO v_non_envase_only
  FROM f02.inventario
  WHERE precio_fraccion_centavos IS NOT NULL
     OR unidades_por_fraccion IS NOT NULL
     OR precio_unidad_centavos IS NOT NULL;
  IF v_non_envase_only > 0 THEN
    RAISE EXCEPTION 'Spec 036 verificación fallida (Aserción 5): % productos quedaron fuera de solo envase', v_non_envase_only;
  END IF;
END $migrate$;

ALTER TABLE f04.reserva DROP CONSTRAINT IF EXISTS reserva_unidades_base_coherente;
ALTER TABLE f04.reserva
  ADD CONSTRAINT reserva_unidades_base_coherente CHECK (unidades_base = cantidad * factor_unidades_base);

ALTER TABLE f04.reserva DROP CONSTRAINT IF EXISTS reserva_precio_total_coherente;
ALTER TABLE f04.reserva
  ADD CONSTRAINT reserva_precio_total_coherente CHECK (
    (precio_nivel_centavos IS NULL AND precio_total_centavos IS NULL) OR
    (precio_nivel_centavos IS NOT NULL AND precio_total_centavos = precio_nivel_centavos * cantidad)
  );

-- ---------------------------------------------------------------------------
-- 4) Trigger de inmutabilidad actualizado para proteger los campos nuevos de f04.reserva
--    (conserva autorización de cancelación por f025_suspension_executor; f025/020 lo reafirma tras f025/019).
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
END $body$;

-- ---------------------------------------------------------------------------
-- 5) Funciones transaccionales SECURITY DEFINER bajo f04_stock_executor (Gate 6).
-- ---------------------------------------------------------------------------
GRANT USAGE, CREATE ON SCHEMA f04 TO f04_stock_executor;

CREATE OR REPLACE FUNCTION f04.reserve_stock_level(
  p_actor uuid,
  p_pharmacy uuid,
  p_medication uuid,
  p_quantity integer,
  p_sale_level text,
  p_response_expires timestamptz,
  p_correlation uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01, f02, f04
AS $fn$
DECLARE
  v_stock f02.inventario%ROWTYPE;
  v_forma text;
  v_min_unit_cents bigint := 250;
  v_factor integer;
  v_price_cents bigint;
  v_total_price_cents bigint;
  v_base_units_big bigint;
  v_base_units integer;
  v_label text;
  v_reservation uuid;
BEGIN
  IF p_actor IS NULL OR p_actor IS DISTINCT FROM NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    OR NOT f04.has_live_actor() OR p_pharmacy IS NULL
    OR p_pharmacy::text IS DISTINCT FROM NULLIF(current_setting('app.farmacia_id', true), '')
    OR p_medication IS NULL OR p_quantity IS NULL OR p_quantity < 1
    OR p_sale_level IS NULL OR p_sale_level NOT IN ('ENVASE', 'FRACCION', 'UNIDAD')
    OR p_response_expires IS NULL OR p_correlation IS NULL
    OR NOT EXISTS (SELECT 1 FROM f01.farmacia_referencia WHERE id = p_pharmacy AND estado = 'ACTIVA') THEN
    RAISE EXCEPTION 'reserva no autorizada' USING ERRCODE = '42501';
  END IF;

  SELECT m.forma_farmaceutica INTO v_forma
  FROM f02.medicamento m
  WHERE m.id = p_medication AND m.estado = 'ACTIVO';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sin disponibilidad' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO v_stock
  FROM f02.inventario
  WHERE farmacia_id = p_pharmacy AND medicamento_id = p_medication
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sin disponibilidad' USING ERRCODE = '23514';
  END IF;

  IF p_sale_level = 'ENVASE' THEN
    v_factor := v_stock.unidades_por_envase;
    v_price_cents := v_stock.precio_centavos;
    v_label := f02.envase_label_for_form(v_forma);
  ELSIF p_sale_level = 'FRACCION' THEN
    IF v_forma NOT IN ('tableta', 'capsula', 'supositorio', 'ovulo')
       OR v_stock.precio_fraccion_centavos IS NULL
       OR v_stock.unidades_por_fraccion IS NULL
       OR v_stock.unidades_por_fraccion < 2 THEN
      RAISE EXCEPTION 'Sin disponibilidad' USING ERRCODE = '23514';
    END IF;
    v_factor := v_stock.unidades_por_fraccion;
    v_price_cents := v_stock.precio_fraccion_centavos;
    v_label := CASE WHEN v_forma IN ('supositorio', 'ovulo') THEN 'tira' ELSE 'blíster' END;
  ELSE
    -- p_sale_level = 'UNIDAD'
    IF v_forma NOT IN ('tableta', 'capsula', 'inyectable', 'sobre', 'parche', 'supositorio', 'ovulo')
       OR v_stock.precio_unidad_centavos IS NULL THEN
      RAISE EXCEPTION 'Sin disponibilidad' USING ERRCODE = '23514';
    END IF;
    IF v_forma IN ('tableta', 'capsula') THEN
      SELECT coalesce(cfg.precio_minimo_unidad_centavos, 250) INTO v_min_unit_cents
      FROM f02.configuracion_venta_farmacia cfg
      WHERE cfg.farmacia_id = p_pharmacy;
      IF NOT FOUND THEN v_min_unit_cents := 250; END IF;
      IF v_stock.precio_unidad_centavos < v_min_unit_cents THEN
        RAISE EXCEPTION 'Sin disponibilidad' USING ERRCODE = '23514';
      END IF;
    END IF;
    v_factor := 1;
    v_price_cents := v_stock.precio_unidad_centavos;
    v_label := CASE v_forma
      WHEN 'tableta'     THEN 'tableta'
      WHEN 'capsula'     THEN 'cápsula'
      WHEN 'inyectable'  THEN 'ampolla'
      WHEN 'sobre'       THEN 'sobre'
      WHEN 'parche'      THEN 'parche'
      WHEN 'supositorio' THEN 'supositorio'
      WHEN 'ovulo'       THEN 'óvulo'
      ELSE 'unidad'
    END;
  END IF;

  v_base_units_big := p_quantity::bigint * v_factor::bigint;
  IF v_base_units_big < 1 OR v_base_units_big > 2147483647 THEN
    RAISE EXCEPTION 'Sin disponibilidad' USING ERRCODE = '23514';
  END IF;
  v_base_units := v_base_units_big::integer;

  IF (v_stock.cantidad_fisica - v_stock.cantidad_comprometida) < v_base_units THEN
    RAISE EXCEPTION 'Sin disponibilidad' USING ERRCODE = '23514';
  END IF;

  v_total_price_cents := v_price_cents * p_quantity::bigint;

  INSERT INTO f04.reserva(
    usuario_id, farmacia_id, inventario_id, medicamento_id,
    cantidad, nivel_venta, etiqueta_nivel, factor_unidades_base, unidades_base,
    precio_nivel_centavos, precio_total_centavos, respuesta_expira_en
  ) VALUES (
    p_actor, p_pharmacy, v_stock.id, p_medication,
    p_quantity, p_sale_level, v_label, v_factor, v_base_units,
    v_price_cents, v_total_price_cents, p_response_expires
  ) RETURNING id INTO v_reservation;

  UPDATE f02.inventario
  SET cantidad_comprometida = cantidad_comprometida + v_base_units,
      version = version + 1
  WHERE id = v_stock.id AND farmacia_id = p_pharmacy;

  INSERT INTO f04.transicion_reserva(reserva_id, farmacia_id, estado_destino, actor_usuario_id, origen, correlacion_id)
  VALUES (v_reservation, p_pharmacy, 'PENDIENTE', p_actor, 'USUARIO', p_correlation);

  INSERT INTO f04.outbox_evento(farmacia_id, reserva_id, tipo, payload, correlacion_id)
  VALUES (
    p_pharmacy, v_reservation, 'RESERVA_CREADA',
    jsonb_build_object(
      'reservationId', v_reservation,
      'state', 'PENDIENTE',
      'saleLevel', p_sale_level,
      'quantity', p_quantity,
      'baseUnits', v_base_units,
      'unitPriceCents', v_price_cents,
      'totalPriceCents', v_total_price_cents
    ),
    p_correlation
  );

  RETURN v_reservation;
END $fn$;

-- Compatibilidad hacia atrás: la firma histórica de 6 argumentos delega en ENVASE.
CREATE OR REPLACE FUNCTION f04.reserve_stock(
  p_actor uuid, p_pharmacy uuid, p_medication uuid, p_quantity integer,
  p_response_expires timestamptz, p_correlation uuid
) RETURNS uuid
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, f01, f02, f04
AS $fn$
  SELECT f04.reserve_stock_level(p_actor, p_pharmacy, p_medication, p_quantity, 'ENVASE', p_response_expires, p_correlation);
$fn$;

-- Cierre (entrega o cancelación): opera sobre v_reservation.unidades_base y registra movimiento en escala BASE.
CREATE OR REPLACE FUNCTION f04.close_reservation_stock(
  p_actor uuid, p_reservation uuid, p_pharmacy uuid,
  p_target text, p_reason text, p_at timestamptz, p_correlation uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01, f02, f04
AS $fn$
DECLARE v_reservation f04.reserva%ROWTYPE; v_stock f02.inventario%ROWTYPE; v_affected integer;
BEGIN
  IF p_actor IS NULL OR p_actor IS DISTINCT FROM NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    OR NOT f04.has_live_actor() OR p_reservation IS NULL OR p_pharmacy IS NULL
    OR p_pharmacy::text IS DISTINCT FROM NULLIF(current_setting('app.farmacia_id', true), '')
    OR p_target NOT IN ('CANCELADA', 'ENTREGADA') OR p_target IS NULL
    OR p_at IS NULL OR p_correlation IS NULL
    OR (p_target = 'ENTREGADA' AND p_reason IS NOT NULL)
    OR (p_target = 'CANCELADA' AND p_reason NOT IN ('CANCELADA_POR_USUARIO', 'FALTA_FISICA'))
    OR (p_target = 'CANCELADA' AND p_reason IS NULL) THEN
    RAISE EXCEPTION 'transicion no autorizada' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_reservation FROM f04.reserva
    WHERE id = p_reservation AND farmacia_id = p_pharmacy FOR UPDATE;
  IF NOT FOUND OR v_reservation.estado NOT IN ('PENDIENTE', 'CONFIRMADA') THEN
    RAISE EXCEPTION 'Transicion no permitida' USING ERRCODE = '23514';
  END IF;

  IF p_target = 'ENTREGADA' THEN
    IF v_reservation.estado <> 'CONFIRMADA' OR v_reservation.recogida_expira_en IS NULL
      OR v_reservation.recogida_expira_en <= clock_timestamp()
      OR NOT f04.can_reservation_action(p_pharmacy, 'reservation.deliver') THEN
      RAISE EXCEPTION 'entrega no autorizada o vencida' USING ERRCODE = '42501';
    END IF;
  ELSIF p_reason = 'FALTA_FISICA' THEN
    IF NOT f04.can_reservation_action(p_pharmacy, 'reservation.accept') THEN
      RAISE EXCEPTION 'incidencia no autorizada' USING ERRCODE = '42501';
    END IF;
  ELSIF v_reservation.usuario_id <> p_actor THEN
    RAISE EXCEPTION 'cancelacion no autorizada' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_stock FROM f02.inventario
    WHERE id = v_reservation.inventario_id AND farmacia_id = p_pharmacy FOR UPDATE;
  IF NOT FOUND OR v_stock.cantidad_comprometida < v_reservation.unidades_base
    OR (p_target = 'ENTREGADA' AND v_stock.cantidad_fisica < v_reservation.unidades_base) THEN
    RAISE EXCEPTION 'stock inconsistente' USING ERRCODE = '23514';
  END IF;

  UPDATE f02.inventario
  SET cantidad_comprometida = cantidad_comprometida - v_reservation.unidades_base,
      cantidad_fisica = cantidad_fisica - CASE WHEN p_target = 'ENTREGADA' THEN v_reservation.unidades_base ELSE 0 END,
      version = version + 1
  WHERE id = v_stock.id AND farmacia_id = p_pharmacy;
  GET DIAGNOSTICS v_affected = ROW_COUNT;
  IF v_affected <> 1 THEN RAISE EXCEPTION 'stock inconsistente' USING ERRCODE = '23514'; END IF;

  UPDATE f04.reserva SET estado = p_target, motivo_cierre = p_reason
    WHERE id = p_reservation AND farmacia_id = p_pharmacy;
  GET DIAGNOSTICS v_affected = ROW_COUNT;
  IF v_affected <> 1 THEN RAISE EXCEPTION 'Conflicto de reserva' USING ERRCODE = '23514'; END IF;

  INSERT INTO f04.transicion_reserva(reserva_id, farmacia_id, estado_origen, estado_destino,
    actor_usuario_id, origen, motivo, correlacion_id)
  VALUES (
    p_reservation, p_pharmacy, v_reservation.estado, p_target, p_actor,
    CASE WHEN p_target = 'CANCELADA' AND p_reason IS DISTINCT FROM 'FALTA_FISICA' THEN 'USUARIO' ELSE 'FARMACIA' END,
    p_reason, p_correlation
  );

  IF p_reason = 'FALTA_FISICA' THEN
    INSERT INTO f04.incidencia_stock(reserva_id, farmacia_id, inventario_id, cantidad, motivo, actor_usuario_id, correlacion_id)
    VALUES (p_reservation, p_pharmacy, v_stock.id, v_reservation.unidades_base, 'FALTA_FISICA', p_actor, p_correlation);
  END IF;

  IF p_reason = 'FALTA_FISICA' OR p_target = 'ENTREGADA' THEN
    INSERT INTO f02.movimiento(
      farmacia_id, inventario_id, medicamento_id, cantidad_antes, cantidad_despues,
      precio_antes_centavos, precio_despues_centavos, motivo, actor_usuario_id, correlacion_id,
      escala_cantidad, unidades_por_envase
    ) VALUES (
      p_pharmacy, v_stock.id, v_reservation.medicamento_id, v_stock.cantidad_fisica,
      v_stock.cantidad_fisica - CASE WHEN p_target = 'ENTREGADA' THEN v_reservation.unidades_base ELSE 0 END,
      v_stock.precio_centavos, v_stock.precio_centavos,
      CASE WHEN p_reason = 'FALTA_FISICA' THEN 'FALTA_FISICA_RESERVA' ELSE 'ENTREGA_RESERVA' END,
      p_actor, p_correlation, 'BASE', v_stock.unidades_por_envase
    );
  END IF;

  INSERT INTO f04.outbox_evento(farmacia_id, reserva_id, tipo, payload, correlacion_id)
  VALUES (
    p_pharmacy, p_reservation, 'RESERVA_' || p_target,
    jsonb_build_object('reservationId', p_reservation, 'state', p_target, 'baseUnits', v_reservation.unidades_base),
    p_correlation
  ) ON CONFLICT (reserva_id, tipo) DO NOTHING;

  RETURN p_reservation;
END $fn$;

ALTER FUNCTION f04.reserve_stock_level(uuid, uuid, uuid, integer, text, timestamptz, uuid)
  OWNER TO f04_stock_executor;
ALTER FUNCTION f04.reserve_stock(uuid, uuid, uuid, integer, timestamptz, uuid)
  OWNER TO f04_stock_executor;
ALTER FUNCTION f04.close_reservation_stock(uuid, uuid, uuid, text, text, timestamptz, uuid)
  OWNER TO f04_stock_executor;

REVOKE ALL ON FUNCTION f04.reserve_stock_level(uuid, uuid, uuid, integer, text, timestamptz, uuid),
  f04.reserve_stock(uuid, uuid, uuid, integer, timestamptz, uuid),
  f04.close_reservation_stock(uuid, uuid, uuid, text, text, timestamptz, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f04.reserve_stock_level(uuid, uuid, uuid, integer, text, timestamptz, uuid),
  f04.reserve_stock(uuid, uuid, uuid, integer, timestamptz, uuid),
  f04.close_reservation_stock(uuid, uuid, uuid, text, text, timestamptz, uuid) TO f01_runtime;

REVOKE CREATE ON SCHEMA f04 FROM f04_stock_executor;
