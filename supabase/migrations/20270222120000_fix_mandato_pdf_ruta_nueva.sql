-- El PDF de un mandato cambia de ruta solo por una función con nombre (decisión de Jose, 2026-12-02). Y con ella, los
-- PDF de los mandatos que había en producción el 2026-12-02 pasan a una ruta nueva en su misma carpeta.
--
-- 1. privado.mandato_sepa_firma_inmutable (zz_firma_inmutable, 20270204120000), reescrita desde su definición viva
--    (guarda de md5 normalizado): además de lo de siempre, deja cambiar documento_path, y nada más, con el marcador
--    local `app.cambiar_ruta_pdf_mandato` = el id del mandato y sin humano. El mismo patrón que `app.borrar_sin_copia`
--    en esa función y que `app.borrar_version_documento`. No se apaga ningún trigger.
-- 2. privado.cambiar_ruta_pdf_mandato(ids): la única que pone ese marcador. Cerrada a todas las sesiones y a
--    service_role: la llama una migración. Para cada mandato, la ruta nueva es su misma carpeta y
--    `mandato-<16 primeros hex de md5(id || ':2026-12-02')>.pdf` (cumple mandatos_sepa_validar_ruta). Exige que la
--    copia ya esté en el bucket, con el tamaño del original, y que estén todos o ninguno.
-- 3. La llamada con los mandatos de producción, elegidos por la condición. Es el paso 2 de 3, y los otros dos los hace Jose con la API de Storage:
--    antes, copiar cada PDF a su ruta nueva (el bucket no deja mover: mandato_sepa_objeto_defensa); después, borrar
--    el viejo. En una base sin esos mandatos, como la del CI, no hace nada.
-- El cambio de la fila queda en audit_log (sin los datos del titular: audit_trigger_function los quita).

-- ============================================================================ guarda previa
DO $guarda$
DECLARE
  v_md5 text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20270221120000') THEN
    RAISE EXCEPTION 'falta la migración 20270221120000';
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'privado' AND p.proname = 'mandato_sepa_firma_inmutable';
  IF v_md5 IS DISTINCT FROM '6609e0ed1df310b555619ce06345034a' THEN
    RAISE EXCEPTION 'privado.mandato_sepa_firma_inmutable no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  IF to_regprocedure('privado.cambiar_ruta_pdf_mandato(uuid[])') IS NOT NULL THEN
    RAISE EXCEPTION 'privado.cambiar_ruta_pdf_mandato ya existe';
  END IF;
END
$guarda$;

-- ============================================================================ 1 · la fila
CREATE OR REPLACE FUNCTION privado.mandato_sepa_firma_inmutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_setting('app.borrar_sin_copia', true) IS DISTINCT FROM 'on' OR auth.uid() IS NOT NULL THEN
      RAISE EXCEPTION 'un mandato solo se borra con la anulación del alta o la destrucción por plazo'
        USING ERRCODE = 'P0001', HINT = 'borrar_solo_por_plazo';
    END IF;
    RETURN OLD;
  END IF;
  -- 20270222120000: la ruta del PDF, y nada más, con el marcador de privado.cambiar_ruta_pdf_mandato (su id, sin humano).
  IF current_setting('app.cambiar_ruta_pdf_mandato', true) IS NOT DISTINCT FROM OLD.id::text
     AND auth.uid() IS NULL
     AND NEW.documento_path IS DISTINCT FROM OLD.documento_path
     AND (to_jsonb(NEW) - ARRAY['documento_path', 'updated_at'])
         IS NOT DISTINCT FROM (to_jsonb(OLD) - ARRAY['documento_path', 'updated_at']) THEN
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['estado', 'updated_at', 'nino_id'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['estado', 'updated_at', 'nino_id'])
     OR (NEW.nino_id IS DISTINCT FROM OLD.nino_id AND NEW.nino_id IS NOT NULL) THEN
    RAISE EXCEPTION 'una firma no cambia: del mandato solo cambia el estado'
      USING ERRCODE = 'P0001', HINT = 'mandato_inmutable';
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado
     AND (OLD.estado::text, NEW.estado::text) NOT IN
         (('activo', 'revocado'), ('propuesto', 'activo'), ('propuesto', 'rechazado')) THEN
    RAISE EXCEPTION 'un mandato no pasa de % a %', OLD.estado, NEW.estado
      USING ERRCODE = 'P0001', HINT = 'transicion_no_valida';
  END IF;
  RETURN NEW;
