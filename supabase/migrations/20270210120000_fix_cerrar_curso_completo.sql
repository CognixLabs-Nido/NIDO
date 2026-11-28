-- =============================================================================
-- FIX — El curso no se cierra con un niño sin destino
-- -----------------------------------------------------------------------------
-- Censo C. Decisiones del 2026-11-28 en docs/specs/fallos-leidos-c.md («El cierre de curso con una
-- lectura caída», «… quién llama a la función, y la lectura que llega corta», «… el límite de filas
-- en producción, y la lectura que cruza centros» y «… una sola definición de «resuelto»»).
--
--   · La comprobación de que cada niño con matrícula activa del curso saliente tiene destino
--     (propuesta en el curso nuevo o «finaliza») pasa a la función que cierra, con una sola regla para
--     el cierre y para la pantalla.
--   · `privado.ninos_sin_resolver(destino)`: LA definición de «sin destino». Niño vivo con matrícula
--     activa, sin baja y viva en el curso ACTIVO del centro del destino, sin matrícula pendiente viva
--     en el destino y sin fila en `rollover_finaliza` del destino. Sin curso activo, nadie.
--   · `cerrar_curso` la pregunta antes de escribir nada (2b): con alguno, P0001 HINT `incompletos`, y
--     no cambia nada. Reescrita desde su definición viva (guarda de md5 normalizado); el resto del
--     cuerpo no cambia.
--   · `ninos_sin_resolver_rollover(destino)`: la misma regla para la pantalla, a Dirección del centro
--     del destino (`es_admin`; un destino que no existe, el mismo 42501). Un solo valor jsonb
--     (`total` y `ninos`), así que el límite de filas de la API no lo corta.
--
-- La aplica el responsable por SQL Editor. Sin BEGIN ni COMMIT. Tras aplicar: registrar en
-- supabase_migrations.schema_migrations. Orden con la app: ANTES del despliegue (la app nueva lee
-- `ninos_sin_resolver_rollover` y deja la comprobación a la función). La app de antes sigue igual:
-- su comprobación y la de la función dicen lo mismo.
-- =============================================================================

