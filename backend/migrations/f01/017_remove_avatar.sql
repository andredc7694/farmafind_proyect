-- F01.3 (spec 027, T00x): eliminar por completo el avatar del perfil (decisión de Andre, 2026-11-28).
-- Reemplaza la parte del avatar de F011-FR-013 (spec 014). Sin CASCADE: cada dependencia se trata de forma explícita.
-- Dependencias encontradas (catálogo real): columna f01.perfil_usuario.avatar_preset, su CHECK
-- perfil_usuario_avatar_preset_check, el permiso UPDATE por columna de f01_runtime, f01.get_own_profile()
-- (la devuelve en RETURNS TABLE) y f01.update_own_profile(jsonb) (la escribe y acepta la clave avatarPreset).
-- Ninguna vista, índice, disparador, regla ni política RLS la usa. No cambia ninguna política ni otro permiso.
-- Se ejecuta dentro de la transacción del migrador F01: si una comprobación falla, no queda nada aplicado.

-- 0) Foto previa de lo que NO debe cambiar (se borra sola al confirmar la transacción).
CREATE TEMP TABLE f013_foto ON COMMIT DROP AS
SELECT 'antes'::text AS momento,
  (SELECT string_agg(format('%s.%s|%s|%s|%s|%s|%s', schemaname, tablename, policyname, permissive, cmd, roles::text,
          coalesce(qual, '') || '#' || coalesce(with_check, '')), E'\n' ORDER BY schemaname, tablename, policyname)
     FROM pg_policies) AS politicas,
  (SELECT string_agg(format('%s|%s|%s|%s|%s', p.oid::regprocedure, pg_get_userbyid(p.proowner), p.prosecdef,
          coalesce(array_to_string(p.proconfig, ';'), ''), coalesce(p.proacl::text, '')), E'\n' ORDER BY p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')) AS funciones,
  (SELECT string_agg(format('%s.%s|%s|%s', table_schema, table_name, grantee, privilege_type), E'\n'
          ORDER BY table_schema, table_name, grantee, privilege_type)
     FROM information_schema.table_privileges WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_schema NOT LIKE 'pg\_temp%') AS permisos_tabla,
  (SELECT string_agg(format('%s.%s.%s|%s|%s', table_schema, table_name, column_name, grantee, privilege_type), E'\n'
          ORDER BY table_schema, table_name, column_name, grantee, privilege_type)
     FROM information_schema.column_privileges
    WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_schema NOT LIKE 'pg\_temp%'
      AND NOT (table_schema = 'f01' AND table_name = 'perfil_usuario' AND column_name = 'avatar_preset')) AS permisos_columna,
  (SELECT format('%s|%s', relrowsecurity, relforcerowsecurity) FROM pg_class WHERE oid = 'f01.perfil_usuario'::regclass) AS rls;

-- 1) update_own_profile: misma firma y mismo tipo de retorno → CREATE OR REPLACE conserva dueño y permisos.
--    Ahora solo admite cinco claves; «avatarPreset» se rechaza como cualquier otra clave no editable.
CREATE OR REPLACE FUNCTION f01.update_own_profile(p_patch jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
DECLARE
  v_user uuid := f01.own_session_user();
  v_key text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' OR p_patch = '{}'::jsonb THEN
    RAISE EXCEPTION 'Entrada inválida' USING ERRCODE = '22023';
  END IF;
  FOR v_key IN SELECT jsonb_object_keys(p_patch) LOOP
    IF v_key NOT IN ('displayName', 'phone', 'theme', 'notifyReservations', 'notifySecurity') THEN
      RAISE EXCEPTION 'Campo no editable' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  INSERT INTO f01.perfil_usuario(usuario_id) VALUES (v_user) ON CONFLICT (usuario_id) DO NOTHING;
  UPDATE f01.perfil_usuario SET
    nombre = CASE WHEN p_patch ? 'displayName' THEN NULLIF(btrim(p_patch ->> 'displayName'), '') ELSE nombre END,
    telefono = CASE WHEN p_patch ? 'phone' THEN NULLIF(btrim(p_patch ->> 'phone'), '') ELSE telefono END,
    tema = CASE WHEN p_patch ? 'theme' THEN p_patch ->> 'theme' ELSE tema END,
    notif_reservas = CASE WHEN p_patch ? 'notifyReservations' THEN (p_patch ->> 'notifyReservations')::boolean ELSE notif_reservas END,
    notif_seguridad = CASE WHEN p_patch ? 'notifySecurity' THEN (p_patch ->> 'notifySecurity')::boolean ELSE notif_seguridad END,
    updated_at = now()
   WHERE usuario_id = v_user;
END;
$fn$;

-- 2) get_own_profile: cambia el RETURNS TABLE → DROP (RESTRICT) y CREATE con la misma seguridad, search_path y permisos
--    que tenía (REVOKE ALL de PUBLIC y EXECUTE solo para f01_auth, como en 016_profile.sql).
DROP FUNCTION f01.get_own_profile() RESTRICT;
CREATE FUNCTION f01.get_own_profile()
RETURNS TABLE(usuario_id uuid, nombre text, telefono text, tema text,
              notif_reservas boolean, notif_seguridad boolean, email text, email_verificado boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, f01
AS $fn$
DECLARE
  v_user uuid := f01.own_session_user();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT u.id, p.nombre, p.telefono, COALESCE(p.tema, 'SISTEMA'),
           COALESCE(p.notif_reservas, true), COALESCE(p.notif_seguridad, true),
           u.email_canonico, (u.email_canonico IS NOT NULL AND u.email_verificado_at IS NOT NULL)
      FROM f01.usuario u LEFT JOIN f01.perfil_usuario p ON p.usuario_id = u.id
     WHERE u.id = v_user;
END;
$fn$;
REVOKE ALL ON FUNCTION f01.get_own_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f01.get_own_profile() TO f01_auth;

-- 3) Permiso UPDATE por columna de f01_runtime, sin avatar_preset; los demás quedan exactamente iguales.
REVOKE UPDATE (avatar_preset) ON f01.perfil_usuario FROM f01_runtime;
GRANT UPDATE (nombre, telefono, tema, notif_reservas, notif_seguridad, updated_at) ON f01.perfil_usuario TO f01_runtime;

-- 4) CHECK y columna (RESTRICT: falla si quedara algún dependiente).
ALTER TABLE f01.perfil_usuario DROP CONSTRAINT perfil_usuario_avatar_preset_check;
ALTER TABLE f01.perfil_usuario DROP COLUMN avatar_preset RESTRICT;

