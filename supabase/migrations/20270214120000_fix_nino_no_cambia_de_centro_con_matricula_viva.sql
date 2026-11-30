-- =============================================================================
-- Un niño con matrícula viva no cambia de centro, y si ya cambió, el centro del curso puede salir
-- (docs/specs/fallos-leidos-c/decisiones/2026-11-30-el-nino-que-cambia-de-centro-dos-defensas-y-salida.md).
-- -----------------------------------------------------------------------------
-- Una matrícula es del centro de su curso; el niño, del suyo. Si el niño pasa a otro centro con una matrícula viva
-- en un curso del de antes, la matrícula se queda en un curso que ya no es el del niño. Aquí:
--
--   privado.tiene_matricula_viva_en_otro_centro(niño, centro): si el niño tiene una matrícula pendiente, lista o
--     activa, sin baja y sin borrar, en un curso de un centro que no es ese.
--   Defensa 1, la policy: ninos_admin_all gana un WITH CHECK explícito (hasta ahora valía el implícito, su USING):
--     Dirección del centro de la fila Y el niño sin matrícula viva en otro centro.
--   Defensa 2, el trigger ninos_no_cambia_de_centro_con_matricula_viva: al cambiar centro_id, la misma regla para
--     cualquier escritor (también el servidor y las funciones SECURITY DEFINER, que no pasan por la policy).
--   La salida: ninos_sin_resolver_rollover separa, de los que bloquean el cierre, las matrículas cuyo niño ya no es
--     del centro ('ajenas': matrícula, aula y fecha de alta, sin el nombre del niño), y
--     dar_de_baja_matricula_ajena(matrícula) deja a Dirección del centro del CURSO darla de baja.
--   Las cuotas (decisión del 2026-11-30, «…y sus cuotas»): la asignación de cuota guarda el centro del concepto, y
--     al cambiar el niño de centro se quedaba viva, sin que ninguna pantalla la enseñe, y el centro nuevo no podía
--     generar los recibos del mes de NADIE (23514 en lineas_recibo). Medido en producción (ensayo terminado en
--     RAISE): por el cambio legítimo, sin matrícula viva, y por la salida. privado.cerrar_asignaciones_de_otro_centro
--     las cierra (deleted_at) cuando el niño cambia de centro (trigger ninos_cierra_asignaciones_de_otro_centro) y al
--     dar de baja la matrícula ajena.
-- =============================================================================

