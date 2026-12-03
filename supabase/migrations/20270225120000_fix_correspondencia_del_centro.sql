-- La correspondencia Dirección↔familia es del centro (decisiones de Jose, 2026-12-02 y 2026-12-03).
--
-- Medido (m21, BD efímera del CI): tras baja_de_direccion, la directora sin rol seguía leyendo el hilo con la familia,
-- escribía y lo reabría, porque las policies de admin_familia miraban solo `admin_id = auth.uid()`; la Dirección viva
-- del centro no lo veía. Medido (m23): con un token emitido antes de la purga, la persona purgada leía su hilo con
-- Dirección y sus mensajes (`tutor_id = auth.uid()`, sin vínculo vivo). Sus propias filas dadas de baja
-- (roles_usuario 2, vinculos_familiares 1, profes_aulas 1) también, y eso NO es un defecto: nada ajeno (decisión del
-- 2026-12-03).
--
-- 1. Quién está en un hilo admin_familia: la Dirección viva del centro (`es_admin`: admin o directora con rol vivo, y
--    el superusuario) y la familia del hilo mientras sea tutora en el centro (`es_tutor_en_centro`: un vínculo vivo con
--    un niño vivo del centro, el criterio que ya pedía abrirlo). Lo mismo para leer el hilo, leer y escribir
--    mensajes, reabrirlo y anular un mensaje propio en sus 5 minutos.
-- 2. Un hilo por familia y centro: el índice único pasa de (admin_id, tutor_id, centro_id) a (tutor_id, centro_id).
--    `admin_id` queda como quién lo abrió. 0 hilos en producción el 2026-12-03.
-- 3. Los hilos admin_familia no cambian de familia, de centro, de quién lo abrió ni de tipo
--    (privado.conversaciones_admin_familia_inmutable): con el UPDATE abierto a toda la Dirección, cambiar `tutor_id`
--    llevaría el hilo, con sus mensajes, a otra familia. Solo cambia `expires_at` (y lo que tocan los triggers).

-- ============================================================================ guarda previa
DO $guarda$
DECLARE
  v_md5 text;
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20270224120000') THEN
    RAISE EXCEPTION 'falta la migración 20270224120000';
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.puede_participar_conversacion(uuid)');
  IF v_md5 IS DISTINCT FROM 'eb0644ce5e6ba3b8764089c908ad1656' THEN
    RAISE EXCEPTION 'puede_participar_conversacion no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.puede_postear_en_conversacion(uuid)');
  IF v_md5 IS DISTINCT FROM 'a90882ef4677dcc599f77a01c7395cd1' THEN
    RAISE EXCEPTION 'puede_postear_en_conversacion no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  -- Las cuatro policies que se reescriben, como se leyeron (2026-12-03).
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE schemaname = 'public'
     AND ((tablename = 'conversaciones' AND policyname = 'conversaciones_select' AND cmd = 'SELECT'
           AND qual LIKE '%(admin_id = auth.uid()) OR (tutor_id = auth.uid())%')
       OR (tablename = 'conversaciones' AND policyname = 'conversaciones_update_admin_familia' AND cmd = 'UPDATE'
           AND qual LIKE '%(admin_id = auth.uid())%' AND with_check LIKE '%(admin_id = auth.uid())%')
       OR (tablename = 'mensajes' AND policyname = 'mensajes_update_autor' AND cmd = 'UPDATE'
           AND qual NOT LIKE '%puede_postear%')
       OR (tablename = 'mensajes' AND policyname = 'mensajes_select' AND cmd = 'SELECT'
           AND qual = 'puede_participar_conversacion(conversacion_id)'));
  IF v_n <> 4 THEN
    RAISE EXCEPTION 'las policies de conversaciones y mensajes no son las leídas (% de 4)', v_n;
  END IF;
  IF to_regclass('public.idx_conv_admin_familia_centro_unique') IS NULL THEN
    RAISE EXCEPTION 'falta idx_conv_admin_familia_centro_unique';
  END IF;
  SELECT count(*) INTO v_n FROM (
    SELECT 1 FROM public.conversaciones WHERE tipo_conversacion = 'admin_familia'
     GROUP BY tutor_id, centro_id HAVING count(*) > 1) d;
  IF v_n <> 0 THEN
    RAISE EXCEPTION '% familias con más de un hilo con Dirección en un centro: revisar antes', v_n;
  END IF;
  IF to_regprocedure('privado.conversaciones_admin_familia_inmutable()') IS NOT NULL THEN
    RAISE EXCEPTION 'privado.conversaciones_admin_familia_inmutable ya existe';
  END IF;
