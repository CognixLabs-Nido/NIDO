-- =============================================================================
-- Pasar de curso: los niños activos del curso, leídos por una función (docs/specs/fallos-leidos-c/decisiones/
-- 2026-11-30-d11-de-cerrar-curso-se-mide.md, 2026-11-30-d11-el-filtro-por-centro-es-el-arreglo.md y
-- 2026-12-01-d11-antes-que-la-etiqueta-y-el-filtro-es-obligatorio.md).
-- -----------------------------------------------------------------------------
-- La pantalla de pasar de curso leía las matrículas activas con su niño embebido usando la sesión de Dirección, y la
-- policy de `ninos` se evaluaba fila a fila. Con un centro grande y justo después de meter muchas matrículas de golpe,
-- el planificador, con estadísticas viejas, recorría `ninos` entera por cada matrícula: cerca de un millón de
-- llamadas a la policy, por encima del límite de 8 s de `authenticated`, y la pantalla le daba error a la directora.
--
--   ninos_activos_del_curso(curso): los niños DEL CENTRO DEL CURSO con matrícula activa en ese curso (sin baja ni
--     borrada, y el niño sin borrar), con el aula de su matrícula. El filtro por centro es la regla de Jose (nada
--     cruza entre centros), no una opción de rendimiento: un niño de otro centro no sale nunca, ni su nombre. Comprueba UNA vez que quien llama es Dirección del centro del curso
--     (es_admin) o el servidor (service_role); a cualquier otro, 42501. Solo lee.
--
-- Las filas siguen sometidas al límite de la API (1000): quien llama pide el recuento exacto y no sigue con una
-- lista cortada, como antes.
--
--   Sin ORDER BY: el orden en que salen las filas depende del plan; la pantalla ordena en memoria (apellidos,
--     nombre, id). La lectura con la sesión de antes tampoco ordenaba.
--
--   idx_matriculas_curso: `matriculas` no tenía índice por curso, y esta lectura (y `ninos_sin_resolver`, y las
--     pendientes del destino) filtran justo por ahí. Lleva el predicado de la lectura (`fecha_baja IS NULL AND
--     deleted_at IS NULL`): con las estadísticas de las dos tablas tomadas vacías, el índice que solo llevaba
--     `deleted_at IS NULL` perdía frente a idx_matricula_activa_unica (nino_id, curso_academico_id), recorrida
--     entera con el curso sobre su 2.ª columna. En `ninos` no hace falta ninguno nuevo: el join va por `ninos_pkey`
--     y el filtro por centro, por `idx_ninos_centro`. Medido en la BD efímera (2026-12-01, base de 50 000 niños
--     alrededor de un centro de 150; decisión 2026-12-01-d11-v5b-es-el-arreglo.md): con las estadísticas al día y
--     con las de las dos tablas tomadas vacías, plano, 0,2–2,4 ms, sin recorrer entera ninguna tabla.
--
--   Lo que NO cubre, a propósito: con `ninos` analizada vacía y la tabla ya llena, el planificador cree que tiene 1
--     fila y recorre `ninos_pkey` entera (14–25 ms a 50 000). Ningún índice ni forma de la consulta lo evita (medido
--     con cuatro variantes; una lectura en dos pasos se enfrentaría al mismo empate). Ese estado solo lo produce la
--     base del CI: en producción el autovacuum (1 min, umbral 50 filas + 10 %) no lo deja durar más de un ciclo, y su
--     coste está lejos del límite de 8 s.
-- =============================================================================

-- Guarda de entrada: el nombre es nuevo y lo que se lee está como se leyó.
DO $guarda$
DECLARE
  v_md5 text;
  v_n   int;
