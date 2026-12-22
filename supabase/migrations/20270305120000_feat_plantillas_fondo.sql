-- =============================================================================
-- FEAT — El fondo de las plantillas de la ficha y del mandato (punto 9, pieza 1: la pantalla; 2026-12-22)
-- -----------------------------------------------------------------------------
-- Decisiones: docs/specs/fallos-leidos-c/decisiones/2026-12-22-las-plantillas-de-la-ficha-y-del-mandato.md y
-- las cinco `2026-12-22-fondo-*.md`. La ficha de solicitud v2 y el mandato SEPA v4 se componen escribiendo
-- encima de un PDF fijo del centro (su «fondo»). Ese PDF lleva el nombre de un centro real y el repositorio es
-- público: no entra en git. Lo sube la admin del centro desde la app, y esta migración le da dónde.
--
-- - El bucket `plantillas-fondo`: privado, PDF, 10 MB, sin políticas. Sube y lee el servidor tras comprobar la
--   sesión. El fichero se llama por su sha256: `{centro}/{tipo}/{sha256}.pdf`.
-- - `plantillas_fondo`: cada fondo subido, con su tipo (ficha o mandato), la versión de plantilla para la que
--   vale (ficha 2, mandato 4), su huella, sus bytes y sus páginas. El vigente de un tipo es el último subido.
-- - UN FONDO NO SE BORRA NUNCA NI CAMBIA, para nadie (tampoco service_role ni postgres): ni la fila ni su
--   fichero. Una ficha firmada se vuelve a componer con su fondo cada vez que se descarga; un fondo borrado es
--   un documento firmado que ya no se puede enseñar. El fichero que ninguna fila nombra (una subida cuyo
--   registro falló) sí se borra: lo borra la propia subida.
-- - Todo por funciones de la admin del centro (`privado.es_responsable`), como los documentos del centro. Cada
--   subida deja un evento en audit_log (`plantilla_fondo`).
--
-- Sin orden con el despliegue: todo es nuevo y nadie lo usa hasta que llegue la app. La aplica el responsable
-- por SQL Editor, copiando el fichero. Tras aplicar: registrar en supabase_migrations.schema_migrations.
-- =============================================================================

-- ---- Guarda previa ----
DO $guarda$
BEGIN
  IF to_regclass('public.plantillas_fondo') IS NOT NULL THEN
    RAISE EXCEPTION 'ya aplicada: existe public.plantillas_fondo';
  END IF;
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'plantillas-fondo') THEN
    RAISE EXCEPTION 'el bucket plantillas-fondo ya existe';
  END IF;
  IF to_regprocedure('privado.es_responsable(uuid)') IS NULL THEN
    RAISE EXCEPTION 'falta privado.es_responsable (20261029120000): esta va detrás';
  END IF;
  IF NOT has_table_privilege('postgres', 'storage.objects', 'TRIGGER') THEN
    RAISE EXCEPTION 'postgres no puede crear triggers en storage.objects';
  END IF;
END
$guarda$;

-- ---- 1. El bucket ----
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('plantillas-fondo', 'plantillas-fondo', false, 10485760, ARRAY['application/pdf']);

-- ---- 2. La tabla ----
CREATE TABLE public.plantillas_fondo (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  centro_id         uuid NOT NULL REFERENCES public.centros(id) ON DELETE RESTRICT,
  tipo              text NOT NULL CHECK (tipo IN ('ficha', 'mandato')),
  plantilla_version smallint NOT NULL,
  sha256            text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  ruta              text NOT NULL UNIQUE,
  bytes             integer NOT NULL CHECK (bytes BETWEEN 1 AND 10485760),
  paginas           smallint NOT NULL CHECK (paginas > 0),
  subida_por        uuid NOT NULL REFERENCES public.usuarios(id),
  subida_at         timestamptz NOT NULL DEFAULT now(),
  -- La versión de plantilla para la que vale cada tipo: el código escribe en sus coordenadas.
  CONSTRAINT plantillas_fondo_version CHECK (
    (tipo = 'ficha' AND plantilla_version = 2) OR (tipo = 'mandato' AND plantilla_version = 4)),
  -- El mismo fichero no se sube dos veces como fondo del mismo tipo.
  CONSTRAINT plantillas_fondo_fichero UNIQUE (centro_id, tipo, sha256),
  CONSTRAINT plantillas_fondo_ruta CHECK (ruta = format('%s/%s/%s.pdf', centro_id, tipo, sha256))
);
CREATE INDEX plantillas_fondo_vigente_idx ON public.plantillas_fondo (centro_id, tipo, subida_at DESC);

