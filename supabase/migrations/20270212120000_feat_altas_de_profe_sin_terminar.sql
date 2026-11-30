-- =============================================================================
-- Las altas de profe que no terminaron, para Dirección (docs/specs/fallos-leidos-c/).
-- -----------------------------------------------------------------------------
-- Dos lecturas, SECURITY DEFINER porque miran auth.users, que no se lee con la sesión:
--
--   cuentas_a_medias(centro): por cada invitación de profe del centro sin aceptar ni rechazar, la cuenta
--     de Auth con ese email si es un alta que no terminó: confirmada, creada a partir de la invitación,
--     sin ninguna solicitud de olvido, sin usar nunca (no ha entrado, no es superusuario y no tiene
--     ningún rol que no venga de esta invitación: el único que puede tener es el de este centro, con el
--     rol de la invitación, vivo y posterior a ella), y que no puede entrar (bloqueada, o sin rol vivo
--     en este centro). Con la última versión no revocada de términos y de privacidad, para
--     saber si su aceptación ya está guardada. Se deriva al leer: no depende de nada escrito en el fallo.
--   personal_bloqueado(centro): las cuentas con rol de profe en el centro que están bloqueadas en Auth.
--   es_superusuario_cuenta(usuario): si esa cuenta es superusuario. Solo el servidor (service_role): la app no
--     lee platform_admins (ADR-0061), y el cinturón de borrar una cuenta a medias necesita saberlo de OTRA
--     cuenta, aparte de la regla (is_superadmin() solo contesta por quien llama).
--
-- Solo leen. Las dos primeras las llama Dirección del centro con su sesión (es_admin, dentro) o el servidor
-- (service_role); la tercera, solo el servidor.
-- anon no. Devuelven ids y versiones; nunca el email ni otra columna de auth.users.
-- =============================================================================

-- Guarda de entrada: los nombres son nuevos y lo que se lee está como se leyó.
DO $guarda$
DECLARE
  v_md5 text;
  v_n   int;
BEGIN
  IF to_regprocedure('public.cuentas_a_medias(uuid)') IS NOT NULL
     OR to_regprocedure('public.personal_bloqueado(uuid)') IS NOT NULL
     OR to_regprocedure('public.es_superusuario_cuenta(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'altas sin terminar: alguna de las tres funciones ya existe';
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.es_admin(uuid)');
  IF v_md5 IS DISTINCT FROM 'da96f192cef9402cf0618ea2cbd82902' THEN
    RAISE EXCEPTION 'altas sin terminar: es_admin no es la leída: %', v_md5;
  END IF;
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'consentimientos'
     AND column_name IN ('usuario_id', 'tipo', 'version', 'revocado_en', 'nino_id', 'aceptado_en');
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'altas sin terminar: consentimientos no tiene sus 6 columnas: %', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE (table_schema, table_name, column_name) IN (
     ('public', 'roles_usuario', 'usuario_id'), ('public', 'roles_usuario', 'centro_id'),
     ('public', 'roles_usuario', 'rol'), ('public', 'roles_usuario', 'deleted_at'),
     ('public', 'roles_usuario', 'created_at'), ('public', 'platform_admins', 'usuario_id'),
     ('auth', 'users', 'last_sign_in_at'));
  IF v_n <> 7 THEN
    RAISE EXCEPTION 'altas sin terminar: falta alguna columna de roles, superusuarios o entradas: %', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'olvido_solicitudes'
     AND column_name IN ('sujeto_tipo', 'sujeto_id');
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'altas sin terminar: olvido_solicitudes no tiene sujeto_tipo y sujeto_id: %', v_n;
  END IF;
END
$guarda$;

CREATE FUNCTION public.cuentas_a_medias(p_centro_id uuid)
 RETURNS TABLE (invitacion_id uuid, usuario_id uuid, bloqueada boolean,
                version_terminos text, version_privacidad text)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  IF NOT (COALESCE(auth.role(), '') = 'service_role' OR public.es_admin(p_centro_id)) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT i.id,
         u.id,
         COALESCE(u.banned_until > now(), false),
         (SELECT c.version FROM public.consentimientos c
           WHERE c.usuario_id = u.id AND c.tipo = 'terminos' AND c.nino_id IS NULL AND c.revocado_en IS NULL
           ORDER BY c.aceptado_en DESC LIMIT 1)::text,
         (SELECT c.version FROM public.consentimientos c
           WHERE c.usuario_id = u.id AND c.tipo = 'privacidad' AND c.nino_id IS NULL AND c.revocado_en IS NULL
           ORDER BY c.aceptado_en DESC LIMIT 1)::text
    FROM public.invitaciones i
    JOIN auth.users u ON lower(u.email) = lower(i.email) AND u.deleted_at IS NULL
   WHERE i.centro_id = p_centro_id
     AND i.rol_objetivo = 'profe'
     AND i.accepted_at IS NULL
     AND i.rejected_at IS NULL
     AND u.email_confirmed_at IS NOT NULL
     AND u.created_at >= i.created_at
     AND NOT EXISTS (SELECT 1 FROM public.olvido_solicitudes o
                      WHERE o.sujeto_tipo = 'usuario' AND o.sujeto_id = u.id)
     AND u.last_sign_in_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.usuario_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM public.roles_usuario r
                      WHERE r.usuario_id = u.id
                        AND NOT (r.centro_id = i.centro_id AND r.rol = i.rol_objetivo
                                 AND r.deleted_at IS NULL AND r.created_at >= i.created_at))
     AND (COALESCE(u.banned_until > now(), false)
          OR NOT EXISTS (SELECT 1 FROM public.roles_usuario r
                          WHERE r.usuario_id = u.id AND r.deleted_at IS NULL AND r.centro_id = p_centro_id));
