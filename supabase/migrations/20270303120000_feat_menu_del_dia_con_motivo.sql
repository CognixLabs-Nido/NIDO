-- El menú de un día y, si no lo hay, por qué, en UNA respuesta (decisiones del 2026-12-19 en
-- docs/specs/fallos-leidos-c/decisiones/: «centro-y-menu-medidos-con-sesion-de-profesora…» y
-- «menu-del-dia-con-motivo-y-direccion-se-mide-antes-de-decidir»).
--
-- Antes, la app hacía dos lecturas: `menu_del_dia` (SECURITY DEFINER, 42501 a quien no es del centro) y, si
-- devolvía NULL, la plantilla del mes leída con la sesión, por la RLS. Si la RLS le negaba la plantilla a quien
-- sí pasa la primera, la segunda daba vacío SIN error y la pantalla decía «el menú de este mes no se ha
-- publicado». No pasaba porque las dos usaban la misma comprobación: una coincidencia, no una garantía.
--
-- `menu_del_dia_con_motivo(centro, fecha)` decide las tres cosas dentro, sin pasar por la RLS:
--   {"motivo": "menu", "menu": <fila de menu_dia>}
--   {"motivo": "sin_plantilla_publicada", "menu": null}
--   {"motivo": "dia_sin_menu", "menu": null}
-- A quien no es del centro (`pertenece_a_centro` o `es_admin`, lo mismo que `menu_del_dia` y que la política
-- de `plantillas_menu_mensual`), 42501. Sin sesión, 42501. Fecha o centro NULL, 22004. Así «no puedo leerlo»
-- solo puede llegar a la app como un error.
--
-- No abre nada: lo leen las mismas personas que hoy leen `menu_del_dia` y la plantilla. Ninguna política ni GRANT
-- de tabla cambia; `menu_del_dia` se queda como está. La aplica el responsable por SQL Editor. Sin BEGIN ni
-- COMMIT. Orden con la app: ANTES del despliegue (la app nueva llama a esta función).

-- ============================================================================ guarda previa
DO $guarda_previa$
BEGIN
  IF to_regprocedure('public.menu_del_dia_con_motivo(uuid, date)') IS NOT NULL THEN
    RAISE EXCEPTION 'ya aplicada: existe public.menu_del_dia_con_motivo(uuid, date)';
  END IF;
  IF to_regprocedure('public.pertenece_a_centro(uuid)') IS NULL
     OR to_regprocedure('public.es_admin(uuid)') IS NULL THEN
    RAISE EXCEPTION 'guarda previa: falta pertenece_a_centro(uuid) o es_admin(uuid)';
  END IF;
END
$guarda_previa$;

-- ============================================================================ la función
CREATE FUNCTION public.menu_del_dia_con_motivo(p_centro_id uuid, p_fecha date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_plantilla uuid;
  v_menu public.menu_dia;
BEGIN
  IF p_centro_id IS NULL OR p_fecha IS NULL THEN
    RAISE EXCEPTION 'centro y fecha son obligatorios' USING ERRCODE = '22004';
  END IF;
  IF auth.uid() IS NULL
     OR NOT (public.pertenece_a_centro(p_centro_id) OR public.es_admin(p_centro_id)) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;

  -- Una sola publicada por centro y mes (plantillas_menu_publicada_unique_idx).
  SELECT p.id INTO v_plantilla
    FROM public.plantillas_menu_mensual p
   WHERE p.centro_id = p_centro_id
     AND p.estado = 'publicada'::public.estado_plantilla_menu
     AND p.deleted_at IS NULL
     AND p.mes = EXTRACT(MONTH FROM p_fecha)::smallint
     AND p.anio = EXTRACT(YEAR FROM p_fecha)::smallint;
  IF v_plantilla IS NULL THEN
    RETURN jsonb_build_object('motivo', 'sin_plantilla_publicada', 'menu', NULL);
  END IF;

  SELECT md.* INTO v_menu
    FROM public.menu_dia md
   WHERE md.plantilla_id = v_plantilla AND md.fecha = p_fecha;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('motivo', 'dia_sin_menu', 'menu', NULL);
  END IF;
  RETURN jsonb_build_object('motivo', 'menu', 'menu', to_jsonb(v_menu));
END
$function$;
REVOKE ALL ON FUNCTION public.menu_del_dia_con_motivo(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.menu_del_dia_con_motivo(uuid, date) TO authenticated, service_role;

-- ============================================================================ guarda posterior
DO $guarda_posterior$
DECLARE
  v_oid oid := to_regprocedure('public.menu_del_dia_con_motivo(uuid, date)');
BEGIN
  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'guarda posterior: no existe menu_del_dia_con_motivo';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_oid) THEN
    RAISE EXCEPTION 'guarda posterior: menu_del_dia_con_motivo no es SECURITY DEFINER';
  END IF;
  IF has_function_privilege('anon', v_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'guarda posterior: anon puede ejecutar menu_del_dia_con_motivo';
  END IF;
  IF NOT has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'guarda posterior: authenticated no puede ejecutar menu_del_dia_con_motivo';
  END IF;
END
$guarda_posterior$;
