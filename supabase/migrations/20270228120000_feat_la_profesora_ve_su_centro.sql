-- La profesora ve su centro (spec docs/specs/profesora-ve-su-centro.md; decisiones del 2026-12-16 en
-- docs/specs/fallos-leidos-c/decisiones/).
--
-- 1. UNA definición de «niño de mis aulas»: `privado.asignaciones_con_nino(niño)`. Matrícula `activa` sin baja ni
--    borrar, asignación viva en su aula y su curso, rol `profe` vivo en el centro, y ese curso = el curso ACTIVO del
--    centro. `es_profe_de_nino` (36 políticas, 12 funciones) y `es_redactor_de_nino` (la misma con la categoría)
--    pasan a leerla. Antes no miraban el curso activo: tras cerrar un curso sin cerrar sus matrículas, la
--    profesora seguía escribiendo la agenda, la asistencia y los mensajes de los niños del curso cerrado.
--    Reescritas desde su definición VIVA (guarda de md5 normalizado).
-- 2. La puerta del curso activo: un curso solo deja de ser el activo por `cerrar_curso` (decisión del 2026-12-16).
--    Un trigger rechaza con 42501 (HINT `pasar_de_curso`) que un curso activo y sin borrar cambie de estado o se
--    borre por deleted_at, venga de quien venga, salvo con el marcador local `app.cerrar_curso` = su id y hacia
--    `cerrado`. Lo pone `cerrar_curso`, reescrita desde su definición viva (guarda de md5), solo alrededor de su paso
--    10a. Medido el 2026-12-16: «Activar» (`activarCurso`) cerraba el activo con un UPDATE y dejaba sus matrículas y
--    asignaciones abiertas; la directora pasaba un curso de activo a planificado por la API, y la admin, de ahí a
--    cerrado. `cerrar_curso` ya cierra lo del curso saliente (pasos 8 y 9) antes de cerrarlo.
-- 3. Cuatro funciones de lectura para la profesora, que solo añaden: ninguna política ni GRANT de tabla cambia.
--    `estructura_del_centro`, `familias_de_mis_aulas`, `ficha_nino_de_mi_aula` y `tutores_de_nino_de_mi_aula`.
--    Devuelven las columnas decididas y ninguna más; a quien no toca, 42501.
-- 4. Ninguna matrícula viva en un centro sin curso activo (decisiones del 2026-12-17). Un trigger rechaza con 23514
--    (HINT `sin_curso_activo`) que una matrícula quede pendiente, lista o activa, sin baja ni borrar, si el centro de
--    su curso no tiene curso activo; a todos, también a service_role. Medido el 2026-12-17 (primer-activar PA3): una
--    sesión de Dirección creaba el niño y su propuesta en un centro sin curso activo, «Activar» no las pasaba a
--    activas y el centro arrancaba sin ese niño. Un centro solo está sin curso activo antes de su primer «Activar»
--    (la puerta del punto 2 impide que se quede sin él después), y el que crea la plataforma nace con el suyo.
--
-- La aplica el responsable por SQL Editor. Sin BEGIN ni COMMIT. Orden con la app: ANTES del despliegue (la app de
-- antes no llama a las funciones nuevas).

-- ============================================================================ guarda previa
DO $guarda_previa$
DECLARE v_n integer;
BEGIN
  IF to_regprocedure('privado.asignaciones_con_nino(uuid)') IS NOT NULL
     OR to_regprocedure('privado.curso_activo_sale_por_cerrar_curso()') IS NOT NULL
     OR to_regprocedure('public.estructura_del_centro(uuid)') IS NOT NULL
     OR to_regprocedure('public.familias_de_mis_aulas(uuid)') IS NOT NULL
     OR to_regprocedure('public.ficha_nino_de_mi_aula(uuid)') IS NOT NULL
     OR to_regprocedure('public.tutores_de_nino_de_mi_aula(uuid)') IS NOT NULL
     OR to_regprocedure('privado.matricula_viva_exige_curso_activo()') IS NOT NULL THEN
    RAISE EXCEPTION 'ya aplicada: existe alguna de las funciones nuevas';
  END IF;
  -- La regla del punto 4 no deja fuera nada que ya esté: 0 matrículas vivas en un centro sin curso activo.
  SELECT count(*) INTO v_n FROM public.matriculas m
    JOIN public.cursos_academicos k ON k.id = m.curso_academico_id
   WHERE m.estado IN ('pendiente', 'lista', 'activa') AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.cursos_academicos a
                      WHERE a.centro_id = k.centro_id AND a.estado = 'activo' AND a.deleted_at IS NULL);
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'guarda previa: % matrículas vivas en un centro sin curso activo', v_n;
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