-- Guarda de entrada: lo que se reescribe y lo que se lee, como se leyó; los nombres nuevos, libres.
DO $guarda$
DECLARE
  v_md5 text;
  v_n   int;
  r     record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('public.ninos_sin_resolver_rollover(uuid)', 'e5e616337efa9da6fb3744cf9c626fae'),
      ('privado.ninos_sin_resolver(uuid)', '8c359225139e5fb82de635037a493dcd'),
      ('public.es_admin(uuid)', 'da96f192cef9402cf0618ea2cbd82902'),
      ('public.hoy_madrid()', '6f6d1655f787361bfdc6638a484318cb'),
      ('privado.matriculas_centro_coherente()', '4301f73038ed3a1749c15419a6ec1b51')) AS t(f, esperado)
  LOOP
    SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.f);
    IF v_md5 IS DISTINCT FROM r.esperado THEN
      RAISE EXCEPTION 'niño que cambia de centro: % no es la leída: %', r.f, v_md5;
    END IF;
  END LOOP;
  IF to_regprocedure('privado.tiene_matricula_viva_en_otro_centro(uuid,uuid)') IS NOT NULL
     OR to_regprocedure('privado.ninos_no_cambia_de_centro_con_matricula_viva()') IS NOT NULL
     OR to_regprocedure('public.dar_de_baja_matricula_ajena(uuid)') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.ninos'::regclass
                  AND tgname = 'ninos_no_cambia_de_centro_con_matricula_viva') THEN
    RAISE EXCEPTION 'niño que cambia de centro: algún nombre nuevo ya existe';
  END IF;
  -- La policy, como se leyó: FOR ALL a authenticated, USING es_admin(centro_id), sin WITH CHECK propio. Y es la
  -- única de ninos que deja escribir (si hubiera otra permisiva, su WITH CHECK abriría lo que este cierra).
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.ninos'::regclass AND polname = 'ninos_admin_all'
                   AND polcmd = '*' AND polpermissive AND polroles = ARRAY['authenticated'::regrole]::oid[]
                   AND pg_get_expr(polqual, polrelid) = 'es_admin(centro_id)' AND polwithcheck IS NULL)
     OR (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.ninos'::regclass AND polcmd IN ('*', 'a', 'w')) <> 1 THEN
    RAISE EXCEPTION 'niño que cambia de centro: las policies de escritura de ninos no son las leídas';
  END IF;
  IF to_regprocedure('privado.cerrar_asignaciones_de_otro_centro(uuid,uuid)') IS NOT NULL
     OR to_regprocedure('privado.ninos_cierra_asignaciones_de_otro_centro()') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.ninos'::regclass
                  AND tgname = 'ninos_cierra_asignaciones_de_otro_centro') THEN
    RAISE EXCEPTION 'niño que cambia de centro: algún nombre de las cuotas ya existe';
  END IF;
  -- Ninguna asignación de cuota viva de un niño es de otro centro que el suyo (medido 0 en producción): si
  -- hubiera alguna, se decide a mano, no la cierra esta migración en silencio.
  SELECT count(*) INTO v_n FROM public.asignacion_concepto a JOIN public.ninos n ON n.id = a.nino_id
   WHERE a.deleted_at IS NULL AND a.centro_id IS DISTINCT FROM n.centro_id;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'niño que cambia de centro: % asignaciones de cuota vivas de un centro que no es el del niño', v_n;
  END IF;
  -- Cerrar una asignación pone deleted_at: el trigger de coherencia de asignacion_concepto no debe saltar con eso.
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.asignacion_concepto'::regclass AND tgname = 'zz_centro_coherente'
                   AND pg_get_triggerdef(oid) LIKE '%BEFORE INSERT OR UPDATE OF centro_id, concepto_id, familia_id, nino_id ON public.asignacion_concepto%') THEN
    RAISE EXCEPTION 'niño que cambia de centro: el trigger de coherencia de asignacion_concepto no es el leído';
  END IF;
  -- La salida pone estado y fecha de baja: el trigger de coherencia de matriculas no debe saltar con eso.
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.matriculas'::regclass AND tgname = 'zz_centro_coherente'
                   AND pg_get_triggerdef(oid) LIKE '%BEFORE INSERT OR UPDATE OF nino_id, aula_id, curso_academico_id ON public.matriculas%') THEN
    RAISE EXCEPTION 'niño que cambia de centro: el trigger de coherencia de matriculas no es el leído';
  END IF;
END
$guarda$;

CREATE FUNCTION privado.tiene_matricula_viva_en_otro_centro(p_nino_id uuid, p_centro_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.matriculas m
      JOIN public.cursos_academicos c ON c.id = m.curso_academico_id
     WHERE m.nino_id = p_nino_id
       AND c.centro_id IS DISTINCT FROM p_centro_id
       AND m.estado IN ('pendiente', 'lista', 'activa')
       AND m.fecha_baja IS NULL
       AND m.deleted_at IS NULL
  );
$function$;