-- Sin políticas ni privilegios para nadie: solo las funciones de abajo.
ALTER TABLE public.plantillas_fondo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plantillas_fondo FROM PUBLIC, anon, authenticated, service_role;

-- ---- 3. Las defensas, para todos (también service_role y postgres) ----

-- 3a. La fila no cambia ni se borra nunca.
CREATE OR REPLACE FUNCTION privado.plantillas_fondo_defensa()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  RAISE EXCEPTION 'un fondo de plantilla no cambia ni se borra: una firma se compone con él'
    USING ERRCODE = 'P0001', HINT = 'fondo_inmutable';
END
$function$;
REVOKE ALL ON FUNCTION privado.plantillas_fondo_defensa() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER plantillas_fondo_defensa
  BEFORE UPDATE OR DELETE ON public.plantillas_fondo
  FOR EACH ROW EXECUTE FUNCTION privado.plantillas_fondo_defensa();

-- 3b. El fichero que nombra una fila no se borra ni cambia. Deja pasar lo que toca la lectura y las columnas
--     generadas (se leen del catálogo, como en `documentos_centro_objeto_defensa`).
CREATE OR REPLACE FUNCTION privado.plantillas_fondo_objeto_defensa()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_ignorar text[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.plantillas_fondo f WHERE f.ruta = OLD.name) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'el fichero de un fondo de plantilla no se borra nunca'
      USING ERRCODE = 'P0001', HINT = 'fondo_inmutable';
  END IF;
  SELECT coalesce(array_agg(a.attname::text), '{}') INTO v_ignorar FROM pg_attribute a
   WHERE a.attrelid = TG_RELID AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated <> '';
  v_ignorar := v_ignorar || ARRAY['updated_at', 'last_accessed_at'];
  IF (to_jsonb(NEW) - v_ignorar) IS DISTINCT FROM (to_jsonb(OLD) - v_ignorar) THEN
    RAISE EXCEPTION 'el fichero de un fondo de plantilla no cambia nunca'
      USING ERRCODE = 'P0001', HINT = 'fondo_inmutable';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION privado.plantillas_fondo_objeto_defensa() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER plantillas_fondo_objeto_defensa
  BEFORE UPDATE OR DELETE ON storage.objects
  FOR EACH ROW WHEN (OLD.bucket_id = 'plantillas-fondo')
  EXECUTE FUNCTION privado.plantillas_fondo_objeto_defensa();

-- ---- 4. Las funciones de la admin ----

-- Registra un fondo cuyo fichero ya subió el servidor a su ruta. Las páginas y las medidas las comprueba la
-- app con el PDF entero (pdf-lib); aquí, que el fichero está, en su sitio, con su tamaño y su tipo.
CREATE OR REPLACE FUNCTION public.registrar_plantilla_fondo(
  p_centro_id uuid, p_tipo text, p_plantilla_version integer, p_sha256 text, p_bytes integer, p_paginas integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_ruta text;
  v_obj  storage.objects%ROWTYPE;
  v_id   uuid;
BEGIN
  PERFORM privado.documentos_centro_puerta(p_centro_id);
  IF p_tipo IS NULL OR p_tipo NOT IN ('ficha', 'mandato')
     OR p_plantilla_version IS DISTINCT FROM (CASE p_tipo WHEN 'ficha' THEN 2 WHEN 'mandato' THEN 4 END) THEN
    RAISE EXCEPTION 'tipo o versión de plantilla no válidos' USING ERRCODE = 'invalid_parameter_value', HINT = 'tipo';
  END IF;
  IF p_sha256 IS NULL OR p_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'hash no válido' USING ERRCODE = 'invalid_parameter_value', HINT = 'sha256';
  END IF;
  IF EXISTS (SELECT 1 FROM public.plantillas_fondo
              WHERE centro_id = p_centro_id AND tipo = p_tipo AND sha256 = p_sha256) THEN
    RAISE EXCEPTION 'ese fichero ya es un fondo de este tipo' USING ERRCODE = 'P0001', HINT = 'ya_subida';
  END IF;

  v_ruta := format('%s/%s/%s.pdf', p_centro_id, p_tipo, p_sha256);
  SELECT * INTO v_obj FROM storage.objects o WHERE o.bucket_id = 'plantillas-fondo' AND o.name = v_ruta;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'el fichero no está subido' USING ERRCODE = 'P0001', HINT = 'sin_fichero';
  END IF;
  IF (v_obj.metadata->>'size') IS DISTINCT FROM p_bytes::text
     OR (v_obj.metadata->>'mimetype') IS DISTINCT FROM 'application/pdf' THEN
    RAISE EXCEPTION 'el fichero subido no es el que se registra' USING ERRCODE = 'P0001', HINT = 'fichero_distinto';
  END IF;

  INSERT INTO public.plantillas_fondo
    (centro_id, tipo, plantilla_version, sha256, ruta, bytes, paginas, subida_por)
  VALUES (p_centro_id, p_tipo, p_plantilla_version, p_sha256, v_ruta, p_bytes, p_paginas, auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.audit_log (tabla, registro_id, accion, usuario_id, centro_id, valores_antes, valores_despues)
  VALUES ('plantilla_fondo', v_id, 'INSERT', auth.uid(), p_centro_id, NULL,
          jsonb_build_object('tipo', p_tipo, 'plantilla_version', p_plantilla_version, 'sha256', p_sha256,
                             'bytes', p_bytes, 'paginas', p_paginas));
  RETURN v_id;
END
$function$;

-- Los fondos del centro, para su pantalla: el más reciente de cada tipo primero (es el vigente).
CREATE OR REPLACE FUNCTION public.plantillas_fondo_admin(p_centro_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  PERFORM privado.documentos_centro_puerta(p_centro_id);
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'id', f.id, 'tipo', f.tipo, 'plantilla_version', f.plantilla_version, 'sha256', f.sha256,
             'bytes', f.bytes, 'paginas', f.paginas, 'subida_at', f.subida_at)
           ORDER BY f.tipo, f.subida_at DESC, f.id)
      FROM public.plantillas_fondo f WHERE f.centro_id = p_centro_id), '[]'::jsonb);
