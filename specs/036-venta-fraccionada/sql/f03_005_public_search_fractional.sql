-- Spec 036 (Etapa 036c · Búsqueda pública con niveles de venta) · PROPUESTA SQL para revisión de Andre (NO aplicada).
-- Destino tras aprobación: backend/migrations/f03/005_public_search_fractional.sql (copia literal, SHA-256 sobre LF).
-- ADITIVA: crea dos funciones NUEVAS (search_public_offers_fractional y get_public_offer_options) bajo
-- f03_projection_owner (NOLOGIN NOSUPERUSER NOBYPASSRLS, Gate 6). No edita ni reemplaza funciones históricas.
-- Nunca expone cantidades privadas de stock (cantidad_fisica, cantidad_comprometida ni disponible).
-- Coordenadas NULL sin F07; la migración f07/013_search_fractional_location.sql agrega coordenadas solo verificadas.

GRANT SELECT (unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos)
  ON f02.inventario TO f03_projection_owner;
GRANT SELECT (farmacia_id, precio_minimo_unidad_centavos)
  ON f02.configuracion_venta_farmacia TO f03_projection_owner;
GRANT EXECUTE ON FUNCTION f02.envase_label_for_form(text) TO f03_projection_owner;

DROP POLICY IF EXISTS configuracion_venta_proyeccion_publica ON f02.configuracion_venta_farmacia;
CREATE POLICY configuracion_venta_proyeccion_publica ON f02.configuracion_venta_farmacia
  FOR SELECT TO f03_projection_owner
  USING (
    EXISTS (
      SELECT 1 FROM f01.farmacia_referencia f
      WHERE f.id = farmacia_id AND f.estado = 'ACTIVA'
    )
  );

GRANT USAGE, CREATE ON SCHEMA f03 TO f03_projection_owner;

