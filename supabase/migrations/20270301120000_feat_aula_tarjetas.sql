-- La pantalla del aula con tarjetas (spec docs/specs/aula-tarjetas.md; decisiones del 2026-12-18 en
-- docs/specs/fallos-leidos-c/decisiones/).
--
-- Dos funciones de lectura, que solo añaden: ninguna política, GRANT de tabla ni función existente cambia.
--
-- 1. `familias_del_aula(aula)`: las familias de UN aula, con las columnas de `familias_de_mis_aulas`. La lee quien
--    tiene asignación viva en esa aula, en cualquier categoría (coordinadora, profesora, técnico, apoyo), o la
--    Dirección del centro del aula. Asignación viva = `es_profe_de_aula`. Otra profesora del centro sin asignación en
--    esa aula, no: 42501 (decisión del 2026-12-18, «asignación viva en el aula, o Dirección del centro»).
-- 2. `listado_pase_servicios_aula(aula, fecha)`: las filas de `listado_pase_servicios` del centro del aula que son de
--    esa aula. La puerta y la regla de las mensuales siguen en la función del centro, que esta no repite. Acotar al
--    aula es que la consulta traiga solo lo del aula, no que la pantalla filtre lo del centro (decisión del
--    2026-12-18).
--
-- La aplica el responsable por SQL Editor. Sin BEGIN ni COMMIT. Orden con la app: ANTES del despliegue (la app de
-- antes no llama a las funciones nuevas).

-- ============================================================================ guarda previa
DO $guarda_previa$
BEGIN
  IF to_regprocedure('public.familias_del_aula(uuid)') IS NOT NULL
     OR to_regprocedure('public.listado_pase_servicios_aula(uuid,date)') IS NOT NULL THEN
    RAISE EXCEPTION 'ya aplicada: existe alguna de las funciones nuevas';
  END IF;
  -- Las funciones que las nuevas llaman son las leídas (md5 normalizado: sin CR, sin comentarios, espacios
  -- colapsados).
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.es_profe_de_aula(uuid)')) IS DISTINCT FROM '71873884f39dbc20dd924820b5b73e46' THEN
    RAISE EXCEPTION 'es_profe_de_aula no es la leída';
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.es_admin(uuid)')) IS DISTINCT FROM 'da96f192cef9402cf0618ea2cbd82902' THEN
    RAISE EXCEPTION 'es_admin no es la leída';
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('privado.centro_de_aula(uuid)')) IS DISTINCT FROM '131b28282d462284256c2a580ca29b61' THEN
    RAISE EXCEPTION 'centro_de_aula no es la leída';
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.curso_activo_de_centro(uuid)')) IS DISTINCT FROM '309c0ea877ab52742d8e3365c106fc1a' THEN
    RAISE EXCEPTION 'curso_activo_de_centro no es la leída';
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.listado_pase_servicios(uuid,date)')) IS DISTINCT FROM '3907a829feabd78e2e34775c955a6840' THEN
    RAISE EXCEPTION 'listado_pase_servicios no es la leída';
  END IF;
  -- Lo que las funciones nuevas NO abren: la sesión sigue sin leer estas columnas.
  IF has_column_privilege('authenticated', 'public.familia_tutores', 'telefono', 'SELECT')
     OR has_column_privilege('authenticated', 'public.ninos', 'dni', 'SELECT') THEN
    RAISE EXCEPTION 'guarda previa: authenticated ya lee alguna columna cerrada de ninos o familia_tutores';
  END IF;
END
$guarda_previa$;