END
$function$;

REVOKE ALL ON FUNCTION public.registrar_plantilla_fondo(uuid, text, integer, text, integer, integer) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.plantillas_fondo_admin(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_plantilla_fondo(uuid, text, integer, text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.plantillas_fondo_admin(uuid) TO authenticated;

COMMENT ON TABLE public.plantillas_fondo IS
  '2026-12-22, punto 9: el PDF fijo del centro sobre el que se componen la ficha v2 y el mandato v4. El vigente de cada tipo es el último subido. Ni la fila ni su fichero cambian o se borran nunca, para nadie: una ficha firmada se vuelve a componer con su fondo.';

-- ---- Guarda posterior ----
DO $guarda$
DECLARE
  v_f text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'plantillas-fondo' AND NOT public
                  AND allowed_mime_types = ARRAY['application/pdf'] AND file_size_limit = 10485760) THEN
    RAISE EXCEPTION 'el bucket plantillas-fondo no es privado, de PDF y 10 MB';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
              AND (qual LIKE '%plantillas-fondo%' OR with_check LIKE '%plantillas-fondo%')) THEN
    RAISE EXCEPTION 'hay políticas de Storage para plantillas-fondo';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.plantillas_fondo'::regclass)
     OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.plantillas_fondo'::regclass) THEN
    RAISE EXCEPTION 'public.plantillas_fondo sin RLS o con políticas';
  END IF;
  IF has_table_privilege('authenticated', 'public.plantillas_fondo', 'SELECT')
     OR has_table_privilege('anon', 'public.plantillas_fondo', 'SELECT')
     OR has_table_privilege('service_role', 'public.plantillas_fondo', 'SELECT')
     OR has_table_privilege('service_role', 'public.plantillas_fondo', 'DELETE')
     OR has_table_privilege('authenticated', 'public.plantillas_fondo', 'INSERT') THEN
    RAISE EXCEPTION 'public.plantillas_fondo tiene privilegios para alguien';
  END IF;
  FOREACH v_f IN ARRAY ARRAY[
    'public.registrar_plantilla_fondo(uuid,text,integer,text,integer,integer)',
    'public.plantillas_fondo_admin(uuid)'] LOOP
    IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_f::regprocedure)
       OR NOT has_function_privilege('authenticated', v_f, 'EXECUTE')
       OR has_function_privilege('anon', v_f, 'EXECUTE')
       OR has_function_privilege('service_role', v_f, 'EXECUTE') THEN
      RAISE EXCEPTION '% no es SECURITY DEFINER solo para authenticated', v_f;
    END IF;
    IF position('privado.documentos_centro_puerta(' IN pg_get_functiondef(v_f::regprocedure)) = 0 THEN
      RAISE EXCEPTION '% no pasa por la puerta de la admin', v_f;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.plantillas_fondo'::regclass
                  AND tgname = 'plantillas_fondo_defensa' AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'falta el trigger que no deja cambiar ni borrar un fondo';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'storage.objects'::regclass
                  AND tgname = 'plantillas_fondo_objeto_defensa' AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'falta el trigger que no deja borrar ni cambiar el fichero de un fondo';
  END IF;
  RAISE NOTICE 'guarda posterior: bucket privado, tabla cerrada, 2 funciones de la admin, 2 defensas';
END
$guarda$;