END
$function$;

CREATE FUNCTION public.personal_bloqueado(p_centro_id uuid)
 RETURNS TABLE (usuario_id uuid)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  IF NOT (COALESCE(auth.role(), '') = 'service_role' OR public.es_admin(p_centro_id)) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT DISTINCT r.usuario_id
    FROM public.roles_usuario r
    JOIN auth.users u ON u.id = r.usuario_id
   WHERE r.centro_id = p_centro_id
     AND r.rol = 'profe'
     AND u.banned_until > now();
END
$function$;

CREATE FUNCTION public.es_superusuario_cuenta(p_usuario_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path = ''
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.platform_admins WHERE usuario_id = p_usuario_id);
$function$;

-- Nacen con EXECUTE para anon y authenticated (los privilegios por defecto de Supabase): se quitan
-- todos y se da solo a quien toca.
REVOKE ALL ON FUNCTION public.cuentas_a_medias(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.personal_bloqueado(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.es_superusuario_cuenta(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cuentas_a_medias(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.personal_bloqueado(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.es_superusuario_cuenta(uuid) TO service_role;

-- Guarda de salida: las tres funciones son las de este fichero y solo las ejecuta quien toca.
DO $guarda$
DECLARE
  v_md5 text;
BEGIN
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.cuentas_a_medias(uuid)');
  IF v_md5 IS DISTINCT FROM 'f4cb9740d35161c7f2561cfadb331037' THEN
    RAISE EXCEPTION 'cuentas_a_medias no quedó como este fichero: %', v_md5;
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.personal_bloqueado(uuid)');
  IF v_md5 IS DISTINCT FROM 'efb4534489d846f7d1442888a7b2d219' THEN
    RAISE EXCEPTION 'personal_bloqueado no quedó como este fichero: %', v_md5;
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.es_superusuario_cuenta(uuid)');
  IF v_md5 IS DISTINCT FROM 'ab9af7375fee0290a001f90a5a8ab52f' THEN
    RAISE EXCEPTION 'es_superusuario_cuenta no quedó como este fichero: %', v_md5;
  END IF;
  IF has_function_privilege('anon', 'public.es_superusuario_cuenta(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.es_superusuario_cuenta(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.es_superusuario_cuenta(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'es_superusuario_cuenta: la ejecuta alguien más que service_role, o service_role no';
  END IF;
  IF (SELECT provolatile FROM pg_proc WHERE oid = to_regprocedure('public.es_superusuario_cuenta(uuid)')) <> 's' THEN
    RAISE EXCEPTION 'es_superusuario_cuenta no es STABLE';
  END IF;
  IF has_function_privilege('anon', 'public.cuentas_a_medias(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.personal_bloqueado(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'altas sin terminar: anon puede ejecutar alguna de las dos';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.cuentas_a_medias(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.personal_bloqueado(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.cuentas_a_medias(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.personal_bloqueado(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'altas sin terminar: authenticated o service_role no pueden ejecutarlas';
  END IF;
  IF (SELECT provolatile FROM pg_proc WHERE oid = to_regprocedure('public.cuentas_a_medias(uuid)')) <> 's'
     OR (SELECT provolatile FROM pg_proc WHERE oid = to_regprocedure('public.personal_bloqueado(uuid)')) <> 's' THEN
    RAISE EXCEPTION 'altas sin terminar: alguna de las dos no es STABLE';
  END IF;
  RAISE NOTICE 'guarda de salida: cuentas_a_medias, personal_bloqueado y es_superusuario_cuenta en su sitio';
END
$guarda$;