-- ---- Guarda previa ----
DO $guarda$
DECLARE v_md5 text;
BEGIN
  IF to_regprocedure('privado.ninos_sin_resolver(uuid)') IS NOT NULL
     OR to_regprocedure('public.ninos_sin_resolver_rollover(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'ya aplicada: existe ninos_sin_resolver o ninos_sin_resolver_rollover';
  END IF;
  -- Lo que se reescribe es lo que hay (md5 de la lógica, sin \r ni comentarios; 20261029120000).
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.cerrar_curso(uuid)');
  IF v_md5 IS DISTINCT FROM '79113e303a81b057703eb085616781f1' THEN
    RAISE EXCEPTION 'public.cerrar_curso no es la que se reescribe: %', coalesce(v_md5, 'falta');
  END IF;
END
$guarda$;

-- ---- La regla ----
CREATE FUNCTION privado.ninos_sin_resolver(p_curso_destino_id uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT m.nino_id
    FROM public.cursos_academicos d
    JOIN public.cursos_academicos o
      ON o.centro_id = d.centro_id AND o.estado = 'activo' AND o.deleted_at IS NULL
    JOIN public.matriculas m
      ON m.curso_academico_id = o.id AND m.estado = 'activa'
     AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
    JOIN public.ninos n ON n.id = m.nino_id AND n.deleted_at IS NULL
   WHERE d.id = p_curso_destino_id AND d.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.matriculas p
                      WHERE p.curso_academico_id = d.id AND p.nino_id = m.nino_id
                        AND p.estado = 'pendiente' AND p.deleted_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.rollover_finaliza f
                      WHERE f.curso_academico_id = d.id AND f.nino_id = m.nino_id)
$function$;
REVOKE ALL ON FUNCTION privado.ninos_sin_resolver(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ---- La pantalla ----
CREATE FUNCTION public.ninos_sin_resolver_rollover(p_curso_destino_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_centro_id uuid;
BEGIN
  SELECT centro_id INTO v_centro_id
    FROM public.cursos_academicos WHERE id = p_curso_destino_id AND deleted_at IS NULL;
  IF v_centro_id IS NULL OR NOT public.es_admin(v_centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN (SELECT jsonb_build_object('total', count(*),
                                    'ninos', coalesce(jsonb_agg(x.id ORDER BY x.id), '[]'::jsonb))
            FROM privado.ninos_sin_resolver(p_curso_destino_id) AS x(id));
END
$function$;
REVOKE ALL ON FUNCTION public.ninos_sin_resolver_rollover(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ninos_sin_resolver_rollover(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.ninos_sin_resolver_rollover(uuid) FROM service_role;

-- ---- El cierre, desde su definición viva, con la comprobación 2b ----
CREATE OR REPLACE FUNCTION public.cerrar_curso(p_curso_destino_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_centro_id            uuid;
  v_destino_estado       public.curso_estado;
  v_saliente_id          uuid;
  v_saliente_fin         date;
  v_fecha_baja           date;
  v_finalizados          integer := 0;
  v_familias_revocadas   integer := 0;
  v_matriculas_cerradas  integer := 0;
  v_profes_cerrados      integer := 0;
  r_fin                  record;
  v_sin_resolver         integer;
BEGIN
  -- 0. Existencia + centro + estado del curso destino.
  SELECT centro_id, estado
    INTO v_centro_id, v_destino_estado
    FROM public.cursos_academicos
    WHERE id = p_curso_destino_id AND deleted_at IS NULL;
  IF v_centro_id IS NULL THEN
    RAISE EXCEPTION 'curso destino % no existe', p_curso_destino_id
      USING ERRCODE = 'no_data_found';
  END IF;

  -- 1. AUTORIZACIÓN (primera sentencia con efecto; definer bypassa RLS → el gate
  --    ES la autorización real). Camino admin: privado.es_responsable(v_centro_id) sobre auth.uid().
  IF NOT (privado.es_responsable(v_centro_id) OR (SELECT auth.role()) = 'service_role') THEN
    RAISE EXCEPTION 'no autorizado a cerrar el curso de este centro';
  END IF;

  -- 2. IDEMPOTENCIA: destino ya activo → el cierre ya se hizo, no-op limpio.
  IF v_destino_estado = 'activo' THEN
    RETURN jsonb_build_object(
      'curso_destino_id', p_curso_destino_id, 'cerrado', false,
      'ya_activo', true, 'motivo', 'ya_activo'
    );
  END IF;
  IF v_destino_estado <> 'planificado' THEN
    RAISE EXCEPTION 'curso destino % no está planificado (estado=%)',
      p_curso_destino_id, v_destino_estado USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- 2b. COMPLETITUD (censo C, 2026-11-28): nadie se cierra sin destino. La regla es UNA,
  --     privado.ninos_sin_resolver, la misma que lee la pantalla (ninos_sin_resolver_rollover). Va
  --     en la función, que es la que cierra, y en SQL no hay límite de filas que deje fuera a nadie.
  SELECT count(*) INTO v_sin_resolver FROM privado.ninos_sin_resolver(p_curso_destino_id);
  IF v_sin_resolver > 0 THEN
    RAISE EXCEPTION 'quedan % niños sin destino en el curso nuevo', v_sin_resolver
      USING ERRCODE = 'P0001', HINT = 'incompletos';
  END IF;

  -- 3. Curso SALIENTE = el ACTIVO del centro (de donde salen los niños). Puede no
  --    existir (primera activación del centro): entonces no hay finalizadores ni
  --    matrículas viejas que cerrar; solo se activa el destino.
  SELECT id, fecha_fin
    INTO v_saliente_id, v_saliente_fin
    FROM public.cursos_academicos
    WHERE centro_id = v_centro_id AND estado = 'activo' AND deleted_at IS NULL;

  v_fecha_baja := COALESCE(v_saliente_fin, public.hoy_madrid());

  -- 4. FINALIZAN: archivar TODOS los finalizadores del destino. Se hace ANTES de
  --    revocar (paso 5) para que el guard de revocar vea el estado final.
  FOR r_fin IN
    SELECT rf.nino_id
      FROM public.rollover_finaliza rf
     WHERE rf.curso_academico_id = p_curso_destino_id
  LOOP
    PERFORM public.archivar_nino(r_fin.nino_id, 'fin de etapa (no continúa)', v_fecha_baja);
    v_finalizados := v_finalizados + 1;
  END LOOP;

  -- 5. Revocar acceso de las familias afectadas (dedupe por familia). El guard
  --    interno solo revoca si la familia quedó SIN niños activos: un hermano que
  --    continúa (nunca archivado, vínculos vivos) la protege.
  FOR r_fin IN
    SELECT DISTINCT n.familia_id
      FROM public.rollover_finaliza rf
      JOIN public.ninos n ON n.id = rf.nino_id
     WHERE rf.curso_academico_id = p_curso_destino_id
       AND n.familia_id IS NOT NULL
  LOOP
    IF (public.revocar_acceso_familia(r_fin.familia_id) ->> 'revocado')::boolean THEN
      v_familias_revocadas := v_familias_revocadas + 1;
    END IF;
  END LOOP;

  -- 6. Borrar las filas rollover_finaliza consumidas (el soft-delete del niño NO
  --    las cascadea → borrado explícito).
  DELETE FROM public.rollover_finaliza WHERE curso_academico_id = p_curso_destino_id;

  -- 7. CONTINÚAN: flip pendiente → activa en el destino.
  UPDATE public.matriculas
     SET estado = 'activa'
   WHERE curso_academico_id = p_curso_destino_id
     AND estado = 'pendiente'
     AND deleted_at IS NULL;

  -- 8+9. Cierre de matrículas viejas y profes_aulas del saliente (si hay saliente).
  IF v_saliente_id IS NOT NULL THEN
    -- 8. Matrícula VIEJA de los que continúan (los finalizadores ya están 'baja').
    --    Acotada por curso_academico_id = saliente → NUNCA la nueva del destino.
    WITH cerradas AS (
      UPDATE public.matriculas
         SET estado = 'baja', fecha_baja = v_saliente_fin, motivo_baja = 'pasa de curso'
       WHERE curso_academico_id = v_saliente_id
         AND estado = 'activa'
         AND fecha_baja IS NULL
         AND deleted_at IS NULL
      RETURNING 1
    )
    SELECT count(*) INTO v_matriculas_cerradas FROM cerradas;

    -- 9. profes_aulas VIEJAS del saliente → fecha_fin = fin de curso.
    WITH profes AS (
      UPDATE public.profes_aulas
         SET fecha_fin = v_saliente_fin
       WHERE curso_academico_id = v_saliente_id
         AND fecha_fin IS NULL
         AND deleted_at IS NULL
      RETURNING 1
    )
    SELECT count(*) INTO v_profes_cerrados FROM profes;

    -- 10a. Cerrar el curso saliente.
    UPDATE public.cursos_academicos SET estado = 'cerrado' WHERE id = v_saliente_id;
  END IF;

  -- 10b. Activar el curso destino.
  UPDATE public.cursos_academicos SET estado = 'activo' WHERE id = p_curso_destino_id;

  RETURN jsonb_build_object(
    'curso_destino_id', p_curso_destino_id,
    'curso_saliente_id', v_saliente_id,
    'cerrado', true,
    'ya_activo', false,
    'fecha_fin', v_saliente_fin,
    'finalizados', v_finalizados,
    'familias_revocadas', v_familias_revocadas,
    'matriculas_continuan_cerradas', v_matriculas_cerradas,
    'profes_aulas_cerrados', v_profes_cerrados
  );
END $function$;

-- ---- Guarda posterior ----
DO $posterior$
DECLARE n int; v_src text;
BEGIN
  -- Las dos que leen «sin destino» pasan por la regla, y por ninguna otra cosa que la escriba.
  SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') INTO v_src
    FROM pg_proc WHERE oid = to_regprocedure('public.cerrar_curso(uuid)');
  IF v_src NOT LIKE '%FROM privado.ninos_sin_resolver(p_curso_destino_id)%'
     OR v_src NOT LIKE '%HINT = ''incompletos''%' THEN
    RAISE EXCEPTION 'guarda posterior: cerrar_curso no pregunta a la regla';
  END IF;
  SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') INTO v_src
    FROM pg_proc WHERE oid = to_regprocedure('public.ninos_sin_resolver_rollover(uuid)');
  IF v_src NOT LIKE '%FROM privado.ninos_sin_resolver(p_curso_destino_id)%' THEN
    RAISE EXCEPTION 'guarda posterior: ninos_sin_resolver_rollover no pregunta a la regla';
  END IF;
  -- Permisos: la regla, de nadie; la pantalla, solo authenticated; el cierre, como estaba.
  IF has_function_privilege('authenticated', 'privado.ninos_sin_resolver(uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.ninos_sin_resolver(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'privado.ninos_sin_resolver(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'guarda posterior: alguien ejecuta privado.ninos_sin_resolver';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.ninos_sin_resolver_rollover(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.ninos_sin_resolver_rollover(uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.ninos_sin_resolver_rollover(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'guarda posterior: permisos de ninos_sin_resolver_rollover';
  END IF;
  SELECT count(*) INTO n FROM pg_proc
   WHERE oid = to_regprocedure('public.cerrar_curso(uuid)') AND prosecdef
     AND has_function_privilege('authenticated', oid, 'EXECUTE')
     AND has_function_privilege('service_role', oid, 'EXECUTE')
     AND NOT has_function_privilege('anon', oid, 'EXECUTE');
  IF n <> 1 THEN RAISE EXCEPTION 'guarda posterior: cerrar_curso cambió de forma o de permisos'; END IF;
END
$posterior$;
