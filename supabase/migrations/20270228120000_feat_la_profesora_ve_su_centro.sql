-- La profesora ve su centro (spec docs/specs/profesora-ve-su-centro.md; decisiones del 2026-12-16 en
-- docs/specs/fallos-leidos-c/decisiones/).
--
-- 1. UNA definición de «niño de mis aulas»: `privado.asignaciones_con_nino(niño)`. Matrícula `activa` sin baja ni
--    borrar, asignación viva en su aula y su curso, rol `profe` vivo en el centro, y ese curso = el curso ACTIVO del
--    centro. `es_profe_de_nino` (36 políticas, 12 funciones) y `es_redactor_de_nino` (la misma con la categoría)
--    pasan a leerla. Antes no miraban el curso activo: tras cerrar un curso sin cerrar sus matrículas, la
--    profesora seguía escribiendo la agenda, la asistencia y los mensajes de los niños del curso cerrado.
--    Reescritas desde su definición VIVA (guarda de md5 normalizado).
-- 2. Un curso que deja de estar activo para pasar a cerrado cierra sus matrículas `activa` y sus asignaciones
--    abiertas, como hace `cerrar_curso` (que ya lo hace antes: aquí encuentra 0 filas). Medido el 2026-12-16: el
--    botón «Activar» de /admin/cursos (`activarCurso`) cierra el curso activo con un UPDATE y dejaba las dos cosas
--    abiertas. El trigger vale para cualquier camino que lo cierre.
-- 3. Cuatro funciones de lectura para la profesora, que solo añaden: ninguna política ni GRANT de tabla cambia.
--    `estructura_del_centro`, `familias_de_mis_aulas`, `ficha_nino_de_mi_aula` y `tutores_de_nino_de_mi_aula`.
--    Devuelven las columnas decididas y ninguna más; a quien no toca, 42501.
--
-- La aplica el responsable por SQL Editor. Sin BEGIN ni COMMIT. Orden con la app: ANTES del despliegue (la app de
-- antes no llama a las funciones nuevas).

