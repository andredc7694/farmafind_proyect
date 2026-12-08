-- Spec 034 (034b · Importación directa y panel de administración) · PROPUESTA SQL para revisión de Andre (NO aplicada).
-- Destino tras aprobación: backend/migrations/f02/010_direct_import.sql (copia literal, verificada por SHA-256 sobre LF).
-- Migración aditiva (revisión 2 tras observaciones de Andre):
--   1) Permite productos sin concentración o presentación explícita en f02.medicamento (manteniendo normalización),
--      registra origen_importacion_id y metadatos auditables de desactivación (sin reactivación al reimportar).
--      Nombres de restricciones verificados en PostgreSQL efímero: medicamento_concentracion_check y medicamento_presentacion_check.
--   2) Crea f02.medicamento_estado_auditoria (ENABLE + FORCE RLS).
--   3) Añade modo ('CONCILIACION'|'DIRECTA'), idempotency_key y conteos de resultado a f02.importacion.
--   4) Añade f02.can_direct_import(uuid) y f02.is_active_pharmacy_owner(uuid) (SECURITY DEFINER, owner f01_policy_owner,
--      sin BYPASSRLS): DUENO entra siempre; ADMINISTRADOR y TRABAJADOR únicamente con delegación ACTIVA 'inventory.import.confirm'.
--   5) Restringe las políticas nuevas sobre f02.inventario y f02.movimiento:
--      - En f02.inventario: solo DUENO activo o actor con delegación explícita inventory.read / inventory.write según operación.
--      - En f02.movimiento: solo inserciones vinculadas a una importación modo='DIRECTA' existente de la misma farmacia y actor.
--      - Ningún trabajador con solo inventory.import.confirm gana acceso amplio por estas políticas fuera de importación.
--   6) Añade funciones SECURITY DEFINER (owner f022_catalog, NOLOGIN NOSUPERUSER NOBYPASSRLS) para:
--      - f02.resolve_direct_import_catalog(uuid, uuid, jsonb) [máx. 1000 nuevos/lote, autocompleta principio activo, nunca reactiva INACTIVO]
--      - f02.list_admin_imports(integer, integer, uuid) [sin precios ni stock de farmacia]
--      - f02.deactivate_catalog_product(uuid, text, uuid) [desactivación auditada por administrador con 2FA]
-- Sin DROP ... CASCADE, sin BYPASSRLS, sin editar migraciones aprobadas.

-- ---------------------------------------------------------------------------
-- 1) Catálogo f02.medicamento: atributos opcionales, origen de importación y desactivación.
-- ---------------------------------------------------------------------------
ALTER TABLE f02.medicamento DROP CONSTRAINT IF EXISTS medicamento_concentracion_check;
ALTER TABLE f02.medicamento DROP CONSTRAINT IF EXISTS medicamento_presentacion_check;
ALTER TABLE f02.medicamento
  ADD CONSTRAINT medicamento_concentracion_check CHECK (char_length(btrim(concentracion)) <= 80),
  ADD CONSTRAINT medicamento_presentacion_check CHECK (char_length(btrim(presentacion)) <= 120);