END
$guarda$;

-- ============================================================================ 1 · quién está en el hilo
CREATE OR REPLACE FUNCTION public.puede_participar_conversacion(p_conversacion_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversaciones c
    WHERE c.id = p_conversacion_id
      AND (
        (c.tipo_conversacion = 'profe_familia' AND (
          public.es_admin(c.centro_id)
          OR public.es_profe_de_nino(c.nino_id)
          OR public.tiene_permiso_sobre(c.nino_id, 'puede_recibir_mensajes')
        ))
        OR
        -- 20270225120000: el hilo es del centro. La Dirección viva y la familia mientras sea tutora en el centro.
        (c.tipo_conversacion = 'admin_familia' AND (
          public.es_admin(c.centro_id)
          OR (c.tutor_id = auth.uid() AND public.es_tutor_en_centro(c.tutor_id, c.centro_id))
        ))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.puede_postear_en_conversacion(p_conversacion_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversaciones c
    WHERE c.id = p_conversacion_id
      AND (
        -- profe_familia: profe del niño o tutor con permiso. SIN admin (least-privilege).
        (c.tipo_conversacion = 'profe_familia' AND (
          public.es_profe_de_nino(c.nino_id)
          OR public.tiene_permiso_sobre(c.nino_id, 'puede_recibir_mensajes')
        ))
        OR
        -- admin_familia (20270225120000): los mismos que participan.
        (c.tipo_conversacion = 'admin_familia' AND (
          public.es_admin(c.centro_id)
          OR (c.tutor_id = auth.uid() AND public.es_tutor_en_centro(c.tutor_id, c.centro_id))
        ))
      )
  );
$function$;

DROP POLICY conversaciones_select ON public.conversaciones;
CREATE POLICY conversaciones_select ON public.conversaciones
  FOR SELECT TO authenticated
  USING (
    (tipo_conversacion = 'profe_familia'
      AND (es_admin(centro_id) OR es_profe_de_nino(nino_id) OR tiene_permiso_sobre(nino_id, 'puede_recibir_mensajes')))
    OR (tipo_conversacion = 'admin_familia'
      AND (es_admin(centro_id) OR (tutor_id = auth.uid() AND es_tutor_en_centro(tutor_id, centro_id))))
  );

DROP POLICY conversaciones_update_admin_familia ON public.conversaciones;
CREATE POLICY conversaciones_update_admin_familia ON public.conversaciones
  FOR UPDATE TO authenticated
  USING (tipo_conversacion = 'admin_familia' AND es_admin(centro_id))
  WITH CHECK (tipo_conversacion = 'admin_familia' AND es_admin(centro_id));

DROP POLICY mensajes_update_autor ON public.mensajes;
CREATE POLICY mensajes_update_autor ON public.mensajes
  FOR UPDATE TO authenticated
  USING (autor_id = auth.uid() AND created_at > now() - interval '5 minutes'
         AND puede_postear_en_conversacion(conversacion_id))
  WITH CHECK (autor_id = auth.uid() AND created_at > now() - interval '5 minutes'
              AND puede_postear_en_conversacion(conversacion_id));

-- ============================================================================ 2 · un hilo por familia y centro
DROP INDEX public.idx_conv_admin_familia_centro_unique;
CREATE UNIQUE INDEX idx_conv_admin_familia_tutor_centro_unique
  ON public.conversaciones (tutor_id, centro_id)
  WHERE tipo_conversacion = 'admin_familia';

-- ============================================================================ 3 · el hilo no cambia de dueño
CREATE FUNCTION privado.conversaciones_admin_familia_inmutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  IF (OLD.tipo_conversacion = 'admin_familia' OR NEW.tipo_conversacion = 'admin_familia')
     AND (NEW.tipo_conversacion IS DISTINCT FROM OLD.tipo_conversacion
          OR NEW.admin_id IS DISTINCT FROM OLD.admin_id
          OR NEW.tutor_id IS DISTINCT FROM OLD.tutor_id
          OR NEW.centro_id IS DISTINCT FROM OLD.centro_id
          OR NEW.nino_id IS DISTINCT FROM OLD.nino_id) THEN
    RAISE EXCEPTION 'un hilo con Dirección no cambia de familia, de centro ni de quién lo abrió'
      USING ERRCODE = 'check_violation', HINT = 'hilo_inmutable';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION privado.conversaciones_admin_familia_inmutable() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER conversaciones_admin_familia_inmutable
  BEFORE UPDATE ON public.conversaciones
  FOR EACH ROW EXECUTE FUNCTION privado.conversaciones_admin_familia_inmutable();

-- ============================================================================ guarda posterior
DO $salida$
DECLARE
  v_f text;
  v_md5 text;
  v_n integer;
BEGIN
  FOR v_f, v_md5 IN
    SELECT t.f, md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      FROM (VALUES ('public.puede_participar_conversacion(uuid)', '4e4eeab9028b45d5cf21e89995c9092f'),
                   ('public.puede_postear_en_conversacion(uuid)', 'd2b63d021e482aca56de18a04983da54'),
                   ('privado.conversaciones_admin_familia_inmutable()', 'bd55b2a714cde42d2701249164df8e22')) t(f, esperado)
      LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.f)
     WHERE p.prosrc IS NULL
        OR md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) IS DISTINCT FROM t.esperado
  LOOP
    RAISE EXCEPTION '% no es la del fichero: %', v_f, coalesce(v_md5, 'falta');
  END LOOP;
  -- Mismos permisos que antes en las dos de participar.
  IF has_function_privilege('anon', 'public.puede_participar_conversacion(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.puede_postear_en_conversacion(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.puede_participar_conversacion(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.puede_postear_en_conversacion(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'las funciones de participar cambiaron de permisos';
  END IF;
  IF has_function_privilege('authenticated', 'privado.conversaciones_admin_familia_inmutable()', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.conversaciones_admin_familia_inmutable()', 'EXECUTE') THEN
    RAISE EXCEPTION 'privado.conversaciones_admin_familia_inmutable no está cerrada';
  END IF;
  -- Ninguna policy de admin_familia mira solo quién abrió el hilo.
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE schemaname = 'public' AND tablename IN ('conversaciones', 'mensajes')
     AND (coalesce(qual, '') LIKE '%admin_id = auth.uid()%' OR coalesce(with_check, '') LIKE '%admin_id = auth.uid()%');
  IF v_n <> 1 THEN
    -- La única que lo sigue mirando es conversaciones_insert: quien abre el hilo se pone de `admin_id`.
    RAISE EXCEPTION '% policies de conversaciones o mensajes miran admin_id = auth.uid() (esperada 1, la de INSERT)', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE schemaname = 'public'
     AND ((tablename = 'conversaciones' AND policyname = 'conversaciones_select'
           AND qual LIKE '%es_tutor_en_centro(tutor_id, centro_id)%')
       OR (tablename = 'conversaciones' AND policyname = 'conversaciones_update_admin_familia'
           AND qual LIKE '%es_admin(centro_id)%' AND with_check LIKE '%es_admin(centro_id)%')
       OR (tablename = 'mensajes' AND policyname = 'mensajes_update_autor'
           AND qual LIKE '%puede_postear_en_conversacion(conversacion_id)%'
           AND with_check LIKE '%puede_postear_en_conversacion(conversacion_id)%'));
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'las policies nuevas no son las del fichero (% de 3)', v_n;
  END IF;
  IF to_regclass('public.idx_conv_admin_familia_centro_unique') IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public'
                     AND indexname = 'idx_conv_admin_familia_tutor_centro_unique'
                     AND indexdef LIKE '%UNIQUE%(tutor_id, centro_id)%admin_familia%') THEN
    RAISE EXCEPTION 'el índice de un hilo por familia y centro no es el del fichero';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.conversaciones'::regclass
                  AND tgname = 'conversaciones_admin_familia_inmutable' AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'falta el trigger conversaciones_admin_familia_inmutable';
  END IF;
END
$salida$;
