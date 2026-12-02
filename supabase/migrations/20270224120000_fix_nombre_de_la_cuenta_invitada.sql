-- El nombre de la cuenta invitada (decisión de Jose, 2026-12-02: visto bueno, va justo detrás de 20270223120000).
--
-- Una cuenta que nace de una invitación sin cuenta previa la crea `inviteUserByEmail` sin nombre en los metadatos, y
-- `handle_new_user` le pone en `usuarios.nombre_completo` lo que va delante de la arroba del email. Al aceptar, el
-- nombre tecleado se guardaba solo en los metadatos de Auth: las pantallas, que leen `usuarios`, enseñaban el trozo del
-- email, y la firma de una autorización, que compara el nombre tecleado con `usuarios`, no admitía el nombre real.
-- Medido en producción el 2026-12-02 (solo lectura): 7 cuentas con el trozo del email; 6 con el nombre en los metadatos
-- (3 profes y 3 tutoras legales) y 1 sin metadatos ni rol (una cuenta provisional que nunca se completó).
-- La app ya escribe el nombre en `usuarios` al aceptar (accept-invitation.ts, este PR). Esto corrige las que ya están.
--
-- 1. privado.corregir_nombre_cuenta_invitada(): pone en `usuarios.nombre_completo` el nombre de los metadatos de Auth,
--    solo donde el nombre es exactamente lo de delante de la arroba del email y los metadatos traen un nombre de al
--    menos 2 caracteres y distinto. Una cuenta sin nombre en los metadatos se queda como está: no se inventa ninguno.
--    Una cuenta purgada no entra (su email es `borrado+…` y su nombre `[borrado]`). Cerrada a todas las sesiones y a
--    service_role: la llama esta migración, y los tests como postgres. El cambio queda en audit_log con su actor.
-- 2. La llamada. En una base sin esas cuentas, como la del CI, no cambia nada.

-- ============================================================================ guarda previa
DO $guarda$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20270222120000') THEN
    RAISE EXCEPTION 'falta la migración 20270222120000';
  END IF;
  IF to_regprocedure('privado.corregir_nombre_cuenta_invitada()') IS NOT NULL THEN
    RAISE EXCEPTION 'privado.corregir_nombre_cuenta_invitada ya existe';
  END IF;
  IF NOT has_table_privilege('postgres', 'auth.users', 'SELECT') THEN
    RAISE EXCEPTION 'postgres no lee auth.users';
  END IF;
END
$guarda$;

-- ============================================================================ 1 · la función
CREATE FUNCTION privado.corregir_nombre_cuenta_invitada()
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
  v_n integer;
BEGIN
  PERFORM set_config('app.audit_actor', 'system:corregir_nombre_cuenta_invitada', true);
  UPDATE public.usuarios u
     SET nombre_completo = btrim(a.raw_user_meta_data ->> 'nombre_completo')
    FROM auth.users a
   WHERE a.id = u.id
     AND u.nombre_completo = split_part(a.email, '@', 1)
     AND char_length(btrim(coalesce(a.raw_user_meta_data ->> 'nombre_completo', ''))) >= 2
     AND btrim(a.raw_user_meta_data ->> 'nombre_completo') <> u.nombre_completo
     AND a.email NOT LIKE 'borrado+%';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('app.audit_actor', '', true);
  RETURN v_n;
END
$function$;

REVOKE ALL ON FUNCTION privado.corregir_nombre_cuenta_invitada() FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION privado.corregir_nombre_cuenta_invitada() IS
  'Pone en usuarios el nombre de los metadatos de Auth donde handle_new_user dejó lo de delante de la arroba del email. '
  'Sin nombre en los metadatos, no toca la fila. Solo postgres (20270224120000).';

-- ============================================================================ 2 · la llamada
DO $paso2$
DECLARE
  v_corregidas integer;
  v_sin_nombre integer;
BEGIN
  v_corregidas := privado.corregir_nombre_cuenta_invitada();
  SELECT count(*) INTO v_sin_nombre
    FROM public.usuarios u JOIN auth.users a ON a.id = u.id
   WHERE u.nombre_completo = split_part(a.email, '@', 1)
     AND a.email NOT LIKE 'borrado+%';
  RAISE NOTICE 'cuentas corregidas: %; con el trozo del email y sin nombre en los metadatos (se quedan): %',
    v_corregidas, v_sin_nombre;
END
$paso2$;

-- ============================================================================ guarda posterior
DO $salida$
DECLARE
  v_md5 text;
  v_quedan integer;
BEGIN
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5
    FROM pg_proc p
   WHERE p.proname = 'corregir_nombre_cuenta_invitada' AND p.pronamespace = 'privado'::regnamespace;
  IF v_md5 IS DISTINCT FROM '18917e5ee6996953888713eaf5baff17' THEN
    RAISE EXCEPTION 'privado.corregir_nombre_cuenta_invitada no es la del fichero: %', coalesce(v_md5, 'falta');
  END IF;
  IF has_function_privilege('authenticated', 'privado.corregir_nombre_cuenta_invitada()', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.corregir_nombre_cuenta_invitada()', 'EXECUTE')
     OR has_function_privilege('anon', 'privado.corregir_nombre_cuenta_invitada()', 'EXECUTE') THEN
    RAISE EXCEPTION 'privado.corregir_nombre_cuenta_invitada no está cerrada';
  END IF;
  -- Ninguna cuenta con nombre en los metadatos sigue con el trozo del email. En la base del CI es 0 por construcción:
  -- lo que lo mide con filas es nombre-cuenta-invitada.rls.test.ts.
  SELECT count(*) INTO v_quedan
    FROM public.usuarios u JOIN auth.users a ON a.id = u.id
   WHERE u.nombre_completo = split_part(a.email, '@', 1)
     AND char_length(btrim(coalesce(a.raw_user_meta_data ->> 'nombre_completo', ''))) >= 2
     AND btrim(a.raw_user_meta_data ->> 'nombre_completo') <> u.nombre_completo
     AND a.email NOT LIKE 'borrado+%';
  IF v_quedan <> 0 THEN
    RAISE EXCEPTION 'quedan % cuentas con el trozo del email y nombre en los metadatos', v_quedan;
  END IF;
END
$salida$;