ALTER TABLE f02.medicamento
  ADD COLUMN IF NOT EXISTS origen_importacion_id uuid REFERENCES f02.importacion(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS desactivado_por uuid REFERENCES f01.usuario(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS desactivado_at timestamptz,
  ADD COLUMN IF NOT EXISTS desactivado_motivo text
    CHECK (desactivado_motivo IS NULL OR char_length(btrim(desactivado_motivo)) BETWEEN 5 AND 500);

ALTER TABLE f02.medicamento DROP CONSTRAINT IF EXISTS medicamento_desactivacion_coherente;
ALTER TABLE f02.medicamento
  ADD CONSTRAINT medicamento_desactivacion_coherente CHECK (
    (estado = 'ACTIVO' AND desactivado_at IS NULL AND desactivado_por IS NULL AND desactivado_motivo IS NULL) OR
    (estado = 'INACTIVO' AND (desactivado_at IS NOT NULL OR (desactivado_por IS NULL AND desactivado_motivo IS NULL)))
  );

CREATE INDEX IF NOT EXISTS medicamento_origen_importacion_idx
  ON f02.medicamento(origen_importacion_id)
  WHERE origen_importacion_id IS NOT NULL;

GRANT SELECT (principio_activo, origen_importacion_id, desactivado_at)
  ON f02.medicamento TO f01_runtime;

-- ---------------------------------------------------------------------------
-- 2) Auditoría inmutable de desactivación de productos de catálogo.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS f02.medicamento_estado_auditoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  medicamento_id uuid NOT NULL REFERENCES f02.medicamento(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES f01.usuario(id) ON DELETE RESTRICT,
  accion text NOT NULL CHECK (accion IN ('DESACTIVAR')),
  estado_anterior text NOT NULL CHECK (estado_anterior IN ('ACTIVO', 'INACTIVO')),
  estado_nuevo text NOT NULL CHECK (estado_nuevo IN ('INACTIVO')),
  motivo text NOT NULL CHECK (char_length(btrim(motivo)) BETWEEN 5 AND 500),
  correlation_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS medicamento_estado_auditoria_med_idx
  ON f02.medicamento_estado_auditoria(medicamento_id, occurred_at DESC);

REVOKE ALL ON f02.medicamento_estado_auditoria FROM PUBLIC;
ALTER TABLE f02.medicamento_estado_auditoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE f02.medicamento_estado_auditoria FORCE ROW LEVEL SECURITY;

GRANT SELECT (id, medicamento_id, actor_id, accion, estado_anterior, estado_nuevo, motivo, occurred_at)
  ON f02.medicamento_estado_auditoria TO f01_runtime;
CREATE POLICY f02_medicamento_auditoria_revisor ON f02.medicamento_estado_auditoria
  FOR SELECT TO f01_runtime
  USING (f02.can_review_catalog(NULL));

-- ---------------------------------------------------------------------------
-- 3) Importaciones: modo DIRECTA, clave de idempotencia y conteos de resultado.
-- ---------------------------------------------------------------------------
ALTER TABLE f02.importacion
  ADD COLUMN IF NOT EXISTS modo text NOT NULL DEFAULT 'CONCILIACION'
    CHECK (modo IN ('CONCILIACION', 'DIRECTA')),
  ADD COLUMN IF NOT EXISTS idempotency_key text
    CHECK (idempotency_key IS NULL OR char_length(btrim(idempotency_key)) BETWEEN 16 AND 200),
  ADD COLUMN IF NOT EXISTS agregados_count integer NOT NULL DEFAULT 0 CHECK (agregados_count >= 0),
  ADD COLUMN IF NOT EXISTS actualizados_count integer NOT NULL DEFAULT 0 CHECK (actualizados_count >= 0),
  ADD COLUMN IF NOT EXISTS sin_cambios_count integer NOT NULL DEFAULT 0 CHECK (sin_cambios_count >= 0),
  ADD COLUMN IF NOT EXISTS excluidas_count integer NOT NULL DEFAULT 0 CHECK (excluidas_count >= 0),
  ADD COLUMN IF NOT EXISTS conflictos_reserva_count integer NOT NULL DEFAULT 0 CHECK (conflictos_reserva_count >= 0),
  ADD COLUMN IF NOT EXISTS nuevos_catalogo_count integer NOT NULL DEFAULT 0 CHECK (nuevos_catalogo_count >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS importacion_idempotency_unica_idx
  ON f02.importacion(farmacia_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

GRANT INSERT (modo, idempotency_key, agregados_count, actualizados_count, sin_cambios_count,
  excluidas_count, conflictos_reserva_count, nuevos_catalogo_count)
  ON f02.importacion TO f01_runtime;
GRANT UPDATE (agregados_count, actualizados_count, sin_cambios_count,
  excluidas_count, conflictos_reserva_count, nuevos_catalogo_count)
  ON f02.importacion TO f01_runtime;

ALTER TABLE f02.importacion_fila DROP CONSTRAINT IF EXISTS importacion_fila_error_code_check;
ALTER TABLE f02.importacion_fila ADD CONSTRAINT importacion_fila_error_code_check
  CHECK (error_code IN (
    'REFERENCIA_NO_CONCILIADA', 'REFERENCIA_AMBIGUA', 'REFERENCIA_INVALIDA',
    'FILA_DUPLICADA', 'VALOR_INVALIDO', 'FARMACIA_AJENA',
    'CONFLICTO_RESERVA', 'PRODUCTO_DESACTIVADO'
  ));

ALTER TABLE f02.importacion_incidencia DROP CONSTRAINT IF EXISTS importacion_incidencia_campo_destino_check;
ALTER TABLE f02.importacion_incidencia ADD CONSTRAINT importacion_incidencia_campo_destino_check
  CHECK (campo_destino IN (
    'nombre', 'concentracion', 'presentacion', 'clasificacion', 'precioReferencial',
    'cantidadFisica', 'farmaciaId', 'codigo', 'laboratorio', 'marca',
    'formaFarmaceutica', 'principioActivo', 'unidadesPorEnvase', 'moneda'
  ));

ALTER TABLE f02.importacion_incidencia DROP CONSTRAINT IF EXISTS importacion_incidencia_codigo_check;
ALTER TABLE f02.importacion_incidencia ADD CONSTRAINT importacion_incidencia_codigo_check
  CHECK (codigo IN (
    'PRECIO_REQUERIDO', 'PRECIO_INVALIDO', 'CANTIDAD_REQUERIDA', 'CANTIDAD_INVALIDA',
    'REFERENCIA_NO_CONCILIADA', 'REFERENCIA_AMBIGUA', 'REFERENCIA_INVALIDA',
    'FILA_DUPLICADA', 'FARMACIA_AJENA', 'CONFLICTO_RESERVA', 'PRODUCTO_DESACTIVADO'
  ));

-- ---------------------------------------------------------------------------
-- 4) Autorización en BD para importación directa (D-02):
--    DUENO entra siempre; ADMINISTRADOR y TRABAJADOR solo con delegación ACTIVA 'inventory.import.confirm'.
-- ---------------------------------------------------------------------------
GRANT USAGE, CREATE ON SCHEMA f02 TO f01_policy_owner;

CREATE OR REPLACE FUNCTION f02.is_active_pharmacy_owner(scope_id uuid)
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
        AND m.rol = 'DUENO'
    );
$policy$;

CREATE OR REPLACE FUNCTION f02.can_direct_import(scope_id uuid)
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
            m.rol IN ('ADMINISTRADOR', 'TRABAJADOR')
            AND EXISTS (
              SELECT 1 FROM f01.delegacion AS d
              WHERE d.membresia_id = m.id AND d.farmacia_id = scope_id
                AND d.capacidad = 'inventory.import.confirm' AND d.estado = 'ACTIVA'
            )
          )
        )
    );