BEGIN
  IF to_regprocedure('public.ninos_activos_del_curso(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'ninos_activos_del_curso ya existe';
  END IF;
  IF to_regclass('public.idx_matriculas_curso') IS NOT NULL THEN
    RAISE EXCEPTION 'idx_matriculas_curso ya existe';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
              WHERE i.indrelid = 'public.matriculas'::regclass AND a.attname = 'curso_academico_id') THEN
    RAISE EXCEPTION 'matriculas ya tiene un índice que empieza por curso_academico_id: se mira antes de añadir otro';
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.es_admin(uuid)');
  IF v_md5 IS DISTINCT FROM 'da96f192cef9402cf0618ea2cbd82902' THEN
    RAISE EXCEPTION 'ninos_activos_del_curso: es_admin no es la leída: %', v_md5;
  END IF;
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE (table_schema, table_name, column_name) IN (
     ('public', 'cursos_academicos', 'id'), ('public', 'cursos_academicos', 'centro_id'),
     ('public', 'matriculas', 'nino_id'), ('public', 'matriculas', 'aula_id'),
     ('public', 'matriculas', 'curso_academico_id'), ('public', 'matriculas', 'estado'),
     ('public', 'matriculas', 'fecha_baja'), ('public', 'matriculas', 'deleted_at'),
     ('public', 'ninos', 'id'), ('public', 'ninos', 'nombre'), ('public', 'ninos', 'apellidos'),
     ('public', 'ninos', 'fecha_nacimiento'), ('public', 'ninos', 'deleted_at'), ('public', 'ninos', 'centro_id'));
  IF v_n <> 14 THEN
    RAISE EXCEPTION 'ninos_activos_del_curso: falta alguna de las 14 columnas que lee: %', v_n;
  END IF;
END
$guarda$;

CREATE FUNCTION public.ninos_activos_del_curso(p_curso_id uuid)
 RETURNS TABLE (nino_id uuid, nombre text, apellidos text, fecha_nacimiento date, aula_origen_id uuid)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE
  v_centro uuid;
BEGIN
  SELECT c.centro_id INTO v_centro FROM public.cursos_academicos c WHERE c.id = p_curso_id;
  IF NOT (COALESCE(auth.role(), '') = 'service_role' OR (v_centro IS NOT NULL AND public.es_admin(v_centro))) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT n.id, n.nombre, n.apellidos, n.fecha_nacimiento, m.aula_id
    FROM public.matriculas m
    JOIN public.ninos n ON n.id = m.nino_id
   WHERE m.curso_academico_id = p_curso_id
     AND m.estado = 'activa'
     AND m.fecha_baja IS NULL
     AND m.deleted_at IS NULL
     AND n.deleted_at IS NULL
     AND n.centro_id = v_centro;
END
$function$;

-- Nace con EXECUTE para anon y authenticated (los privilegios por defecto de Supabase): se quita todo y se da a quien
-- toca. authenticated la ejecuta, pero dentro solo pasa Dirección del centro.
REVOKE ALL ON FUNCTION public.ninos_activos_del_curso(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ninos_activos_del_curso(uuid) TO authenticated, service_role;

-- El índice que faltaba, con el predicado de la lectura (V5b).
CREATE INDEX idx_matriculas_curso ON public.matriculas (curso_academico_id) WHERE fecha_baja IS NULL AND deleted_at IS NULL;

-- Guarda de salida: la función es la de este fichero y solo la ejecuta quien toca.
DO $guarda$
DECLARE
  v_md5 text;
BEGIN
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.ninos_activos_del_curso(uuid)');
  IF v_md5 IS DISTINCT FROM '929308f932eee71b2ab18dd4348f03a0' THEN
    RAISE EXCEPTION 'ninos_activos_del_curso no quedó como este fichero: %', v_md5;
  END IF;
  IF has_function_privilege('anon', 'public.ninos_activos_del_curso(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.ninos_activos_del_curso(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.ninos_activos_del_curso(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'ninos_activos_del_curso: permisos distintos de los previstos';
  END IF;
  IF (SELECT provolatile FROM pg_proc WHERE oid = to_regprocedure('public.ninos_activos_del_curso(uuid)')) <> 's' THEN
    RAISE EXCEPTION 'ninos_activos_del_curso no es STABLE';
  END IF;
  IF to_regclass('public.idx_matriculas_curso') IS NULL THEN
    RAISE EXCEPTION 'idx_matriculas_curso no existe';
  ELSIF pg_get_indexdef(to_regclass('public.idx_matriculas_curso'))
     IS DISTINCT FROM 'CREATE INDEX idx_matriculas_curso ON public.matriculas USING btree (curso_academico_id) WHERE ((fecha_baja IS NULL) AND (deleted_at IS NULL))' THEN
    RAISE EXCEPTION 'idx_matriculas_curso no quedó como este fichero: %', pg_get_indexdef(to_regclass('public.idx_matriculas_curso'));
  END IF;
  RAISE NOTICE 'guarda de salida: ninos_activos_del_curso e idx_matriculas_curso en su sitio';
END
$guarda$;