-- 5) Comprobaciones posteriores (cualquier fallo revierte toda la migración).
INSERT INTO f013_foto
SELECT 'despues',
  (SELECT string_agg(format('%s.%s|%s|%s|%s|%s|%s', schemaname, tablename, policyname, permissive, cmd, roles::text,
          coalesce(qual, '') || '#' || coalesce(with_check, '')), E'\n' ORDER BY schemaname, tablename, policyname)
     FROM pg_policies),
  (SELECT string_agg(format('%s|%s|%s|%s|%s', p.oid::regprocedure, pg_get_userbyid(p.proowner), p.prosecdef,
          coalesce(array_to_string(p.proconfig, ';'), ''), coalesce(p.proacl::text, '')), E'\n' ORDER BY p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')),
  (SELECT string_agg(format('%s.%s|%s|%s', table_schema, table_name, grantee, privilege_type), E'\n'
          ORDER BY table_schema, table_name, grantee, privilege_type)
     FROM information_schema.table_privileges WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_schema NOT LIKE 'pg\_temp%'),
  (SELECT string_agg(format('%s.%s.%s|%s|%s', table_schema, table_name, column_name, grantee, privilege_type), E'\n'
          ORDER BY table_schema, table_name, column_name, grantee, privilege_type)
     FROM information_schema.column_privileges WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_schema NOT LIKE 'pg\_temp%'),
  (SELECT format('%s|%s', relrowsecurity, relforcerowsecurity) FROM pg_class WHERE oid = 'f01.perfil_usuario'::regclass);

DO $check$
DECLARE
  a f013_foto%ROWTYPE;
  d f013_foto%ROWTYPE;
  v_owner text;
BEGIN
  SELECT * INTO a FROM f013_foto WHERE momento = 'antes';
  SELECT * INTO d FROM f013_foto WHERE momento = 'despues';
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'f01.perfil_usuario'::regclass AND attname = 'avatar_preset' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'F013: la columna avatar_preset sigue existiendo';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'perfil_usuario_avatar_preset_check') THEN
    RAISE EXCEPTION 'F013: el CHECK del avatar sigue existiendo';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
                AND (p.prosrc ~* 'avatar' OR pg_get_function_result(p.oid) ~* 'avatar')) THEN
    RAISE EXCEPTION 'F013: queda una función que menciona el avatar';
  END IF;
  IF a.politicas IS DISTINCT FROM d.politicas THEN RAISE EXCEPTION 'F013: cambiaron las políticas RLS'; END IF;
  IF a.rls IS DISTINCT FROM d.rls THEN RAISE EXCEPTION 'F013: cambió RLS/FORCE de perfil_usuario'; END IF;
  -- Funciones: dueño, SECURITY DEFINER, search_path y permisos idénticos (incluidas las dos recreadas).
  IF a.funciones IS DISTINCT FROM d.funciones THEN RAISE EXCEPTION 'F013: cambió dueño, seguridad, search_path o permisos de alguna función'; END IF;
  IF a.permisos_tabla IS DISTINCT FROM d.permisos_tabla THEN RAISE EXCEPTION 'F013: cambiaron permisos de tabla'; END IF;
  IF a.permisos_columna IS DISTINCT FROM d.permisos_columna THEN RAISE EXCEPTION 'F013: cambiaron permisos de columna'; END IF;
  SELECT pg_get_userbyid(proowner) INTO v_owner FROM pg_proc WHERE oid = 'f01.update_own_profile(jsonb)'::regprocedure;
  IF v_owner IS DISTINCT FROM (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = 'f01.get_own_profile()'::regprocedure) THEN
    RAISE EXCEPTION 'F013: las funciones de perfil tienen dueños distintos';
  END IF;
END
$check$;