$policy$;

REVOKE ALL ON FUNCTION f02.is_active_pharmacy_owner(uuid), f02.can_direct_import(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f02.is_active_pharmacy_owner(uuid) TO f01_runtime;
GRANT EXECUTE ON FUNCTION f02.can_direct_import(uuid) TO f01_runtime, f022_catalog;
ALTER FUNCTION f02.is_active_pharmacy_owner(uuid) OWNER TO f01_policy_owner;
ALTER FUNCTION f02.can_direct_import(uuid) OWNER TO f01_policy_owner;
REVOKE CREATE ON SCHEMA f02 FROM f01_policy_owner;

-- Políticas RLS acotadas sobre f02.inventario y f02.movimiento:
--   - f02.inventario: solo DUENO activo o quien posea además inventory.read / inventory.write según operación.
--   - f02.movimiento: solo inserciones cuyo motivo corresponda a una importación modo='DIRECTA' del mismo actor y farmacia.
CREATE POLICY inventario_lectura_directa ON f02.inventario FOR SELECT TO f01_runtime
  USING (
    f02.is_active_pharmacy_owner(farmacia_id)
    OR (f02.can_direct_import(farmacia_id) AND f02.can_inventory_action(farmacia_id, 'inventory.read'))
  );
CREATE POLICY inventario_alta_directa ON f02.inventario FOR INSERT TO f01_runtime
  WITH CHECK (
    f02.is_active_pharmacy_owner(farmacia_id)
    OR (f02.can_direct_import(farmacia_id) AND f02.can_inventory_action(farmacia_id, 'inventory.write'))
  );
CREATE POLICY inventario_cambio_directo ON f02.inventario FOR UPDATE TO f01_runtime
  USING (
    f02.is_active_pharmacy_owner(farmacia_id)
    OR (f02.can_direct_import(farmacia_id) AND f02.can_inventory_action(farmacia_id, 'inventory.write'))
  )
  WITH CHECK (
    f02.is_active_pharmacy_owner(farmacia_id)
    OR (f02.can_direct_import(farmacia_id) AND f02.can_inventory_action(farmacia_id, 'inventory.write'))
  );

CREATE POLICY movimiento_alta_directa ON f02.movimiento FOR INSERT TO f01_runtime
  WITH CHECK (
    actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
    AND motivo ~ '^Importación directa [0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1 FROM f02.importacion i
      WHERE i.id = substring(motivo FROM 21)::uuid
        AND i.farmacia_id = movimiento.farmacia_id
        AND i.actor_usuario_id = movimiento.actor_usuario_id
        AND i.modo = 'DIRECTA'
    )
  );

