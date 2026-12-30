-- =============================================================================
-- FEAT — Las publicaciones que ve una persona COMO FAMILIA (la profesora que es madre en su centro; 2026-12-28)
-- -----------------------------------------------------------------------------
-- Decisiones: docs/specs/app-movil/decisiones/2026-12-28-la-profesora-madre-entra-como-familia-y-el-cambio-de-perfil-va-abajo.md
-- y 2026-12-28-las-8-consultas-de-familia-se-cierran-en-el-mismo-pr.md («en /family/fotos le llegarían
-- publicaciones con niños sin permiso de imagen, que a las demás familias se les ocultan. Eso es consentimiento de
-- imagen»).
--
-- La RLS de `publicaciones` (`usuario_ve_publicacion_row`) es la unión de tres ramas: Dirección, la profe del aula
-- y la familia. Solo la de la familia mira el consentimiento de imagen (`publicacion_tiene_nino_sin_permiso`); la
-- profe del aula ve todas las de su aula. La profesora que entra como familia recibe la unión, y en su blog de
-- familia le llegarían las de su aula con un niño sin permiso. La app no puede quitarlas: la pregunta del
-- consentimiento no se puede hacer con sesión (`authenticated` no tiene EXECUTE).
--
-- - `public.publicaciones_de_la_familia(centro, límite)`: los ids de las publicaciones del centro que pasan la rama
--   de la FAMILIA de `usuario_ve_publicacion_row`, y solo esa, de la más nueva a la más vieja. La app la usa solo
--   con el perfil de familia de alguien del personal (`alcanceComoFamilia`); para una familia, la consulta sigue
--   siendo la de siempre.
--   SECURITY DEFINER porque la pregunta del consentimiento está cerrada a las sesiones. No abre nada: devuelve un
--   subconjunto de lo que la RLS ya le deja leer (la rama de familia es parte de la política), y solo ids.
--
-- La rama se copia de la definición VIVA de `usuario_ve_publicacion_row` (leída el 2026-12-28), y la guarda previa
-- comprueba su md5 normalizado: si alguien la cambia, esta no se aplica sin revisarla. El test
-- `profe-madre.rls.test.ts` compara además, para una familia sin otro rol, esta función con lo que le da la RLS.
-- Solo añade: sin orden con el despliegue. La aplica el responsable por SQL Editor, copiando el fichero, ANTES del
-- merge del PR que abre /family a la profesora-madre. Tras aplicar: registrar en
-- supabase_migrations.schema_migrations.
-- =============================================================================

-- ---- Guarda previa ----
DO $guarda$
DECLARE
  v_md5 text;
BEGIN
  IF to_regprocedure('public.publicaciones_de_la_familia(uuid,integer)') IS NOT NULL THEN
    RAISE EXCEPTION 'ya aplicada: existe public.publicaciones_de_la_familia';
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.usuario_ve_publicacion_row(uuid,uuid,uuid)');
  IF v_md5 IS DISTINCT FROM 'd17ef204281d3928d822470a7e4d4da2' THEN
    RAISE EXCEPTION 'public.usuario_ve_publicacion_row no es la viva del 2026-12-28: %', coalesce(v_md5, 'falta');
  END IF;
END
$guarda$;

CREATE FUNCTION public.publicaciones_de_la_familia(p_centro_id uuid, p_limite integer)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id
    FROM public.publicaciones p
   WHERE auth.uid() IS NOT NULL
     AND p.centro_id = p_centro_id
     -- La rama de la familia de `usuario_ve_publicacion_row`, y solo esa: el blog del aula donde un hijo tiene
     -- matrícula activa con `puede_ver_fotos`, o una publicación donde un hijo está etiquetado; en las dos, ningún
     -- niño sin permiso de imagen.
     AND (public.familia_ve_aula(p.aula_id) OR public.publicacion_etiqueta_hijo_de(p.id))
     AND NOT public.publicacion_tiene_nino_sin_permiso(p.id)
   ORDER BY p.created_at DESC, p.id
   LIMIT least(greatest(coalesce(p_limite, 1), 1), 200);
$$;

COMMENT ON FUNCTION public.publicaciones_de_la_familia(uuid, integer) IS
  'Los ids de las publicaciones del centro que pasan la rama de FAMILIA de usuario_ve_publicacion_row (con el '
  'consentimiento de imagen), de la más nueva a la más vieja. La usa la app con el perfil de familia de alguien del '
  'personal (decisión del 2026-12-28): la RLS le daría también las de su aula, sin mirar el consentimiento.';

REVOKE ALL ON FUNCTION public.publicaciones_de_la_familia(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publicaciones_de_la_familia(uuid, integer) TO authenticated;

-- ---- Guarda posterior ----
DO $guarda$
BEGIN
  IF NOT has_function_privilege('authenticated', 'public.publicaciones_de_la_familia(uuid,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated no ejecuta publicaciones_de_la_familia';
  END IF;
  IF has_function_privilege('anon', 'public.publicaciones_de_la_familia(uuid,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon ejecuta publicaciones_de_la_familia';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = to_regprocedure('public.publicaciones_de_la_familia(uuid,integer)')) THEN
    RAISE EXCEPTION 'publicaciones_de_la_familia no es SECURITY DEFINER';
  END IF;
END
$guarda$;