-- ---------------------------------------------------------------------------
-- 1) Búsqueda pública por términos + identidad + opciones reales de venta disponibles.
--    Filtro de precio (D-03 opción A): coincide si al menos una opción publicada con stock entra en el rango.
-- ---------------------------------------------------------------------------
CREATE FUNCTION f03.search_public_offers_fractional(
  p_words text[],
  p_tokens text[],
  p_min_price bigint,
  p_max_price bigint,
  p_limit integer
) RETURNS TABLE (
  medicamento_id uuid,
  nombre_comercial text,
  principio_activo text,
  concentracion text,
  presentacion text,
  clasificacion text,
  forma_farmaceutica text,
  laboratorio text,
  marca text,
  farmacia_id uuid,
  farmacia_nombre text,
  farmacia_direccion text,
  farmacia_latitud numeric,
  farmacia_longitud numeric,
  precio_centavos bigint,
  precio_unitario_ref_centavos numeric(14,2),
  etiqueta_unidad_ref text,
  opciones_venta jsonb,
  ultima_revision timestamptz,
  coincidencias integer
) LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01, f02, f03
AS $body$
  WITH entrada AS (
    SELECT coalesce(p_words, '{}'::text[]) AS words, coalesce(p_tokens, '{}'::text[]) AS tokens
  ), candidato AS MATERIALIZED (
    SELECT m.id, m.nombre, m.principio_activo, m.concentracion, m.presentacion, m.clasificacion,
      m.forma_farmaceutica, m.laboratorio, m.marca
    FROM f02.medicamento m
    WHERE m.estado = 'ACTIVO' AND m.principio_activo IS NOT NULL
      AND EXISTS (SELECT 1 FROM unnest(p_words) w WHERE length(w) >= 2 AND (w !~ '^[a-z]+$' OR
        position(w IN translate(lower(concat_ws(' ', m.nombre, m.principio_activo, m.marca)),
          'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
          'aaaaaeeeeiiiiooooouuuuncaaaaaeeeeiiiiooooouuuunc')) > 0))
  ), puntaje AS MATERIALIZED (
    SELECT c.*,
      ((SELECT count(*) FROM unnest(e.words) w WHERE length(w) >= 2 AND position(w IN t.hay_todo) > 0) +
       (SELECT count(*) FROM unnest(e.tokens) k WHERE k = ANY (string_to_array(t.hay_todo, ' '))))::integer AS puntos
    FROM candidato c
    CROSS JOIN LATERAL (
      SELECT
        f03.normalize_search_text(concat_ws(' ', c.nombre, c.principio_activo, c.marca)) AS hay_nombre,
        f03.normalize_search_text(concat_ws(' ', c.nombre, c.principio_activo, c.marca, c.concentracion, c.presentacion,
          c.forma_farmaceutica, c.laboratorio)) AS hay_todo
    ) t
    CROSS JOIN entrada e
    WHERE cardinality(e.words) BETWEEN 1 AND 8 AND cardinality(e.tokens) <= 8
      AND EXISTS (SELECT 1 FROM unnest(e.words) w WHERE length(w) >= 2 AND position(w IN t.hay_nombre) > 0)
  ), evaluadas AS (
    SELECT
      s.id AS medicamento_id,
      s.nombre AS nombre_comercial,
      s.principio_activo,
      s.concentracion,
      s.presentacion,
      s.clasificacion,
      s.forma_farmaceutica,
      s.laboratorio,
      s.marca,
      f.id AS farmacia_id,
      f.nombre_publico AS farmacia_nombre,
      p.direccion_texto AS farmacia_direccion,
      i.ultima_revision_at AS ultima_revision,
      s.puntos AS coincidencias,
      i.precio_centavos AS precio_envase_centavos,
      i.unidades_por_envase,
      i.unidades_por_fraccion,
      i.precio_fraccion_centavos,
      i.precio_unidad_centavos,
      ((i.cantidad_fisica - i.cantidad_comprometida) >= i.unidades_por_envase) AS envase_ok,
      (
        s.forma_farmaceutica IN ('tableta', 'capsula', 'supositorio', 'ovulo')
        AND i.precio_fraccion_centavos IS NOT NULL
        AND i.unidades_por_fraccion IS NOT NULL
        AND i.unidades_por_fraccion >= 2
        AND (i.cantidad_fisica - i.cantidad_comprometida) >= i.unidades_por_fraccion
      ) AS fraccion_ok,
      (
        s.forma_farmaceutica IN ('tableta', 'capsula', 'inyectable', 'sobre', 'parche', 'supositorio', 'ovulo')
        AND i.precio_unidad_centavos IS NOT NULL
        AND (i.cantidad_fisica - i.cantidad_comprometida) >= 1
        AND (
          s.forma_farmaceutica NOT IN ('tableta', 'capsula')
          OR i.precio_unidad_centavos >= coalesce(cfg.precio_minimo_unidad_centavos, 250)
        )
      ) AS unidad_ok,
      CASE s.forma_farmaceutica
        WHEN 'tableta'     THEN 'tableta'
        WHEN 'capsula'     THEN 'cápsula'
        WHEN 'inyectable'  THEN 'ampolla'
        WHEN 'sobre'       THEN 'sobre'
        WHEN 'parche'      THEN 'parche'
        WHEN 'supositorio' THEN 'supositorio'
        WHEN 'ovulo'       THEN 'óvulo'
        ELSE f02.envase_label_for_form(s.forma_farmaceutica)
      END AS unidad_ref_label
    FROM puntaje s
    JOIN f02.inventario i ON i.medicamento_id = s.id
    JOIN f01.farmacia_referencia f ON f.id = i.farmacia_id
    JOIN f03.farmacia_publica p ON p.farmacia_id = f.id
    LEFT JOIN f02.configuracion_venta_farmacia cfg ON cfg.farmacia_id = f.id
    WHERE f.estado = 'ACTIVA'
      AND i.cantidad_fisica > i.cantidad_comprometida
  ), con_opciones AS (
    SELECT
      ev.*,
      (
        CASE WHEN ev.envase_ok THEN jsonb_build_array(jsonb_build_object(
          'nivel', 'ENVASE',
          'etiqueta', f02.envase_label_for_form(ev.forma_farmaceutica),
          'unidadesPorNivel', ev.unidades_por_envase,
          'precioCentavos', ev.precio_envase_centavos,
          'precioUnitarioRefCentavos', round(ev.precio_envase_centavos::numeric / ev.unidades_por_envase, 2)
        )) ELSE '[]'::jsonb END
        ||
        CASE WHEN ev.fraccion_ok THEN jsonb_build_array(jsonb_build_object(
          'nivel', 'FRACCION',
          'etiqueta', CASE WHEN ev.forma_farmaceutica IN ('supositorio', 'ovulo') THEN 'tira' ELSE 'blíster' END,
          'unidadesPorNivel', ev.unidades_por_fraccion,
          'precioCentavos', ev.precio_fraccion_centavos,
          'precioUnitarioRefCentavos', round(ev.precio_fraccion_centavos::numeric / ev.unidades_por_fraccion, 2)
        )) ELSE '[]'::jsonb END
        ||
        CASE WHEN ev.unidad_ok THEN jsonb_build_array(jsonb_build_object(
          'nivel', 'UNIDAD',
          'etiqueta', ev.unidad_ref_label,
          'unidadesPorNivel', 1,
          'precioCentavos', ev.precio_unidad_centavos,
          'precioUnitarioRefCentavos', round(ev.precio_unidad_centavos::numeric, 2)
        )) ELSE '[]'::jsonb END
      ) AS opciones_venta,
      CASE
        WHEN ev.envase_ok THEN ev.precio_envase_centavos
        WHEN ev.fraccion_ok THEN ev.precio_fraccion_centavos
        ELSE ev.precio_unidad_centavos
      END AS precio_principal_centavos,
      LEAST(
        CASE WHEN ev.envase_ok THEN round(ev.precio_envase_centavos::numeric / ev.unidades_por_envase, 2) END,
        CASE WHEN ev.fraccion_ok THEN round(ev.precio_fraccion_centavos::numeric / ev.unidades_por_fraccion, 2) END,
        CASE WHEN ev.unidad_ok THEN round(ev.precio_unidad_centavos::numeric, 2) END
      )::numeric(14,2) AS precio_unit_ref
    FROM evaluadas ev
    WHERE ev.envase_ok OR ev.fraccion_ok OR ev.unidad_ok
  )
  SELECT
    o.medicamento_id,
    o.nombre_comercial,
    o.principio_activo,
    o.concentracion,
    o.presentacion,
    o.clasificacion,
    o.forma_farmaceutica,
    o.laboratorio,
    o.marca,
    o.farmacia_id,
    o.farmacia_nombre,
    o.farmacia_direccion,
    NULL::numeric,
    NULL::numeric,
    o.precio_principal_centavos,
    o.precio_unit_ref,
    o.unidad_ref_label,
    o.opciones_venta,
    o.ultima_revision,
    o.coincidencias
  FROM con_opciones o
  WHERE (
    p_min_price IS NULL AND p_max_price IS NULL
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements(o.opciones_venta) opt
    WHERE (p_min_price IS NULL OR (opt->>'precioCentavos')::bigint >= p_min_price)
      AND (p_max_price IS NULL OR (opt->>'precioCentavos')::bigint <= p_max_price)
  )
  ORDER BY o.coincidencias DESC, o.precio_unit_ref ASC, o.nombre_comercial, o.presentacion, o.farmacia_id, o.medicamento_id
  LIMIT LEAST(GREATEST(p_limit, 1), 200);