CREATE POLICY importacion_lectura_directa ON f02.importacion FOR SELECT TO f01_runtime
  USING (
    modo = 'DIRECTA'
    AND actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
  );
CREATE POLICY importacion_alta_directa ON f02.importacion FOR INSERT TO f01_runtime
  WITH CHECK (
    modo = 'DIRECTA'
    AND actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
  );
CREATE POLICY importacion_cambio_directo ON f02.importacion FOR UPDATE TO f01_runtime
  USING (
    modo = 'DIRECTA'
    AND estado = 'VISTA_PREVIA'
    AND actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
  )
  WITH CHECK (
    modo = 'DIRECTA'
    AND estado IN ('CONFIRMADA', 'RECHAZADA', 'EXPIRADA')
    AND actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
  );

CREATE POLICY importacion_fila_lectura_directa ON f02.importacion_fila FOR SELECT TO f01_runtime
  USING (
    actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
    AND EXISTS (SELECT 1 FROM f02.importacion i WHERE i.id = importacion_id AND i.modo = 'DIRECTA')
  );
CREATE POLICY importacion_fila_alta_directa ON f02.importacion_fila FOR INSERT TO f01_runtime
  WITH CHECK (
    actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
    AND EXISTS (SELECT 1 FROM f02.importacion i WHERE i.id = importacion_id AND i.modo = 'DIRECTA')
  );

CREATE POLICY importacion_incidencia_lectura_directa ON f02.importacion_incidencia FOR SELECT TO f01_runtime
  USING (
    actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
    AND EXISTS (SELECT 1 FROM f02.importacion i WHERE i.id = importacion_id AND i.modo = 'DIRECTA')
  );
CREATE POLICY importacion_incidencia_alta_directa ON f02.importacion_incidencia FOR INSERT TO f01_runtime
  WITH CHECK (
    actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
    AND EXISTS (SELECT 1 FROM f02.importacion i WHERE i.id = importacion_id AND i.modo = 'DIRECTA')
  );

CREATE POLICY perfil_importacion_lectura_directa ON f02.perfil_importacion FOR SELECT TO f01_runtime
  USING (f02.can_direct_import(farmacia_id));
CREATE POLICY perfil_importacion_alta_directa ON f02.perfil_importacion FOR INSERT TO f01_runtime
  WITH CHECK (
    actor_usuario_id = NULLIF(current_setting('app.actor_user_id', true), '')::uuid
    AND f02.can_direct_import(farmacia_id)
  );
CREATE POLICY perfil_importacion_cambio_directo ON f02.perfil_importacion FOR UPDATE TO f01_runtime
  USING (f02.can_direct_import(farmacia_id))
  WITH CHECK (f02.can_direct_import(farmacia_id));

-- ---------------------------------------------------------------------------
-- 5) Funciones SECURITY DEFINER bajo f022_catalog (NOLOGIN NOSUPERUSER NOBYPASSRLS).
--    Nunca accede a f02.inventario ni f02.movimiento (precios y stock quedan aislados).
-- ---------------------------------------------------------------------------
GRANT USAGE, CREATE ON SCHEMA f02 TO f022_catalog;
GRANT EXECUTE ON FUNCTION f02.can_direct_import(uuid) TO f022_catalog;
GRANT EXECUTE ON FUNCTION f02.catalog_actor(), f02.can_review_catalog(uuid) TO f022_catalog;

GRANT UPDATE (principio_activo, estado, desactivado_por, desactivado_at, desactivado_motivo)
  ON f02.medicamento TO f022_catalog;
GRANT SELECT, INSERT ON f02.medicamento_estado_auditoria TO f022_catalog;
CREATE POLICY f022_medicamento_auditoria_exec ON f02.medicamento_estado_auditoria
  FOR ALL TO f022_catalog USING (true) WITH CHECK (true);

