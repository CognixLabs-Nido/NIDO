-- =============================================================================
-- Una matrícula de un curso de otro centro no vuelve a la vida, y una sesión solo escribe matrículas de un curso del
-- centro del niño (docs/specs/fallos-leidos-c/decisiones/2026-11-30-los-centros-no-se-cruzan.md).
-- -----------------------------------------------------------------------------
-- 20270214120000 impide que un niño cambie de centro con una matrícula viva. Pero la matrícula la gobierna el centro
-- ACTUAL del niño (matriculas_admin_all: es_admin(centro_de_nino(nino_id)), sin WITH CHECK propio), y la coherencia
-- de matriculas (zz_centro_coherente) solo salta al cambiar nino_id, aula_id o curso_academico_id. Así, tras un
-- cambio de centro legítimo, Dirección del centro NUEVO podía devolver a 'activa' la matrícula dada de baja en un
-- curso del centro viejo: el niño volvía a tener una matrícula viva en otro centro, por una sesión real y sin rol en
-- el viejo. Medido en producción (ensayo terminado en RAISE, 2026-11-30). Aquí:
--
--   privado.matricula_es_del_centro_del_nino(niño, curso): el curso es del centro del niño.
--   Defensa 1, la policy: matriculas_admin_all gana un WITH CHECK explícito: Dirección del centro del niño Y el curso
--     de su centro. Una sesión no escribe una matrícula de un curso de otro centro (la regla de Jose: los centros no
--     se cruzan).
--   Defensa 2, el trigger matriculas_no_revive_en_otro_centro: una matrícula que pasa a viva (pendiente, lista o
--     activa, sin baja y sin borrar) tiene que ser de un curso del centro del niño; para cualquier escritor, también
--     el servidor y las funciones SECURITY DEFINER. Darla de baja (la salida de 20270214120000) no la hace viva.
-- =============================================================================