-- La evalúa la policy con la sesión de quien escribe: authenticated la ejecuta; anon, no.
REVOKE ALL ON FUNCTION privado.tiene_matricula_viva_en_otro_centro(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION privado.tiene_matricula_viva_en_otro_centro(uuid, uuid) TO authenticated, service_role;

-- Defensa 1: la policy.
ALTER POLICY ninos_admin_all ON public.ninos
  WITH CHECK (public.es_admin(centro_id) AND NOT privado.tiene_matricula_viva_en_otro_centro(id, centro_id));

-- Defensa 2: el trigger.
CREATE FUNCTION privado.ninos_no_cambia_de_centro_con_matricula_viva()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  IF NEW.centro_id IS DISTINCT FROM OLD.centro_id
     AND privado.tiene_matricula_viva_en_otro_centro(NEW.id, NEW.centro_id) THEN
    RAISE EXCEPTION 'public.ninos: el niño tiene una matrícula viva en un curso de otro centro'
      USING ERRCODE = '23514', HINT = 'matricula_viva_en_otro_centro';
  END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION privado.ninos_no_cambia_de_centro_con_matricula_viva() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER ninos_no_cambia_de_centro_con_matricula_viva
  BEFORE UPDATE OF centro_id ON public.ninos
  FOR EACH ROW EXECUTE FUNCTION privado.ninos_no_cambia_de_centro_con_matricula_viva();

-- Las cuotas: las asignaciones vivas del niño de un centro que no es el suyo se cierran (deleted_at, que se audita).
CREATE FUNCTION privado.cerrar_asignaciones_de_otro_centro(p_nino_id uuid, p_centro_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE v_n int;
BEGIN
  UPDATE public.asignacion_concepto
     SET deleted_at = now()
   WHERE nino_id = p_nino_id
     AND deleted_at IS NULL
     AND centro_id IS DISTINCT FROM p_centro_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$function$;

REVOKE ALL ON FUNCTION privado.cerrar_asignaciones_de_otro_centro(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION privado.ninos_cierra_asignaciones_de_otro_centro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  IF NEW.centro_id IS DISTINCT FROM OLD.centro_id THEN
    PERFORM privado.cerrar_asignaciones_de_otro_centro(NEW.id, NEW.centro_id);
  END IF;
  RETURN NULL;
END
$function$;

REVOKE ALL ON FUNCTION privado.ninos_cierra_asignaciones_de_otro_centro() FROM PUBLIC, anon, authenticated, service_role;

-- AFTER: el cambio ya pasó las dos defensas (el BEFORE de arriba y la policy).
CREATE TRIGGER ninos_cierra_asignaciones_de_otro_centro
  AFTER UPDATE OF centro_id ON public.ninos
  FOR EACH ROW EXECUTE FUNCTION privado.ninos_cierra_asignaciones_de_otro_centro();

-- La salida (1): la pantalla dice qué bloquea el cierre.
CREATE OR REPLACE FUNCTION public.ninos_sin_resolver_rollover(p_curso_destino_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE v_centro_id uuid;
BEGIN
  SELECT centro_id INTO v_centro_id
    FROM public.cursos_academicos WHERE id = p_curso_destino_id AND deleted_at IS NULL;
  IF v_centro_id IS NULL OR NOT public.es_admin(v_centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- 'total' cuenta a TODOS los que bloquean el cierre (la regla de cerrar_curso). 'ninos' son los del centro;
  -- 'ajenas', las matrículas del curso activo del centro cuyo niño ya es de otro: matrícula, aula y fecha de
  -- alta, sin el nombre del niño. total = ninos + ajenas, y quien lee lo comprueba.
  RETURN (
    WITH s AS (SELECT x.id FROM privado.ninos_sin_resolver(p_curso_destino_id) AS x(id)),
    propios AS (
      SELECT s.id FROM s JOIN public.ninos n ON n.id = s.id WHERE n.centro_id = v_centro_id
    ),
    ajenas AS (
      SELECT m.id AS matricula_id, a.nombre AS aula, m.fecha_alta
        FROM s
        JOIN public.ninos n ON n.id = s.id AND n.centro_id IS DISTINCT FROM v_centro_id
        JOIN public.matriculas m ON m.nino_id = s.id AND m.estado = 'activa'
         AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
        JOIN public.cursos_academicos o ON o.id = m.curso_academico_id AND o.centro_id = v_centro_id
         AND o.estado = 'activo' AND o.deleted_at IS NULL
        JOIN public.aulas a ON a.id = m.aula_id
    )
    SELECT jsonb_build_object(
      'total', (SELECT count(*) FROM s),
      'ninos', coalesce((SELECT jsonb_agg(p.id ORDER BY p.id) FROM propios p), '[]'::jsonb),
      'ajenas', coalesce((SELECT jsonb_agg(jsonb_build_object('matricula_id', j.matricula_id, 'aula', j.aula,
                                                              'fecha_alta', j.fecha_alta)
                                           ORDER BY j.fecha_alta, j.matricula_id) FROM ajenas j), '[]'::jsonb))
  );
END
$function$;

-- La salida (2): Dirección del centro del curso da de baja la matrícula del niño que ya no es del centro.
CREATE FUNCTION public.dar_de_baja_matricula_ajena(p_matricula_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE
  v_centro_curso uuid;
  v_centro_nino  uuid;
  v_estado       public.matricula_estado;
  v_fecha_alta   date;
  v_fecha_baja   date;
  v_viva         boolean;
  v_nino         uuid;
  v_cuotas       integer;
BEGIN
  SELECT m.nino_id, c.centro_id, n.centro_id, m.estado, m.fecha_alta,
         (m.estado IN ('pendiente', 'lista', 'activa') AND m.fecha_baja IS NULL AND m.deleted_at IS NULL)
    INTO v_nino, v_centro_curso, v_centro_nino, v_estado, v_fecha_alta, v_viva
    FROM public.matriculas m
    JOIN public.cursos_academicos c ON c.id = m.curso_academico_id
    JOIN public.ninos n ON n.id = m.nino_id
   WHERE m.id = p_matricula_id
     FOR UPDATE OF m;
  -- La que no existe y la de otro centro contestan lo mismo: no se dice cuál de las dos es.
  IF v_centro_curso IS NULL OR NOT public.es_admin(v_centro_curso) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT v_viva OR v_centro_nino IS NOT DISTINCT FROM v_centro_curso THEN
    RAISE EXCEPTION 'la matrícula no es de un niño que ya no es del centro' USING ERRCODE = 'P0001', HINT = 'no_es_ajena';
  END IF;
  v_fecha_baja := GREATEST(public.hoy_madrid(), v_fecha_alta);
  UPDATE public.matriculas
     SET estado = 'baja', fecha_baja = v_fecha_baja, motivo_baja = 'el niño ya no es del centro'
   WHERE id = p_matricula_id;
  -- Las cuotas del centro que el niño ya dejó: si no, al matricularse en el suyo, su centro no genera los recibos.
  v_cuotas := privado.cerrar_asignaciones_de_otro_centro(v_nino, v_centro_nino);
  RETURN jsonb_build_object('matricula_id', p_matricula_id, 'fecha_baja', v_fecha_baja, 'asignaciones_cerradas', v_cuotas);
END
$function$;

REVOKE ALL ON FUNCTION public.dar_de_baja_matricula_ajena(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dar_de_baja_matricula_ajena(uuid) TO authenticated;

-- Guarda de salida: cada pieza es la de este fichero.
DO $guarda$
DECLARE
  v_md5 text;
  r     record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('privado.tiene_matricula_viva_en_otro_centro(uuid,uuid)', '4d755d5fbb8fde2f53de83307b82bdda'),
      ('privado.ninos_no_cambia_de_centro_con_matricula_viva()', 'cb217950c7c24f951a9a0f67fd963bb1'),
      ('public.ninos_sin_resolver_rollover(uuid)', '93424a46c3c58cfa8d3c95bd86c56d4f'),
      ('public.dar_de_baja_matricula_ajena(uuid)', 'ded963806838c9018f913a72f447f049'),
      ('privado.cerrar_asignaciones_de_otro_centro(uuid,uuid)', 'ad8e0b30627f24ebc2639d8f294d6c23'),
      ('privado.ninos_cierra_asignaciones_de_otro_centro()', '74577ad1f2670337ee917d79bc05e29b')) AS t(f, esperado)
  LOOP
    SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.f);
    IF v_md5 IS DISTINCT FROM r.esperado THEN
      RAISE EXCEPTION 'niño que cambia de centro: % no quedó como este fichero: %', r.f, v_md5;
    END IF;
  END LOOP;
  IF (SELECT pg_get_expr(polwithcheck, polrelid) FROM pg_policy
       WHERE polrelid = 'public.ninos'::regclass AND polname = 'ninos_admin_all')
     IS DISTINCT FROM '(es_admin(centro_id) AND (NOT privado.tiene_matricula_viva_en_otro_centro(id, centro_id)))' THEN
    RAISE EXCEPTION 'niño que cambia de centro: el WITH CHECK de ninos_admin_all no quedó como este fichero';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.ninos'::regclass
                   AND tgname = 'ninos_no_cambia_de_centro_con_matricula_viva' AND tgenabled = 'O'
                   AND pg_get_triggerdef(oid) LIKE '%BEFORE UPDATE OF centro_id ON public.ninos FOR EACH ROW%') THEN
    RAISE EXCEPTION 'niño que cambia de centro: el trigger no quedó como este fichero';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.ninos'::regclass
                   AND tgname = 'ninos_cierra_asignaciones_de_otro_centro' AND tgenabled = 'O'
                   AND pg_get_triggerdef(oid) LIKE '%AFTER UPDATE OF centro_id ON public.ninos FOR EACH ROW%') THEN
    RAISE EXCEPTION 'niño que cambia de centro: el trigger de las cuotas no quedó como este fichero';
  END IF;
  IF has_function_privilege('anon', 'privado.tiene_matricula_viva_en_otro_centro(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'privado.tiene_matricula_viva_en_otro_centro(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.dar_de_baja_matricula_ajena(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.dar_de_baja_matricula_ajena(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'privado.ninos_no_cambia_de_centro_con_matricula_viva()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'privado.cerrar_asignaciones_de_otro_centro(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.cerrar_asignaciones_de_otro_centro(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'niño que cambia de centro: permisos distintos de los previstos';
  END IF;
  RAISE NOTICE 'guarda de salida: el niño que cambia de centro, en su sitio';
END
$guarda$;