END
$function$;
COMMENT ON FUNCTION privado.mandato_sepa_firma_inmutable() IS
  '2026-11-22, decisión 3 del cierre del mandato (el criterio de la fase 3): una firma no cambia. Solo el estado (activo→revocado, propuesto→activo, propuesto→rechazado) y nino_id a NULL; borrar, con app.borrar_sin_copia y sin humano. Desde 20270222120000, la ruta del PDF con el marcador de privado.cambiar_ruta_pdf_mandato y sin humano (Jose, 2026-12-02: una función con nombre, nunca un trigger apagado).';

-- ============================================================================ 2 · la función con nombre
CREATE FUNCTION privado.cambiar_ruta_pdf_mandato(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_n int := cardinality(p_ids);
  v_presentes int;
  v_listos int;
  v_hechos int := 0;
  r record;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'la ruta de un PDF de mandato no la cambia una sesión' USING ERRCODE = '42501';
  END IF;
  IF v_n IS NULL OR v_n = 0 OR v_n <> (SELECT count(DISTINCT x) FROM unnest(p_ids) x) THEN
    RAISE EXCEPTION 'cambiar_ruta_pdf_mandato: una lista de mandatos sin repetir' USING ERRCODE = '22023';
  END IF;

  CREATE TEMP TABLE _rutas_pdf_mandato ON COMMIT DROP AS
    SELECT m.id, m.documento_path AS vieja,
           regexp_replace(m.documento_path, '[^/]+$', '')
             || 'mandato-' || substr(md5(m.id::text || ':2026-12-02'), 1, 16) || '.pdf' AS nueva
      FROM public.mandatos_sepa m
     WHERE m.id = ANY (p_ids) AND m.documento_path IS NOT NULL;

  SELECT count(*) INTO v_presentes FROM _rutas_pdf_mandato;
  IF v_presentes = 0 THEN
    DROP TABLE _rutas_pdf_mandato;
    RAISE NOTICE 'cambiar_ruta_pdf_mandato: ninguno de los % mandatos está en esta base', v_n;
    RETURN 0;
  END IF;
  IF v_presentes <> v_n THEN
    RAISE EXCEPTION 'cambiar_ruta_pdf_mandato: de % mandatos, % están con su PDF', v_n, v_presentes;
  END IF;
  IF EXISTS (SELECT 1 FROM _rutas_pdf_mandato WHERE vieja = nueva) THEN
    RAISE EXCEPTION 'cambiar_ruta_pdf_mandato: alguno ya nombra su ruta nueva';
  END IF;

  -- La copia está (el paso de antes), el original sigue, y los dos tienen el mismo tamaño.
  SELECT count(*) INTO v_listos
    FROM _rutas_pdf_mandato p
    JOIN storage.objects v ON v.bucket_id = 'mandato-sepa' AND v.name = p.vieja
    JOIN storage.objects c ON c.bucket_id = 'mandato-sepa' AND c.name = p.nueva
   WHERE (v.metadata->>'size') IS NOT NULL AND (v.metadata->>'size') = (c.metadata->>'size');
  IF v_listos <> v_n THEN
    RAISE EXCEPTION 'cambiar_ruta_pdf_mandato: de % PDF, % tienen su copia con el mismo tamaño', v_n, v_listos;
  END IF;

  FOR r IN SELECT * FROM _rutas_pdf_mandato ORDER BY id LOOP
    PERFORM set_config('app.cambiar_ruta_pdf_mandato', r.id::text, true);
    UPDATE public.mandatos_sepa SET documento_path = r.nueva WHERE id = r.id AND documento_path = r.vieja;
    IF FOUND THEN v_hechos := v_hechos + 1; END IF;
  END LOOP;
  PERFORM set_config('app.cambiar_ruta_pdf_mandato', '', true);
  DROP TABLE _rutas_pdf_mandato;

  IF v_hechos <> v_n THEN
    RAISE EXCEPTION 'cambiar_ruta_pdf_mandato: se cambiaron % rutas de %', v_hechos, v_n;
  END IF;
  RAISE NOTICE 'cambiar_ruta_pdf_mandato: % rutas cambiadas', v_hechos;
  RETURN v_hechos;
END
$function$;
COMMENT ON FUNCTION privado.cambiar_ruta_pdf_mandato(uuid[]) IS
  'La única que cambia la ruta del PDF de un mandato (Jose, 2026-12-02): misma carpeta, nombre nuevo, con la copia ya en el bucket y el mismo tamaño; todos o ninguno. Pone el marcador que zz_firma_inmutable acepta. Cerrada a todas las sesiones y a service_role.';
REVOKE ALL ON FUNCTION privado.cambiar_ruta_pdf_mandato(uuid[]) FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================ 3 · los mandatos de producción
-- Se eligen por la condición, no por el id (el repo es público): los mandatos con PDF creados antes del 2026-12-01.
-- En producción son 3 (leído el 2026-12-02); en una base sin ellos, ninguno, y no se hace nada. Otro número, para.
DO $paso2$
DECLARE
  v_ids uuid[];
BEGIN
  SELECT coalesce(array_agg(m.id ORDER BY m.id), '{}') INTO v_ids
    FROM public.mandatos_sepa m
   WHERE m.documento_path IS NOT NULL AND m.created_at < '2026-12-01 00:00:00+00';
  IF cardinality(v_ids) = 0 THEN
    RAISE NOTICE 'paso 2: ningún mandato con PDF anterior al 2026-12-01 en esta base: no hace nada';
    RETURN;
  END IF;
  IF cardinality(v_ids) <> 3 THEN
    RAISE EXCEPTION 'paso 2: % mandatos con PDF anteriores al 2026-12-01; en producción son 3', cardinality(v_ids);
  END IF;
  PERFORM privado.cambiar_ruta_pdf_mandato(v_ids);
END
$paso2$;

-- ============================================================================ guarda posterior
DO $salida$
DECLARE
  v_f text;
  v_md5 text;
BEGIN
  FOR v_f, v_md5 IN
    SELECT t.f, md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      FROM (VALUES ('mandato_sepa_firma_inmutable', 'd4639cd72a2b9eee5610faf959671132'),
                   ('cambiar_ruta_pdf_mandato', '95041cf395ec359ab973afeb38762bc5')) t(f, esperado)
      LEFT JOIN pg_proc p ON p.proname = t.f AND p.pronamespace = 'privado'::regnamespace
     WHERE p.prosrc IS NULL
        OR md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
           IS DISTINCT FROM t.esperado
  LOOP
    RAISE EXCEPTION 'privado.% no es la del fichero: %', v_f, coalesce(v_md5, 'falta');
  END LOOP;
  IF has_function_privilege('authenticated', 'privado.cambiar_ruta_pdf_mandato(uuid[])', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.cambiar_ruta_pdf_mandato(uuid[])', 'EXECUTE')
     OR has_function_privilege('anon', 'privado.cambiar_ruta_pdf_mandato(uuid[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'privado.cambiar_ruta_pdf_mandato no está cerrada';
  END IF;
  IF (SELECT t.tgenabled FROM pg_trigger t
       WHERE t.tgname = 'zz_firma_inmutable' AND t.tgrelid = 'public.mandatos_sepa'::regclass) IS DISTINCT FROM 'O' THEN
    RAISE EXCEPTION 'zz_firma_inmutable no está encendido';
  END IF;
END
$salida$;