-- Guarda de entrada: lo que se lee, como se leyó; los nombres nuevos, libres; ninguna matrícula cruzada.
DO $guarda$
DECLARE
  v_md5 text;
  v_n   int;
  r     record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('public.es_admin(uuid)', 'da96f192cef9402cf0618ea2cbd82902'),
      ('privado.centro_de_nino(uuid)', '7b5b55363325e117e858ab793b227073'),
      ('privado.matriculas_centro_coherente()', '4301f73038ed3a1749c15419a6ec1b51'),
      ('public.dar_de_baja_matricula_ajena(uuid)', 'ded963806838c9018f913a72f447f049')) AS t(f, esperado)
  LOOP
    SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.f);
    IF v_md5 IS DISTINCT FROM r.esperado THEN
      RAISE EXCEPTION 'matrícula de otro centro: % no es la leída: %', r.f, v_md5;
    END IF;
  END LOOP;
  IF to_regprocedure('privado.matricula_es_del_centro_del_nino(uuid,uuid)') IS NOT NULL
     OR to_regprocedure('privado.matriculas_no_revive_en_otro_centro()') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.matriculas'::regclass
                  AND tgname = 'matriculas_no_revive_en_otro_centro') THEN
    RAISE EXCEPTION 'matrícula de otro centro: algún nombre nuevo ya existe';
  END IF;
  -- La policy, como se leyó: FOR ALL a authenticated, USING es_admin(centro_de_nino(nino_id)), sin WITH CHECK
  -- propio. Y es la única de matriculas que deja escribir.
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.matriculas'::regclass AND polname = 'matriculas_admin_all'
                   AND polcmd = '*' AND polpermissive AND polroles = ARRAY['authenticated'::regrole]::oid[]
                   AND pg_get_expr(polqual, polrelid) = 'es_admin(privado.centro_de_nino(nino_id))'
                   AND polwithcheck IS NULL)
     OR (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.matriculas'::regclass AND polcmd IN ('*', 'a', 'w')) <> 1 THEN
    RAISE EXCEPTION 'matrícula de otro centro: las policies de escritura de matriculas no son las leídas';
  END IF;
  -- Ninguna matrícula (viva o no) es de un curso de otro centro que el del niño (medido 0 en producción): el WITH
  -- CHECK nuevo no deja sin poder tocar ninguna fila que exista. Si hubiera alguna, se decide a mano.
  SELECT count(*) INTO v_n FROM public.matriculas m
    JOIN public.cursos_academicos c ON c.id = m.curso_academico_id
    JOIN public.ninos n ON n.id = m.nino_id
   WHERE c.centro_id IS DISTINCT FROM n.centro_id;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'matrícula de otro centro: % matrículas de un curso que no es del centro del niño', v_n;
  END IF;
END
$guarda$;

CREATE FUNCTION privado.matricula_es_del_centro_del_nino(p_nino_id uuid, p_curso_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.ninos n
      JOIN public.cursos_academicos c ON c.id = p_curso_id
     WHERE n.id = p_nino_id
       AND c.centro_id = n.centro_id
  );
$function$;

-- La evalúa la policy con la sesión de quien escribe: authenticated la ejecuta; anon, no.
REVOKE ALL ON FUNCTION privado.matricula_es_del_centro_del_nino(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION privado.matricula_es_del_centro_del_nino(uuid, uuid) TO authenticated, service_role;

-- Defensa 1: la policy.
ALTER POLICY matriculas_admin_all ON public.matriculas
  WITH CHECK (public.es_admin(privado.centro_de_nino(nino_id))
              AND privado.matricula_es_del_centro_del_nino(nino_id, curso_academico_id));

-- Defensa 2: el trigger. Solo mira la fila que PASA a viva: la que ya lo era y la que se da de baja no se tocan.
CREATE FUNCTION privado.matriculas_no_revive_en_otro_centro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  IF NEW.estado IN ('pendiente', 'lista', 'activa') AND NEW.fecha_baja IS NULL AND NEW.deleted_at IS NULL
     AND NOT (OLD.estado IN ('pendiente', 'lista', 'activa') AND OLD.fecha_baja IS NULL AND OLD.deleted_at IS NULL)
     AND NOT privado.matricula_es_del_centro_del_nino(NEW.nino_id, NEW.curso_academico_id) THEN
    RAISE EXCEPTION 'public.matriculas: la matrícula es de un curso de otro centro que el del niño'
      USING ERRCODE = '23514', HINT = 'matricula_de_otro_centro';
  END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION privado.matriculas_no_revive_en_otro_centro() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER matriculas_no_revive_en_otro_centro
  BEFORE UPDATE ON public.matriculas
  FOR EACH ROW EXECUTE FUNCTION privado.matriculas_no_revive_en_otro_centro();

-- Guarda de salida: cada pieza es la de este fichero.
DO $guarda$
DECLARE
  v_md5 text;
  r     record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('privado.matricula_es_del_centro_del_nino(uuid,uuid)', 'ae458de47a45b7ebef4e7578aa7287cb'),
      ('privado.matriculas_no_revive_en_otro_centro()', 'db05359f719fe84b81f061e5feea0091')) AS t(f, esperado)
  LOOP
    SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.f);
    IF v_md5 IS DISTINCT FROM r.esperado THEN
      RAISE EXCEPTION 'matrícula de otro centro: % no quedó como este fichero: %', r.f, v_md5;
    END IF;
  END LOOP;
  IF (SELECT pg_get_expr(polwithcheck, polrelid) FROM pg_policy
       WHERE polrelid = 'public.matriculas'::regclass AND polname = 'matriculas_admin_all')
     IS DISTINCT FROM '(es_admin(privado.centro_de_nino(nino_id)) AND privado.matricula_es_del_centro_del_nino(nino_id, curso_academico_id))' THEN
    RAISE EXCEPTION 'matrícula de otro centro: el WITH CHECK de matriculas_admin_all no quedó como este fichero';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.matriculas'::regclass
                   AND tgname = 'matriculas_no_revive_en_otro_centro' AND tgenabled = 'O'
                   AND pg_get_triggerdef(oid) LIKE '%BEFORE UPDATE ON public.matriculas FOR EACH ROW%') THEN
    RAISE EXCEPTION 'matrícula de otro centro: el trigger no quedó como este fichero';
  END IF;
  IF has_function_privilege('anon', 'privado.matricula_es_del_centro_del_nino(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'privado.matricula_es_del_centro_del_nino(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'privado.matriculas_no_revive_en_otro_centro()', 'EXECUTE') THEN
    RAISE EXCEPTION 'matrícula de otro centro: permisos distintos de los previstos';
  END IF;
  RAISE NOTICE 'guarda de salida: la matrícula de otro centro, en su sitio';
END
$guarda$;