-- ============================================================================ 1. las familias de un aula
-- Los niños con matrícula activa en el aula en el curso activo de su centro, cada uno con sus tutores legales
-- (nombre, parentesco y teléfono). Un niño sin tutores sale con el tutor a NULL. Las mismas columnas que
-- `familias_de_mis_aulas`, para que la app las lea igual.
CREATE FUNCTION public.familias_del_aula(p_aula_id uuid)
 RETURNS TABLE(aula_id uuid, aula_nombre text, nino_id uuid, nino_nombre text, nino_apellidos text,
               tutor_nombre text, parentesco public.parentesco, telefono text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE
  v_centro uuid := privado.centro_de_aula(p_aula_id);
BEGIN
  -- Un aula que no existe no tiene centro: 42501, sin distinguir si existe.
  IF auth.uid() IS NULL OR v_centro IS NULL
     OR NOT (public.es_profe_de_aula(p_aula_id) OR public.es_admin(v_centro)) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id, a.nombre, n.id, n.nombre, n.apellidos, u.nombre_completo, v.parentesco, ft.telefono
    FROM public.aulas a
    JOIN public.matriculas m
      ON m.aula_id = a.id AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
     AND m.curso_academico_id = public.curso_activo_de_centro(v_centro)
    JOIN public.ninos n ON n.id = m.nino_id AND n.centro_id = v_centro AND n.deleted_at IS NULL
    LEFT JOIN public.vinculos_familiares v
      ON v.nino_id = n.id AND v.deleted_at IS NULL
     AND v.tipo_vinculo IN ('tutor_legal_principal', 'tutor_legal_secundario')
    LEFT JOIN public.usuarios u ON u.id = v.usuario_id
    LEFT JOIN public.familia_tutores ft
      ON ft.familia_id = n.familia_id AND ft.usuario_id = v.usuario_id AND ft.deleted_at IS NULL
   WHERE a.id = p_aula_id
   ORDER BY n.nombre, n.id, v.tipo_vinculo;
END
$function$;
REVOKE ALL ON FUNCTION public.familias_del_aula(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.familias_del_aula(uuid) TO authenticated, service_role;
COMMENT ON FUNCTION public.familias_del_aula(uuid) IS
  'Las familias de un aula (2026-12-18): quien tiene asignación viva en ella (es_profe_de_aula, cualquier categoría) o la Dirección de su centro. A cualquier otro, 42501.';

-- ============================================================================ 2. el pase de servicios de un aula
CREATE FUNCTION public.listado_pase_servicios_aula(p_aula_id uuid, p_fecha date DEFAULT NULL)
 RETURNS TABLE(nino_id uuid, nombre text, apellidos text, aula_id uuid, aula_nombre text,
               mensuales public.servicio_diario[], pedidos jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  -- La puerta (Dirección o profe del centro; con el centro NULL, 42501) y la regla de las mensuales son las de
  -- `listado_pase_servicios`: aquí solo se acota al aula.
  SELECT l.nino_id, l.nombre, l.apellidos, l.aula_id, l.aula_nombre, l.mensuales, l.pedidos
    FROM public.listado_pase_servicios(privado.centro_de_aula(p_aula_id), p_fecha) l
   WHERE l.aula_id = p_aula_id;
$function$;
REVOKE ALL ON FUNCTION public.listado_pase_servicios_aula(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listado_pase_servicios_aula(uuid, date) TO authenticated;
COMMENT ON FUNCTION public.listado_pase_servicios_aula(uuid, date) IS
  'El pase de servicios de un aula (2026-12-18): las filas de listado_pase_servicios de ese aula. Misma puerta.';

-- ============================================================================ guarda posterior
DO $guarda_posterior$
DECLARE v_n integer;
BEGIN
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.oid IN ('public.familias_del_aula(uuid)'::regprocedure,
                   'public.listado_pase_servicios_aula(uuid,date)'::regprocedure)
     AND p.prosecdef AND p.proconfig = ARRAY['search_path=""']
     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
     AND has_function_privilege('authenticated', p.oid, 'EXECUTE');
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'guarda posterior: % de las 2 funciones nuevas con la forma pedida', v_n;
  END IF;
  IF pg_get_function_result('public.familias_del_aula(uuid)'::regprocedure)
       <> 'TABLE(aula_id uuid, aula_nombre text, nino_id uuid, nino_nombre text, nino_apellidos text, tutor_nombre text, parentesco parentesco, telefono text)'
     OR pg_get_function_result('public.listado_pase_servicios_aula(uuid,date)'::regprocedure)
       <> pg_get_function_result('public.listado_pase_servicios(uuid,date)'::regprocedure) THEN
    RAISE EXCEPTION 'guarda posterior: la salida de alguna función nueva no es la escrita';
  END IF;
  -- La puerta de las familias lee las dos condiciones decididas, y ninguna otra.
  IF (SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') FROM pg_proc
       WHERE oid = 'public.familias_del_aula(uuid)'::regprocedure)
     !~ 'NOT \(public\.es_profe_de_aula\(p_aula_id\) OR public\.es_admin\(v_centro\)\)' THEN
    RAISE EXCEPTION 'guarda posterior: la puerta de familias_del_aula no es la decidida';
  END IF;
  IF has_column_privilege('authenticated', 'public.familia_tutores', 'telefono', 'SELECT')
     OR has_column_privilege('authenticated', 'public.ninos', 'dni', 'SELECT') THEN
    RAISE EXCEPTION 'guarda posterior: authenticated lee alguna columna cerrada';
  END IF;
END
$guarda_posterior$;
