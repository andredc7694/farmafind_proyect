-- F01.3 (spec 027): REVERSIÓN de backend/migrations/f01/017_remove_avatar.sql. NO es una migración: no está en
-- backend/migrations y solo se ejecuta a mano, con aprobación de Andre, en una base TEST marcada, como último recurso.
-- La vía preferida para la DEMO es restaurar la copia pg_dump previa (recupera además los valores de avatar).
-- Esta reversión devuelve el ESQUEMA a como estaba con 016 (columna, CHECK, permiso y funciones idénticas), pero los
-- valores de avatar quedan en NULL: se perdieron al aplicar 017. Requiere volver también el código a la versión con avatar.
-- Sin CASCADE. Si una comprobación falla, la transacción se revierte entera.
BEGIN;

ALTER TABLE f01.perfil_usuario ADD COLUMN avatar_preset smallint CHECK (avatar_preset IS NULL OR avatar_preset BETWEEN 1 AND 12);
GRANT UPDATE (avatar_preset) ON f01.perfil_usuario TO f01_runtime;

-- Funciones copiadas sin cambios de 016_profile.sql.
DROP FUNCTION f01.get_own_profile() RESTRICT;
CREATE FUNCTION f01.get_own_profile()
RETURNS TABLE(usuario_id uuid, nombre text, telefono text, avatar_preset smallint, tema text,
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
    SELECT u.id, p.nombre, p.telefono, p.avatar_preset, COALESCE(p.tema, 'SISTEMA'),
           COALESCE(p.notif_reservas, true), COALESCE(p.notif_seguridad, true),
           u.email_canonico, (u.email_canonico IS NOT NULL AND u.email_verificado_at IS NOT NULL)
      FROM f01.usuario u LEFT JOIN f01.perfil_usuario p ON p.usuario_id = u.id
     WHERE u.id = v_user;
END;
$fn$;

-- Solo estas seis claves; cualquier otra (roles, permisos, estado...) se rechaza.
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
    IF v_key NOT IN ('displayName', 'phone', 'avatarPreset', 'theme', 'notifyReservations', 'notifySecurity') THEN
      RAISE EXCEPTION 'Campo no editable' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  INSERT INTO f01.perfil_usuario(usuario_id) VALUES (v_user) ON CONFLICT (usuario_id) DO NOTHING;
  UPDATE f01.perfil_usuario SET
    nombre = CASE WHEN p_patch ? 'displayName' THEN NULLIF(btrim(p_patch ->> 'displayName'), '') ELSE nombre END,
    telefono = CASE WHEN p_patch ? 'phone' THEN NULLIF(btrim(p_patch ->> 'phone'), '') ELSE telefono END,
    avatar_preset = CASE WHEN p_patch ? 'avatarPreset' THEN (p_patch ->> 'avatarPreset')::smallint ELSE avatar_preset END,
    tema = CASE WHEN p_patch ? 'theme' THEN p_patch ->> 'theme' ELSE tema END,
    notif_reservas = CASE WHEN p_patch ? 'notifyReservations' THEN (p_patch ->> 'notifyReservations')::boolean ELSE notif_reservas END,
    notif_seguridad = CASE WHEN p_patch ? 'notifySecurity' THEN (p_patch ->> 'notifySecurity')::boolean ELSE notif_seguridad END,
    updated_at = now()
   WHERE usuario_id = v_user;
END;
$fn$;

REVOKE ALL ON FUNCTION f01.get_own_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION f01.get_own_profile() TO f01_auth;

DELETE FROM f01.schema_migrations WHERE filename = '017_remove_avatar.sql';

DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'perfil_usuario_avatar_preset_check') THEN
    RAISE EXCEPTION 'F013 reversión: falta el CHECK del avatar';
  END IF;
  IF pg_get_function_result('f01.get_own_profile()'::regprocedure) !~ 'avatar_preset' THEN
    RAISE EXCEPTION 'F013 reversión: get_own_profile no devuelve el avatar';
  END IF;
END
$check$;

COMMIT;