GRANT SELECT (actor_usuario_id, estado, modo, created_at, confirmed_at,
  agregados_count, actualizados_count, sin_cambios_count, excluidas_count,
  conflictos_reserva_count, nuevos_catalogo_count)
  ON f02.importacion TO f022_catalog;
CREATE POLICY f022_importacion_directa_propia ON f02.importacion
  FOR SELECT TO f022_catalog
  USING (f02.can_direct_import(farmacia_id));
CREATE POLICY f022_importacion_admin_lectura ON f02.importacion
  FOR SELECT TO f022_catalog
  USING (f02.can_review_catalog(farmacia_id));

GRANT SELECT (id, nombre_publico) ON f01.farmacia_referencia TO f022_catalog;
GRANT SELECT (alias_canonico) ON f01.usuario TO f022_catalog;
GRANT SELECT (usuario_id, nombre) ON f01.perfil_usuario TO f022_catalog;
CREATE POLICY f022_perfil_usuario_admin ON f01.perfil_usuario
  FOR SELECT TO f022_catalog
  USING (f02.can_review_catalog(NULL));

-- 5a) Alta/vinculación de catálogo durante carga directa (máx. 1000 nuevos/lote, nunca reactiva INACTIVO).
CREATE FUNCTION f02.resolve_direct_import_catalog(p_farmacia uuid, p_importacion uuid, p_items jsonb)
RETURNS TABLE (
  posicion integer,
  medicamento_id uuid,
  accion text
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01, f02
AS $function$
#variable_conflict use_column
DECLARE
  v_actor uuid := f02.catalog_actor();
  v_item jsonb;
  v_pos integer := 0;
  v_creados integer := 0;
  v_med f02.medicamento%ROWTYPE;
  v_new_id uuid;
  n text; pa text; c text; pr text; fo text; cl text; la text; ma text;
BEGIN
  IF v_actor IS NULL OR NOT f02.can_direct_import(p_farmacia) THEN
    RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501';
  END IF;
  IF p_importacion IS NULL OR NOT EXISTS (
    SELECT 1 FROM f02.importacion i
    WHERE i.id = p_importacion AND i.farmacia_id = p_farmacia
      AND i.actor_usuario_id = v_actor AND i.modo = 'DIRECTA'
  ) THEN
    RAISE EXCEPTION 'Importación no visible' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'Lote inválido' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_pos := v_pos + 1;
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Elemento de catálogo inválido' USING ERRCODE = '22023';
    END IF;
    n  := btrim(regexp_replace(lower(coalesce(v_item->>'nombre', '')), '\s+', ' ', 'g'));
    pa := btrim(regexp_replace(lower(coalesce(v_item->>'principio_activo', '')), '\s+', ' ', 'g'));
    c  := btrim(regexp_replace(lower(coalesce(v_item->>'concentracion', '')), '\s+', ' ', 'g'));
    pr := btrim(regexp_replace(lower(coalesce(v_item->>'presentacion', '')), '\s+', ' ', 'g'));
    fo := translate(btrim(regexp_replace(lower(coalesce(v_item->>'forma', '')), '\s+', ' ', 'g')), 'áéíóúü', 'aeiouu');
    cl := btrim(regexp_replace(lower(coalesce(v_item->>'clasificacion', '')), '\s+', ' ', 'g'));
    la := btrim(regexp_replace(lower(coalesce(v_item->>'laboratorio', '')), '\s+', ' ', 'g'));
    ma := btrim(regexp_replace(lower(coalesce(v_item->>'marca', '')), '\s+', ' ', 'g'));
    IF cl = '' THEN cl := 'no especificada'; END IF;

    IF char_length(n) NOT BETWEEN 1 AND 160 OR char_length(c) > 80 OR char_length(pr) > 120
       OR char_length(cl) NOT BETWEEN 1 AND 120 OR char_length(la) > 120 OR char_length(ma) > 120
       OR fo NOT IN ('', 'tableta', 'capsula', 'jarabe', 'suspension', 'solucion', 'gotas', 'crema',
                     'gel', 'unguento', 'inyectable', 'supositorio', 'ovulo', 'sobre', 'parche',
                     'spray', 'inhalador')
       OR (pa <> '' AND char_length(pa) > 160) THEN
      RAISE EXCEPTION 'Atributo de catálogo no válido en posición %', v_pos USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_med FROM f02.medicamento m
      WHERE m.nombre = n AND m.concentracion = c AND m.presentacion = pr
        AND m.forma_farmaceutica = fo AND m.clasificacion = cl
        AND m.laboratorio = la AND m.marca = ma
      FOR UPDATE;

    IF FOUND THEN
      IF v_med.estado = 'INACTIVO' THEN
        posicion := v_pos; medicamento_id := v_med.id; accion := 'DESACTIVADO';
        RETURN NEXT;
        CONTINUE;
      END IF;
      IF v_med.principio_activo IS NULL AND pa <> '' AND char_length(pa) >= 2 THEN
        UPDATE f02.medicamento SET principio_activo = pa WHERE id = v_med.id AND principio_activo IS NULL;
        posicion := v_pos; medicamento_id := v_med.id; accion := 'COMPLETADO';
        RETURN NEXT;
        CONTINUE;
      END IF;
      posicion := v_pos; medicamento_id := v_med.id; accion := 'EXISTENTE';
      RETURN NEXT;
      CONTINUE;
    END IF;

    v_creados := v_creados + 1;
    IF v_creados > 1000 THEN
      RAISE EXCEPTION 'El lote supera el máximo de 1000 productos nuevos por importación' USING ERRCODE = '22023';
    END IF;

    v_new_id := NULL;
    INSERT INTO f02.medicamento(nombre, principio_activo, concentracion, presentacion, forma_farmaceutica,
        clasificacion, laboratorio, marca, estado, origen_importacion_id)
      VALUES (n, CASE WHEN char_length(pa) >= 2 THEN pa ELSE NULL END, c, pr, fo, cl, la, ma, 'ACTIVO', p_importacion)
      ON CONFLICT ON CONSTRAINT medicamento_identidad_unica DO NOTHING
      RETURNING id INTO v_new_id;

    IF v_new_id IS NOT NULL THEN
      posicion := v_pos; medicamento_id := v_new_id;
      accion := CASE WHEN char_length(pa) >= 2 THEN 'CREADO' ELSE 'CREADO_POR_COMPLETAR' END;
      RETURN NEXT;
      CONTINUE;
    END IF;

    SELECT * INTO v_med FROM f02.medicamento m
      WHERE m.nombre = n AND m.concentracion = c AND m.presentacion = pr
        AND m.forma_farmaceutica = fo AND m.clasificacion = cl
        AND m.laboratorio = la AND m.marca = ma
      FOR UPDATE;
    v_creados := v_creados - 1;
    IF v_med.estado = 'INACTIVO' THEN
      posicion := v_pos; medicamento_id := v_med.id; accion := 'DESACTIVADO';
    ELSIF v_med.principio_activo IS NULL AND pa <> '' AND char_length(pa) >= 2 THEN
      UPDATE f02.medicamento SET principio_activo = pa WHERE id = v_med.id AND principio_activo IS NULL;
      posicion := v_pos; medicamento_id := v_med.id; accion := 'COMPLETADO';
    ELSE
      posicion := v_pos; medicamento_id := v_med.id; accion := 'EXISTENTE';
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$function$;

-- 5b) Listado de importaciones para el panel del administrador (sin precios ni stock).
CREATE FUNCTION f02.list_admin_imports(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_farmacia_id uuid DEFAULT NULL)
RETURNS TABLE (
  importacion_id uuid,
  farmacia_id uuid,
  farmacia_nombre text,
  usuario_id uuid,
  usuario_etiqueta text,
  modo text,
  estado text,
  created_at timestamptz,
  confirmed_at timestamptz,
  agregados_count integer,
  actualizados_count integer,
  sin_cambios_count integer,
  excluidas_count integer,
  conflictos_reserva_count integer,
  nuevos_catalogo_count integer,
  productos_nuevos jsonb
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01, f02
AS $function$
BEGIN
  IF f02.catalog_actor() IS NULL OR NOT f02.can_review_catalog(NULL) THEN
    RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset < 0 THEN
    RAISE EXCEPTION 'Paginación inválida' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    i.id,
    i.farmacia_id,
    f.nombre_publico,
    i.actor_usuario_id,
    coalesce(nullif(btrim(p.nombre), ''), u.alias_canonico, 'Usuario de farmacia'),
    i.modo,
    i.estado,
    i.created_at,
    i.confirmed_at,
    i.agregados_count,
    i.actualizados_count,
    i.sin_cambios_count,
    i.excluidas_count,
    i.conflictos_reserva_count,
    i.nuevos_catalogo_count,
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id,
        'nombre', m.nombre,
        'principioActivo', m.principio_activo,
        'concentracion', m.concentracion,
        'presentacion', m.presentacion,
        'formaFarmaceutica', m.forma_farmaceutica,
        'clasificacion', m.clasificacion,
        'laboratorio', m.laboratorio,
        'marca', m.marca,
        'estado', m.estado,
        'porCompletar', (m.principio_activo IS NULL)
      ) ORDER BY m.nombre, m.concentracion, m.presentacion, m.id)
      FROM f02.medicamento m
      WHERE m.origen_importacion_id = i.id
    ), '[]'::jsonb)
  FROM f02.importacion i
  JOIN f01.farmacia_referencia f ON f.id = i.farmacia_id
  JOIN f01.usuario u ON u.id = i.actor_usuario_id
  LEFT JOIN f01.perfil_usuario p ON p.usuario_id = i.actor_usuario_id
  WHERE f02.can_review_catalog(i.farmacia_id)
    AND (p_farmacia_id IS NULL OR i.farmacia_id = p_farmacia_id)
    AND i.estado = 'CONFIRMADA'
  ORDER BY coalesce(i.confirmed_at, i.created_at) DESC, i.id
  LIMIT p_limit OFFSET p_offset;