-- ============================================================================ 2. la puerta del curso activo
-- A PROPÓSITO, también para postgres: la puerta no mira el rol. Cambiar el estado de un curso activo (o borrarlo por
-- deleted_at) fuera de cerrar_curso da 42501 HINT `pasar_de_curso` también desde el SQL Editor o una migración. No es
-- un error, y no se arregla apagando el trigger (decisión del 2026-12-17). Quien de verdad lo necesite lo hace como
-- cerrar_curso: en la misma transacción, set_config('app.cerrar_curso', <id del curso>, true) y hacia `cerrado`.
CREATE FUNCTION privado.curso_activo_sale_por_cerrar_curso()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.estado = 'activo' AND OLD.deleted_at IS NULL
     AND (NEW.estado IS DISTINCT FROM 'activo' OR NEW.deleted_at IS NOT NULL)
     AND NOT (current_setting('app.cerrar_curso', true) IS NOT DISTINCT FROM OLD.id::text
              AND NEW.estado = 'cerrado' AND NEW.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'un curso activo solo deja de serlo al pasar de curso'
      USING ERRCODE = '42501', HINT = 'pasar_de_curso';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION privado.curso_activo_sale_por_cerrar_curso() FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON FUNCTION privado.curso_activo_sale_por_cerrar_curso() IS
  'La puerta del curso activo (20270228120000, decisiones del 2026-12-16 y 2026-12-17): un curso solo deja de ser el activo por cerrar_curso. Rechaza con 42501 HINT pasar_de_curso a TODOS, también a postgres y a service_role, A PROPÓSITO: no es un error ni se arregla apagando el trigger. La única salida es el marcador local app.cerrar_curso = el id del curso, hacia cerrado, que pone cerrar_curso.';

CREATE TRIGGER cursos_activo_sale_por_cerrar_curso
  BEFORE UPDATE OF estado, deleted_at ON public.cursos_academicos
  FOR EACH ROW
  EXECUTE FUNCTION privado.curso_activo_sale_por_cerrar_curso();

-- cerrar_curso, la de 20270210120000 tal como está en producción (md5 en la guarda previa), con el marcador
-- alrededor del paso 10a y nada más.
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

    -- 10a. Cerrar el curso saliente. 20270228120000: con el marcador que la puerta del curso activo acepta
    --      (cursos_activo_sale_por_cerrar_curso), solo para este curso y solo para esta sentencia.
    PERFORM set_config('app.cerrar_curso', v_saliente_id::text, true);
    UPDATE public.cursos_academicos SET estado = 'cerrado' WHERE id = v_saliente_id;
    PERFORM set_config('app.cerrar_curso', '', true);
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
END 
$function$;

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

-- ============================================================================ 4. ninguna matrícula viva sin curso activo
-- A todos, también a service_role y a postgres: la regla no mira el rol. Solo comprueba la fila que queda viva; una
-- que sale (a baja, con fecha_baja o borrada) pasa siempre. cerrar_curso no choca: pasa las pendientes a activas con
-- el curso saliente aún activo, y entre cerrar el saliente y activar el destino no escribe matrículas.
CREATE FUNCTION privado.matricula_viva_exige_curso_activo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.estado IN ('pendiente', 'lista', 'activa') AND NEW.fecha_baja IS NULL AND NEW.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1
                       FROM public.cursos_academicos k
                       JOIN public.cursos_academicos a ON a.centro_id = k.centro_id
                      WHERE k.id = NEW.curso_academico_id
                        AND a.estado = 'activo' AND a.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'el centro no tiene curso activo: primero hay que activar el curso'
      USING ERRCODE = '23514', HINT = 'sin_curso_activo';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION privado.matricula_viva_exige_curso_activo() FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON FUNCTION privado.matricula_viva_exige_curso_activo() IS
  'Ninguna matrícula viva en un centro sin curso activo (20270228120000, decisiones del 2026-12-17): 23514 HINT sin_curso_activo, a todos. Un centro solo está sin curso activo antes de su primer «Activar»; la puerta del curso activo impide que se quede sin él después.';

CREATE TRIGGER matriculas_viva_exige_curso_activo
  BEFORE INSERT OR UPDATE ON public.matriculas
  FOR EACH ROW
  EXECUTE FUNCTION privado.matricula_viva_exige_curso_activo();

-- ============================================================================ guarda posterior
DO $guarda_posterior$
DECLARE v_n integer; v_src text;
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
  -- La puerta: un trigger BEFORE UPDATE, por fila, activo, con su función; y es el único trigger nuevo en cursos.
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.cursos_academicos'::regclass
                    AND t.tgname = 'cursos_activo_sale_por_cerrar_curso' AND NOT t.tgisinternal
                    AND t.tgenabled = 'O' AND t.tgtype = 19
                    AND t.tgfoid = 'privado.curso_activo_sale_por_cerrar_curso()'::regprocedure) THEN
    RAISE EXCEPTION 'guarda posterior: falta la puerta del curso activo';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.cursos_academicos'::regclass AND NOT tgisinternal) <> 3 THEN
    RAISE EXCEPTION 'guarda posterior: cursos_academicos no tiene los 3 triggers esperados';
  END IF;
  -- cerrar_curso pone el marcador dos veces, con su id justo antes de cerrar el saliente y vacío justo después; y
  -- sigue con su forma y sus permisos.
  SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') INTO v_src
    FROM pg_proc WHERE oid = 'public.cerrar_curso(uuid)'::regprocedure;
  IF (SELECT count(*) FROM regexp_matches(v_src, 'app\.cerrar_curso', 'g')) <> 2
     OR v_src !~ 'PERFORM set_config\(''app\.cerrar_curso'', v_saliente_id::text, true\);\s*UPDATE public\.cursos_academicos SET estado = ''cerrado'' WHERE id = v_saliente_id;\s*PERFORM set_config\(''app\.cerrar_curso'', '''', true\);' THEN
    RAISE EXCEPTION 'guarda posterior: cerrar_curso no pone el marcador alrededor del paso 10a';
  END IF;
  SELECT count(*) INTO v_n FROM pg_proc
   WHERE oid = 'public.cerrar_curso(uuid)'::regprocedure AND prosecdef AND proconfig = ARRAY['search_path=public']
     AND has_function_privilege('authenticated', oid, 'EXECUTE')
     AND has_function_privilege('service_role', oid, 'EXECUTE')
     AND NOT has_function_privilege('anon', oid, 'EXECUTE');
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'guarda posterior: cerrar_curso cambió de forma o de permisos';
  END IF;
  -- La regla del punto 4: BEFORE INSERT OR UPDATE, por fila, activa, con su función, SECURITY DEFINER.
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                  WHERE t.tgrelid = 'public.matriculas'::regclass
                    AND t.tgname = 'matriculas_viva_exige_curso_activo' AND NOT t.tgisinternal
                    AND t.tgenabled = 'O' AND t.tgtype = 23
                    AND t.tgfoid = 'privado.matricula_viva_exige_curso_activo()'::regprocedure
                    AND p.prosecdef AND p.proconfig = ARRAY['search_path=""']) THEN
    RAISE EXCEPTION 'guarda posterior: falta la regla de la matrícula viva sin curso activo';
  END IF;
END
$guarda_posterior$;
