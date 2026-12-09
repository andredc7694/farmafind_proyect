-- Spec 036 (Etapa 036b · Venta por envase, fracción y unidad) · PROPUESTA SQL para revisión de Andre (NO aplicada).
-- Destino tras aprobación: backend/migrations/f02/011_fractional_inventory.sql (copia literal, SHA-256 sobre LF).
-- Orden del migrador: f02 se aplica ANTES que f03 y f04; esta migración es 100 % DDL aditivo + funciones puras
-- sobre f02 (no referencia f03, f04 ni roles creados posteriormente, y no convierte filas todavía: la conversión
-- atómica de f02.inventario + f04.reserva ocurre junta en f04/012_fractional_reservations.sql).
-- Sin DROP ... CASCADE, sin BYPASSRLS, sin editar migraciones aprobadas, sin acceso de f022_catalog a precios/stock.

-- ---------------------------------------------------------------------------
-- 1) Funciones puras de etiquetas y deducción de unidades por envase (paridad TS/SQL).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION f02.envase_label_for_form(p_forma text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog
AS $fn$
  SELECT CASE translate(lower(btrim(coalesce(p_forma, ''))), 'áéíóúü', 'aeiouu')
    WHEN 'tableta'     THEN 'caja'
    WHEN 'capsula'     THEN 'caja'
    WHEN 'inyectable'  THEN 'caja'
    WHEN 'sobre'       THEN 'caja'
    WHEN 'parche'      THEN 'caja'
    WHEN 'supositorio' THEN 'caja'
    WHEN 'ovulo'       THEN 'caja'
    WHEN 'jarabe'      THEN 'frasco'
    WHEN 'suspension'  THEN 'frasco'
    WHEN 'solucion'    THEN 'frasco'
    WHEN 'gotas'       THEN 'frasco'
    WHEN 'spray'       THEN 'frasco'
    WHEN 'inhalador'   THEN 'frasco'
    WHEN 'crema'       THEN 'tubo'
    WHEN 'gel'         THEN 'tubo'
    WHEN 'unguento'    THEN 'tubo'
    ELSE 'envase'
  END;
$fn$;

CREATE OR REPLACE FUNCTION f02.deduce_pack_units(p_presentacion text, p_forma text)
RETURNS integer
LANGUAGE plpgsql IMMUTABLE
SET search_path = pg_catalog
AS $fn$
DECLARE
  v_forma text := translate(lower(btrim(coalesce(p_forma, ''))), 'áéíóúü', 'aeiouu');
  v_text text;
  v_multi text[];
  v_match text[];
  v_num integer;
  v_unit text;
  v_prod bigint;
BEGIN
  -- Formas solo envase (líquidas, tópicas, spray, inhalador o sin forma): siempre 1.
  IF v_forma NOT IN ('tableta', 'capsula', 'inyectable', 'sobre', 'parche', 'supositorio', 'ovulo') THEN
    RETURN 1;
  END IF;

  v_text := translate(lower(btrim(coalesce(p_presentacion, ''))),
    'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
    'aaaaaeeeeiiiiooooouuuuncaaaaaeeeeiiiiooooouuuunc');
  IF v_text = '' THEN
    RETURN 1;
  END IF;

  -- Patrón compuesto explícito: p. ej. "caja x 10 blister x 10 tabletas" -> 100.
  v_multi := regexp_match(
    v_text,
    '(?:^|[^0-9])([1-9][0-9]{0,3})\s*(?:blisters?|tiras?)\s*(?:x|×|por)\s*([1-9][0-9]{0,3})(?:\s*([a-z%µ]+))?'
  );
  IF v_multi IS NOT NULL
     AND coalesce(v_multi[3], '') NOT IN ('mg','g','gr','kg','mcg','ug','µg','ml','l','lt','cc','ui','iu','%','meq','cm','mm','h','hr','hrs') THEN
    v_prod := v_multi[1]::bigint * v_multi[2]::bigint;
    IF v_prod BETWEEN 1 AND 100000 THEN
      RETURN v_prod::integer;
    END IF;
  END IF;

  -- Patrón estándar: "tableta x 100", "caja x 30 tabletas", "caja x 6 ampollas x 2 ml" (excluye magnitudes).
  FOR v_match IN
    SELECT m FROM regexp_matches(v_text, '(?:^|[\s(/])(?:x|×|por)\s*([1-9][0-9]{0,5})\s*([a-z%µ]*)', 'g') AS m
  LOOP
    v_unit := coalesce(v_match[2], '');
    IF v_unit IN ('mg','g','gr','kg','mcg','ug','µg','ml','l','lt','cc','ui','iu','%','meq','cm','mm','h','hr','hrs') THEN
      CONTINUE;
    END IF;
    v_num := v_match[1]::integer;
    IF v_num BETWEEN 1 AND 100000 THEN
      RETURN v_num;
    END IF;
  END LOOP;

  RETURN 1;
END;
$fn$;

REVOKE ALL ON FUNCTION f02.envase_label_for_form(text), f02.deduce_pack_units(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f02.envase_label_for_form(text), f02.deduce_pack_units(text, text) TO f01_runtime;

-- ---------------------------------------------------------------------------
-- 2) Configuración comercial por farmacia: mínimo por unidad (tabletas y cápsulas).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS f02.configuracion_venta_farmacia (
  farmacia_id uuid PRIMARY KEY REFERENCES f01.farmacia_referencia(id) ON DELETE RESTRICT,
  precio_minimo_unidad_centavos bigint NOT NULL DEFAULT 250
    CHECK (precio_minimo_unidad_centavos BETWEEN 0 AND 10000000),
  actualizado_por uuid NOT NULL REFERENCES f01.usuario(id) ON DELETE RESTRICT,
  actualizado_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON f02.configuracion_venta_farmacia FROM PUBLIC;
ALTER TABLE f02.configuracion_venta_farmacia ENABLE ROW LEVEL SECURITY;
ALTER TABLE f02.configuracion_venta_farmacia FORCE ROW LEVEL SECURITY;

GRANT SELECT ON f02.configuracion_venta_farmacia TO f01_runtime;
GRANT INSERT (farmacia_id, precio_minimo_unidad_centavos, actualizado_por)
  ON f02.configuracion_venta_farmacia TO f01_runtime;
GRANT UPDATE (precio_minimo_unidad_centavos, actualizado_por, actualizado_at)
  ON f02.configuracion_venta_farmacia TO f01_runtime;

-- Función de autorización en BD (Gate 6: owner f01_policy_owner, NOLOGIN NOSUPERUSER NOBYPASSRLS).
-- Implementa D-01 opción A (recomendada): DUENO siempre; ADMINISTRADOR con delegación ACTIVA 'inventory.write'.
GRANT USAGE, CREATE ON SCHEMA f02 TO f01_policy_owner;

CREATE OR REPLACE FUNCTION f02.can_manage_sale_settings(scope_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01, f02
AS $policy$
  SELECT
    scope_id IS NOT NULL
    AND scope_id::text = NULLIF(current_setting('app.farmacia_id', true), '')
    AND EXISTS (
      SELECT 1
      FROM f01.sesion AS s
      JOIN f01.usuario AS u ON u.id = s.usuario_id
      JOIN f01.usuario_farmacia AS m ON m.usuario_id = u.id AND m.farmacia_id = scope_id
      JOIN f01.farmacia_referencia AS f ON f.id = m.farmacia_id
      WHERE s.token_fingerprint = decode(NULLIF(current_setting('app.session_fingerprint', true), ''), 'hex')
        AND s.usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
        AND s.estado = 'VIGENTE' AND s.idle_expires_at > now() AND s.absolute_expires_at > now()
        AND s.restringida_motivo IS NULL
        AND u.estado = 'ACTIVO' AND m.estado = 'ACTIVA' AND f.estado = 'ACTIVA'
        AND (
          m.rol = 'DUENO'
          OR (
            m.rol = 'ADMINISTRADOR'
            AND EXISTS (
              SELECT 1 FROM f01.delegacion AS d
              WHERE d.membresia_id = m.id AND d.farmacia_id = scope_id
                AND d.capacidad = 'inventory.write' AND d.estado = 'ACTIVA'
            )
          )
        )
    );
$policy$;

REVOKE ALL ON FUNCTION f02.can_manage_sale_settings(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f02.can_manage_sale_settings(uuid) TO f01_runtime;
ALTER FUNCTION f02.can_manage_sale_settings(uuid) OWNER TO f01_policy_owner;
REVOKE CREATE ON SCHEMA f02 FROM f01_policy_owner;

CREATE POLICY configuracion_venta_lectura ON f02.configuracion_venta_farmacia
  FOR SELECT TO f01_runtime
  USING (
    f02.can_inventory_action(farmacia_id, 'inventory.read')
    OR f02.can_inventory_action(farmacia_id, 'inventory.write')
    OR f02.can_direct_import(farmacia_id)
    OR f02.can_manage_sale_settings(farmacia_id)
  );

CREATE POLICY configuracion_venta_alta ON f02.configuracion_venta_farmacia
  FOR INSERT TO f01_runtime
  WITH CHECK (
    actualizado_por = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_manage_sale_settings(farmacia_id)
  );

CREATE POLICY configuracion_venta_cambio ON f02.configuracion_venta_farmacia
  FOR UPDATE TO f01_runtime
  USING (f02.can_manage_sale_settings(farmacia_id))
  WITH CHECK (
    actualizado_por = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_manage_sale_settings(farmacia_id)
  );

-- ---------------------------------------------------------------------------
-- 3) Extensión aditiva de f02.inventario, f02.movimiento y f02.importacion_incidencia.
-- ---------------------------------------------------------------------------
ALTER TABLE f02.inventario
  ADD COLUMN IF NOT EXISTS unidades_por_envase integer NOT NULL DEFAULT 1
    CHECK (unidades_por_envase BETWEEN 1 AND 100000),
  ADD COLUMN IF NOT EXISTS unidades_por_fraccion integer
    CHECK (unidades_por_fraccion IS NULL OR unidades_por_fraccion BETWEEN 2 AND 100000),
  ADD COLUMN IF NOT EXISTS precio_fraccion_centavos bigint
    CHECK (precio_fraccion_centavos IS NULL OR precio_fraccion_centavos >= 0),
  ADD COLUMN IF NOT EXISTS precio_unidad_centavos bigint
    CHECK (precio_unidad_centavos IS NULL OR precio_unidad_centavos >= 0);

ALTER TABLE f02.inventario DROP CONSTRAINT IF EXISTS inventario_fraccion_coherente;
ALTER TABLE f02.inventario
  ADD CONSTRAINT inventario_fraccion_coherente CHECK (
    (precio_fraccion_centavos IS NULL) = (unidades_por_fraccion IS NULL)
  );

-- Reutiliza las políticas RLS existentes de f02.inventario (sin abrir UPDATE sobre cantidad_comprometida).
GRANT INSERT (unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos)
  ON f02.inventario TO f01_runtime;
GRANT UPDATE (unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos)
  ON f02.inventario TO f01_runtime;

ALTER TABLE f02.movimiento
  ADD COLUMN IF NOT EXISTS escala_cantidad text NOT NULL DEFAULT 'ENVASE'
    CHECK (escala_cantidad IN ('ENVASE', 'BASE')),
  ADD COLUMN IF NOT EXISTS unidades_por_envase integer
    CHECK (unidades_por_envase IS NULL OR unidades_por_envase BETWEEN 1 AND 100000);

GRANT INSERT (escala_cantidad, unidades_por_envase) ON f02.movimiento TO f01_runtime;

-- Columnas opcionales en f02.importacion_fila para que la importación por conciliación (F02.1/F02.2)
-- y la importación directa persistan el factor de envase y niveles en la misma escala (unidades base).
ALTER TABLE f02.importacion_fila
  ADD COLUMN IF NOT EXISTS unidades_por_envase integer
    CHECK (unidades_por_envase IS NULL OR unidades_por_envase BETWEEN 1 AND 100000),
  ADD COLUMN IF NOT EXISTS unidades_por_fraccion integer
    CHECK (unidades_por_fraccion IS NULL OR unidades_por_fraccion BETWEEN 2 AND 100000),
  ADD COLUMN IF NOT EXISTS precio_fraccion_centavos bigint
    CHECK (precio_fraccion_centavos IS NULL OR precio_fraccion_centavos >= 0),
  ADD COLUMN IF NOT EXISTS precio_unidad_centavos bigint
    CHECK (precio_unidad_centavos IS NULL OR precio_unidad_centavos >= 0);

GRANT INSERT (unidades_por_envase, unidades_por_fraccion, precio_fraccion_centavos, precio_unidad_centavos)
  ON f02.importacion_fila TO f01_runtime;

ALTER TABLE f02.importacion_incidencia DROP CONSTRAINT IF EXISTS importacion_incidencia_campo_destino_check;
ALTER TABLE f02.importacion_incidencia ADD CONSTRAINT importacion_incidencia_campo_destino_check
  CHECK (campo_destino IN (
    'nombre', 'concentracion', 'presentacion', 'clasificacion', 'precioReferencial',
    'cantidadFisica', 'farmaciaId', 'codigo', 'laboratorio', 'marca',
    'formaFarmaceutica', 'principioActivo', 'unidadesPorEnvase', 'moneda',
    'unidadesPorFraccion', 'precioFraccion', 'precioUnidad', 'unidadesSueltas'
  ));

ALTER TABLE f02.importacion_incidencia DROP CONSTRAINT IF EXISTS importacion_incidencia_codigo_check;
ALTER TABLE f02.importacion_incidencia ADD CONSTRAINT importacion_incidencia_codigo_check
  CHECK (codigo IN (
    'PRECIO_REQUERIDO', 'PRECIO_INVALIDO', 'CANTIDAD_REQUERIDA', 'CANTIDAD_INVALIDA',
    'REFERENCIA_NO_CONCILIADA', 'REFERENCIA_AMBIGUA', 'REFERENCIA_INVALIDA',
    'FILA_DUPLICADA', 'FARMACIA_AJENA', 'CONFLICTO_RESERVA', 'PRODUCTO_DESACTIVADO',
    'PRECIO_UNIDAD_BAJO_MINIMO', 'FRACCION_MAS_CARA_QUE_UNIDAD',
    'ENVASE_MAS_CARO_QUE_FRACCION', 'FRACCION_UNIDADES_INVALIDAS',
    'NIVEL_NO_APLICA_FORMA', 'FRACCION_INCOMPLETA'
  ));