$body$;

-- ---------------------------------------------------------------------------
-- 2) Consulta pública puntual de opciones reservables para una farmacia y medicamento.
--    Nunca devuelve conteos de stock privado.
-- ---------------------------------------------------------------------------
CREATE FUNCTION f03.get_public_offer_options(
  p_farmacia_id uuid,
  p_medicamento_id uuid
) RETURNS TABLE (
  medicamento_id uuid,
  nombre_comercial text,
  principio_activo text,
  concentracion text,
  presentacion text,
  clasificacion text,
  forma_farmaceutica text,
  laboratorio text,
  marca text,
  farmacia_id uuid,
  farmacia_nombre text,
  farmacia_direccion text,
  precio_centavos bigint,
  precio_unitario_ref_centavos numeric(14,2),
  etiqueta_unidad_ref text,
  opciones_venta jsonb,
  ultima_revision timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01, f02, f03
AS $body$
  WITH ev AS (
    SELECT
      m.id AS medicamento_id,
      m.nombre AS nombre_comercial,
      m.principio_activo,
      m.concentracion,
      m.presentacion,
      m.clasificacion,
      m.forma_farmaceutica,
      m.laboratorio,
      m.marca,
      f.id AS farmacia_id,
      f.nombre_publico AS farmacia_nombre,
      p.direccion_texto AS farmacia_direccion,
      i.ultima_revision_at AS ultima_revision,
      i.precio_centavos AS precio_envase_centavos,
      i.unidades_por_envase,
      i.unidades_por_fraccion,
      i.precio_fraccion_centavos,
      i.precio_unidad_centavos,
      ((i.cantidad_fisica - i.cantidad_comprometida) >= i.unidades_por_envase) AS envase_ok,
      (
        m.forma_farmaceutica IN ('tableta', 'capsula', 'supositorio', 'ovulo')
        AND i.precio_fraccion_centavos IS NOT NULL
        AND i.unidades_por_fraccion IS NOT NULL
        AND i.unidades_por_fraccion >= 2
        AND (i.cantidad_fisica - i.cantidad_comprometida) >= i.unidades_por_fraccion
      ) AS fraccion_ok,
      (
        m.forma_farmaceutica IN ('tableta', 'capsula', 'inyectable', 'sobre', 'parche', 'supositorio', 'ovulo')
        AND i.precio_unidad_centavos IS NOT NULL
        AND (i.cantidad_fisica - i.cantidad_comprometida) >= 1
        AND (
          m.forma_farmaceutica NOT IN ('tableta', 'capsula')
          OR i.precio_unidad_centavos >= coalesce(cfg.precio_minimo_unidad_centavos, 250)
        )
      ) AS unidad_ok,
      CASE m.forma_farmaceutica
        WHEN 'tableta'     THEN 'tableta'
        WHEN 'capsula'     THEN 'cápsula'
        WHEN 'inyectable'  THEN 'ampolla'
        WHEN 'sobre'       THEN 'sobre'
        WHEN 'parche'      THEN 'parche'
        WHEN 'supositorio' THEN 'supositorio'
        WHEN 'ovulo'       THEN 'óvulo'
        ELSE f02.envase_label_for_form(m.forma_farmaceutica)
      END AS unidad_ref_label
    FROM f02.inventario i
    JOIN f02.medicamento m ON m.id = i.medicamento_id
    JOIN f01.farmacia_referencia f ON f.id = i.farmacia_id
    JOIN f03.farmacia_publica p ON p.farmacia_id = f.id
    LEFT JOIN f02.configuracion_venta_farmacia cfg ON cfg.farmacia_id = f.id
    WHERE i.farmacia_id = p_farmacia_id
      AND i.medicamento_id = p_medicamento_id
      AND f.estado = 'ACTIVA'
      AND m.estado = 'ACTIVO'
      AND m.principio_activo IS NOT NULL
      AND i.cantidad_fisica > i.cantidad_comprometida
  )
  SELECT
    ev.medicamento_id,
    ev.nombre_comercial,
    ev.principio_activo,
    ev.concentracion,
    ev.presentacion,
    ev.clasificacion,
    ev.forma_farmaceutica,
    ev.laboratorio,
    ev.marca,
    ev.farmacia_id,
    ev.farmacia_nombre,
    ev.farmacia_direccion,
    CASE
      WHEN ev.envase_ok THEN ev.precio_envase_centavos
      WHEN ev.fraccion_ok THEN ev.precio_fraccion_centavos
      ELSE ev.precio_unidad_centavos
    END,
    LEAST(
      CASE WHEN ev.envase_ok THEN round(ev.precio_envase_centavos::numeric / ev.unidades_por_envase, 2) END,
      CASE WHEN ev.fraccion_ok THEN round(ev.precio_fraccion_centavos::numeric / ev.unidades_por_fraccion, 2) END,
      CASE WHEN ev.unidad_ok THEN round(ev.precio_unidad_centavos::numeric, 2) END
    )::numeric(14,2),
    ev.unidad_ref_label,
    (
      CASE WHEN ev.envase_ok THEN jsonb_build_array(jsonb_build_object(
        'nivel', 'ENVASE',
        'etiqueta', f02.envase_label_for_form(ev.forma_farmaceutica),
        'unidadesPorNivel', ev.unidades_por_envase,
        'precioCentavos', ev.precio_envase_centavos,
        'precioUnitarioRefCentavos', round(ev.precio_envase_centavos::numeric / ev.unidades_por_envase, 2)
      )) ELSE '[]'::jsonb END
      ||
      CASE WHEN ev.fraccion_ok THEN jsonb_build_array(jsonb_build_object(
        'nivel', 'FRACCION',
        'etiqueta', CASE WHEN ev.forma_farmaceutica IN ('supositorio', 'ovulo') THEN 'tira' ELSE 'blíster' END,
        'unidadesPorNivel', ev.unidades_por_fraccion,
        'precioCentavos', ev.precio_fraccion_centavos,
        'precioUnitarioRefCentavos', round(ev.precio_fraccion_centavos::numeric / ev.unidades_por_fraccion, 2)
      )) ELSE '[]'::jsonb END
      ||
      CASE WHEN ev.unidad_ok THEN jsonb_build_array(jsonb_build_object(
        'nivel', 'UNIDAD',
        'etiqueta', ev.unidad_ref_label,
        'unidadesPorNivel', 1,
        'precioCentavos', ev.precio_unidad_centavos,
        'precioUnitarioRefCentavos', round(ev.precio_unidad_centavos::numeric, 2)
      )) ELSE '[]'::jsonb END
    ),
    ev.ultima_revision
  FROM ev
  WHERE ev.envase_ok OR ev.fraccion_ok OR ev.unidad_ok;
$body$;

ALTER FUNCTION f03.search_public_offers_fractional(text[], text[], bigint, bigint, integer)
  OWNER TO f03_projection_owner;
ALTER FUNCTION f03.get_public_offer_options(uuid, uuid)
  OWNER TO f03_projection_owner;

REVOKE ALL ON FUNCTION f03.search_public_offers_fractional(text[], text[], bigint, bigint, integer),
  f03.get_public_offer_options(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f03.search_public_offers_fractional(text[], text[], bigint, bigint, integer),
  f03.get_public_offer_options(uuid, uuid) TO f01_runtime;

REVOKE CREATE ON SCHEMA f03 FROM f03_projection_owner;