-- ============================================================================ guarda previa
DO $guarda_previa$
BEGIN
  IF to_regprocedure('privado.asignaciones_con_nino(uuid)') IS NOT NULL
     OR to_regprocedure('privado.cerrar_lo_del_curso_cerrado()') IS NOT NULL
     OR to_regprocedure('public.estructura_del_centro(uuid)') IS NOT NULL
     OR to_regprocedure('public.familias_de_mis_aulas(uuid)') IS NOT NULL
     OR to_regprocedure('public.ficha_nino_de_mi_aula(uuid)') IS NOT NULL
     OR to_regprocedure('public.tutores_de_nino_de_mi_aula(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'ya aplicada: existe alguna de las funciones nuevas';
  END IF;
  -- Lo que se reescribe es lo que hay, y lo que se llama no ha cambiado (md5 de la lógica, sin \r ni comentarios).
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.es_profe_de_nino(uuid)')) IS DISTINCT FROM 'ba3d64df31679c8cf1408b7446b69798' THEN
    RAISE EXCEPTION 'es_profe_de_nino no es la leída';
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.es_redactor_de_nino(uuid)')) IS DISTINCT FROM '75af6e52bd948617acbffa9bb6fc0626' THEN
    RAISE EXCEPTION 'es_redactor_de_nino no es la leída';
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.es_profe_en_centro(uuid)')) IS DISTINCT FROM '529a7048689278ad679a9225e2f4e1e1' THEN
    RAISE EXCEPTION 'es_profe_en_centro no es la leída';
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.curso_activo_de_centro(uuid)')) IS DISTINCT FROM '309c0ea877ab52742d8e3365c106fc1a' THEN
    RAISE EXCEPTION 'curso_activo_de_centro no es la leída';
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.cerrar_curso(uuid)')) IS DISTINCT FROM '04e7211ce34a7c025bc25de76ad865d5' THEN
    RAISE EXCEPTION 'cerrar_curso no es la leída';
  END IF;
  -- Lo que las funciones nuevas NO abren: la sesión sigue sin leer estas columnas.
  IF has_column_privilege('authenticated', 'public.ninos', 'dni', 'SELECT')
     OR has_column_privilege('authenticated', 'public.ninos', 'direccion_calle', 'SELECT')
     OR has_column_privilege('authenticated', 'public.familia_tutores', 'dni_numero', 'SELECT')
     OR has_column_privilege('authenticated', 'public.familia_tutores', 'telefono', 'SELECT') THEN
    RAISE EXCEPTION 'guarda previa: authenticated ya lee alguna columna cerrada de ninos o familia_tutores';
  END IF;
END
$guarda_previa$;

-- ============================================================================ 1. una sola definición
-- Las categorías de las asignaciones de la sesión que hacen de este niño uno «de mis aulas». Sin filas: no lo es.
CREATE FUNCTION privado.asignaciones_con_nino(p_nino_id uuid)
 RETURNS SETOF public.tipo_personal_aula
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT pa.tipo_personal_aula
    FROM public.matriculas m
    JOIN public.profes_aulas pa
      ON pa.aula_id = m.aula_id
     AND pa.curso_academico_id = m.curso_academico_id
   WHERE m.nino_id = p_nino_id
     AND m.fecha_baja IS NULL AND m.deleted_at IS NULL AND m.estado = 'activa'
     AND pa.profe_id = auth.uid()
     AND pa.fecha_fin IS NULL AND pa.deleted_at IS NULL
     AND public.es_profe_en_centro(privado.centro_de_aula(pa.aula_id))
     AND pa.curso_academico_id = public.curso_activo_de_centro(privado.centro_de_aula(pa.aula_id));
$function$;
REVOKE ALL ON FUNCTION privado.asignaciones_con_nino(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.es_profe_de_nino(p_nino_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM privado.asignaciones_con_nino(p_nino_id));
$function$;

CREATE OR REPLACE FUNCTION public.es_redactor_de_nino(p_nino_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM privado.asignaciones_con_nino(p_nino_id) t
                  WHERE t IN ('coordinadora', 'profesora'));
$function$;

-- ============================================================================ 2. el curso que se cierra
CREATE FUNCTION privado.cerrar_lo_del_curso_cerrado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- Lo mismo que cerrar_curso (pasos 8 y 9) sobre el curso que sale: sus matrículas activas y sus asignaciones
  -- abiertas, con la fecha de fin del curso. GREATEST: el CHECK de las dos tablas pide fin >= inicio.
  UPDATE public.matriculas
     SET estado = 'baja', fecha_baja = GREATEST(OLD.fecha_fin, fecha_alta), motivo_baja = 'cierre de curso'
   WHERE curso_academico_id = OLD.id
     AND estado = 'activa'
     AND fecha_baja IS NULL
     AND deleted_at IS NULL;
  UPDATE public.profes_aulas
     SET fecha_fin = GREATEST(OLD.fecha_fin, fecha_inicio)
   WHERE curso_academico_id = OLD.id
     AND fecha_fin IS NULL
     AND deleted_at IS NULL;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION privado.cerrar_lo_del_curso_cerrado() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER cursos_cierra_lo_del_curso_cerrado
  AFTER UPDATE OF estado ON public.cursos_academicos
  FOR EACH ROW
  WHEN (OLD.estado = 'activo' AND NEW.estado = 'cerrado')
  EXECUTE FUNCTION privado.cerrar_lo_del_curso_cerrado();

-- ============================================================================ 3. lo que lee la profesora
-- Todas las aulas del curso activo del centro, con quién está en cada una y su categoría. A la profesora y a la
-- Dirección del centro; a cualquier otro, 42501. Un aula sin nadie, una fila con persona y categoría NULL.
CREATE FUNCTION public.estructura_del_centro(p_centro_id uuid)
 RETURNS TABLE(aula_id uuid, aula_nombre text, persona_nombre text, tipo_personal_aula public.tipo_personal_aula)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE v_curso uuid;
BEGIN
  IF auth.uid() IS NULL
     OR NOT (public.es_profe_en_centro(p_centro_id) OR public.es_admin(p_centro_id)) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  v_curso := public.curso_activo_de_centro(p_centro_id);
  RETURN QUERY
  SELECT a.id, a.nombre, p.nombre_completo, p.tipo_personal_aula
    FROM public.aulas a
    JOIN public.aulas_curso ac ON ac.aula_id = a.id AND ac.curso_academico_id = v_curso
    LEFT JOIN LATERAL (
      SELECT u.nombre_completo, pa.tipo_personal_aula
        FROM public.profes_aulas pa
        JOIN public.usuarios u ON u.id = pa.profe_id AND u.deleted_at IS NULL
       WHERE pa.aula_id = a.id AND pa.curso_academico_id = v_curso
         AND pa.fecha_fin IS NULL AND pa.deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM public.roles_usuario r
                      WHERE r.usuario_id = pa.profe_id AND r.centro_id = p_centro_id AND r.deleted_at IS NULL)
    ) p ON true
   WHERE a.centro_id = p_centro_id AND a.deleted_at IS NULL
   ORDER BY a.nombre, a.id, p.tipo_personal_aula, p.nombre_completo;
END
$function$;
REVOKE ALL ON FUNCTION public.estructura_del_centro(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estructura_del_centro(uuid) TO authenticated, service_role;

-- Los niños de mis aulas del centro, con sus tutores legales: nombre, parentesco y teléfono. Sin correo, sin
-- dirección, sin autorizados. A quien no es profesora del centro, 42501; a la que no tiene niños, 0 filas.
CREATE FUNCTION public.familias_de_mis_aulas(p_centro_id uuid)
 RETURNS TABLE(aula_id uuid, aula_nombre text, nino_id uuid, nino_nombre text, nino_apellidos text,
               tutor_nombre text, parentesco public.parentesco, telefono text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
BEGIN
  IF auth.uid() IS NULL OR NOT public.es_profe_en_centro(p_centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id, a.nombre, n.id, n.nombre, n.apellidos, u.nombre_completo, v.parentesco, ft.telefono
    FROM public.ninos n
    JOIN public.matriculas m
      ON m.nino_id = n.id AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
     AND m.curso_academico_id = public.curso_activo_de_centro(p_centro_id)
    JOIN public.aulas a ON a.id = m.aula_id
    LEFT JOIN public.vinculos_familiares v
      ON v.nino_id = n.id AND v.deleted_at IS NULL
     AND v.tipo_vinculo IN ('tutor_legal_principal', 'tutor_legal_secundario')
    LEFT JOIN public.usuarios u ON u.id = v.usuario_id
    LEFT JOIN public.familia_tutores ft
      ON ft.familia_id = n.familia_id AND ft.usuario_id = v.usuario_id AND ft.deleted_at IS NULL
   WHERE n.centro_id = p_centro_id AND n.deleted_at IS NULL
     AND EXISTS (SELECT 1 FROM privado.asignaciones_con_nino(n.id))
   ORDER BY a.nombre, a.id, n.nombre, n.id, v.tipo_vinculo;
END
$function$;
REVOKE ALL ON FUNCTION public.familias_de_mis_aulas(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.familias_de_mis_aulas(uuid) TO authenticated, service_role;

-- Lo que la ficha de la profesora añade a lo que ya lee: el domicilio, el estado civil y los hermanos. De un niño
-- que no es de mis aulas, 42501, sin distinguir si existe.
CREATE FUNCTION public.ficha_nino_de_mi_aula(p_nino_id uuid)
 RETURNS TABLE(direccion_calle text, direccion_numero text, direccion_cp text, direccion_ciudad text,
               direccion_provincia text, estado_civil_familia public.estado_civil, hermanos_total smallint,
               hermanos_lugar smallint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM privado.asignaciones_con_nino(p_nino_id)) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT n.direccion_calle, n.direccion_numero, n.direccion_cp, n.direccion_ciudad, n.direccion_provincia,
         n.estado_civil_familia, n.hermanos_total, n.hermanos_lugar
    FROM public.ninos n
   WHERE n.id = p_nino_id AND n.deleted_at IS NULL;
END
$function$;
REVOKE ALL ON FUNCTION public.ficha_nino_de_mi_aula(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ficha_nino_de_mi_aula(uuid) TO authenticated, service_role;

-- Los vínculos vivos del niño (tutores legales y autorizados) con nombre y parentesco. El teléfono y la dirección,
-- solo de los tutores legales, de su fila de familia_tutores en la familia del niño. Misma puerta que la ficha.
CREATE FUNCTION public.tutores_de_nino_de_mi_aula(p_nino_id uuid)
 RETURNS TABLE(nombre text, tipo_vinculo public.tipo_vinculo, parentesco public.parentesco,
               descripcion_parentesco text, telefono text, direccion_calle text, direccion_numero text,
               direccion_cp text, direccion_ciudad text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM privado.asignaciones_con_nino(p_nino_id)) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.nombre_completo, v.tipo_vinculo, v.parentesco, v.descripcion_parentesco,
         ft.telefono, ft.direccion_calle, ft.direccion_numero, ft.direccion_cp, ft.direccion_ciudad
    FROM public.vinculos_familiares v
    JOIN public.ninos n ON n.id = v.nino_id AND n.deleted_at IS NULL
    LEFT JOIN public.usuarios u ON u.id = v.usuario_id
    LEFT JOIN public.familia_tutores ft
      ON ft.familia_id = n.familia_id AND ft.usuario_id = v.usuario_id AND ft.deleted_at IS NULL
     AND v.tipo_vinculo IN ('tutor_legal_principal', 'tutor_legal_secundario')
   WHERE v.nino_id = p_nino_id AND v.deleted_at IS NULL
     AND v.tipo_vinculo IN ('tutor_legal_principal', 'tutor_legal_secundario', 'autorizado')
   ORDER BY v.tipo_vinculo, u.nombre_completo;
END
$function$;
REVOKE ALL ON FUNCTION public.tutores_de_nino_de_mi_aula(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tutores_de_nino_de_mi_aula(uuid) TO authenticated, service_role;

-- ============================================================================ guarda posterior
DO $guarda_posterior$
DECLARE v_n integer;
BEGIN
  -- Las dos comprobaciones viejas leen la definición única.
  IF (SELECT prosrc FROM pg_proc WHERE oid = 'public.es_profe_de_nino(uuid)'::regprocedure) !~ 'privado\.asignaciones_con_nino'
     OR (SELECT prosrc FROM pg_proc WHERE oid = 'public.es_redactor_de_nino(uuid)'::regprocedure) !~ 'privado\.asignaciones_con_nino' THEN
    RAISE EXCEPTION 'guarda posterior: es_profe_de_nino o es_redactor_de_nino no leen asignaciones_con_nino';
  END IF;
  -- Ninguna otra función lleva su propia copia de la definición (matrículas JOIN asignaciones de la sesión).
  SELECT count(*) INTO v_n
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname IN ('public', 'privado')
     AND p.oid <> 'privado.asignaciones_con_nino(uuid)'::regprocedure
     AND regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~* 'join\s+public\.profes_aulas\s+pa\s+on\s+pa\.aula_id\s*=\s*m\.aula_id';
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'guarda posterior: % funciones con su propia definición de «niño de mis aulas»', v_n;
  END IF;
  -- Las cuatro: SECURITY DEFINER, search_path vacío, anon sin EXECUTE, authenticated con él.
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.oid IN ('public.estructura_del_centro(uuid)'::regprocedure, 'public.familias_de_mis_aulas(uuid)'::regprocedure,
                   'public.ficha_nino_de_mi_aula(uuid)'::regprocedure, 'public.tutores_de_nino_de_mi_aula(uuid)'::regprocedure)
     AND p.prosecdef AND p.proconfig = ARRAY['search_path=""']
     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
     AND has_function_privilege('authenticated', p.oid, 'EXECUTE');
  IF v_n <> 4 THEN
    RAISE EXCEPTION 'guarda posterior: % de las 4 funciones nuevas con la forma pedida', v_n;
  END IF;
  -- Ni una columna de más: la salida exacta de cada una.
  IF pg_get_function_result('public.estructura_del_centro(uuid)'::regprocedure)
       <> 'TABLE(aula_id uuid, aula_nombre text, persona_nombre text, tipo_personal_aula tipo_personal_aula)'
     OR pg_get_function_result('public.familias_de_mis_aulas(uuid)'::regprocedure)
       <> 'TABLE(aula_id uuid, aula_nombre text, nino_id uuid, nino_nombre text, nino_apellidos text, tutor_nombre text, parentesco parentesco, telefono text)'
     OR pg_get_function_result('public.ficha_nino_de_mi_aula(uuid)'::regprocedure)
       <> 'TABLE(direccion_calle text, direccion_numero text, direccion_cp text, direccion_ciudad text, direccion_provincia text, estado_civil_familia estado_civil, hermanos_total smallint, hermanos_lugar smallint)'
     OR pg_get_function_result('public.tutores_de_nino_de_mi_aula(uuid)'::regprocedure)
       <> 'TABLE(nombre text, tipo_vinculo tipo_vinculo, parentesco parentesco, descripcion_parentesco text, telefono text, direccion_calle text, direccion_numero text, direccion_cp text, direccion_ciudad text)' THEN
    RAISE EXCEPTION 'guarda posterior: la salida de alguna función nueva no es la escrita';
  END IF;
  -- Ninguna tabla se abre.
  IF has_column_privilege('authenticated', 'public.ninos', 'dni', 'SELECT')
     OR has_column_privilege('authenticated', 'public.ninos', 'direccion_calle', 'SELECT')
     OR has_column_privilege('authenticated', 'public.familia_tutores', 'dni_numero', 'SELECT')
     OR has_column_privilege('authenticated', 'public.familia_tutores', 'telefono', 'SELECT') THEN
    RAISE EXCEPTION 'guarda posterior: authenticated lee alguna columna cerrada';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.cursos_academicos'::regclass
                    AND tgname = 'cursos_cierra_lo_del_curso_cerrado' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'guarda posterior: falta el trigger del curso que se cierra';
  END IF;
END
$guarda_posterior$;