END;
$function$;

-- 5c) Desactivación auditada de un producto erróneo del catálogo (no se reactiva al reimportar).
CREATE FUNCTION f02.deactivate_catalog_product(p_medicamento_id uuid, p_motivo text, p_correlation uuid)
RETURNS TABLE (medicamento_id uuid, estado text, ya_desactivado boolean, desactivado_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01, f02
AS $function$
#variable_conflict use_column
DECLARE
  v_actor uuid := f02.catalog_actor();
  v_med f02.medicamento%ROWTYPE;
  v_at timestamptz;
BEGIN
  IF v_actor IS NULL OR NOT f02.can_review_catalog(NULL) THEN
    RAISE EXCEPTION 'Permiso insuficiente' USING ERRCODE = '42501';
  END IF;
  IF p_medicamento_id IS NULL OR p_correlation IS NULL OR p_motivo IS NULL
     OR char_length(btrim(p_motivo)) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Motivo inválido (5 a 500 caracteres)' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_med FROM f02.medicamento m WHERE m.id = p_medicamento_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado' USING ERRCODE = '22023';
  END IF;
  IF v_med.estado = 'INACTIVO' THEN
    medicamento_id := v_med.id; estado := v_med.estado;
    ya_desactivado := true; desactivado_at := v_med.desactivado_at;
    RETURN NEXT;
    RETURN;
  END IF;

  v_at := now();
  UPDATE f02.medicamento m
    SET estado = 'INACTIVO', desactivado_por = v_actor, desactivado_at = v_at, desactivado_motivo = btrim(p_motivo)
    WHERE m.id = p_medicamento_id;

  INSERT INTO f02.medicamento_estado_auditoria(medicamento_id, actor_id, accion, estado_anterior, estado_nuevo, motivo, correlation_id, occurred_at)
    VALUES (p_medicamento_id, v_actor, 'DESACTIVAR', 'ACTIVO', 'INACTIVO', btrim(p_motivo), p_correlation, v_at);

  medicamento_id := p_medicamento_id; estado := 'INACTIVO'; ya_desactivado := false; desactivado_at := v_at;
  RETURN NEXT;
END;
$function$;

ALTER FUNCTION f02.resolve_direct_import_catalog(uuid, uuid, jsonb) OWNER TO f022_catalog;
ALTER FUNCTION f02.list_admin_imports(integer, integer, uuid) OWNER TO f022_catalog;
ALTER FUNCTION f02.deactivate_catalog_product(uuid, text, uuid) OWNER TO f022_catalog;

REVOKE ALL ON FUNCTION f02.resolve_direct_import_catalog(uuid, uuid, jsonb),
  f02.list_admin_imports(integer, integer, uuid),
  f02.deactivate_catalog_product(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f02.resolve_direct_import_catalog(uuid, uuid, jsonb),
  f02.list_admin_imports(integer, integer, uuid),
  f02.deactivate_catalog_product(uuid, text, uuid) TO f01_runtime;

REVOKE CREATE ON SCHEMA f02 FROM f022_catalog;
