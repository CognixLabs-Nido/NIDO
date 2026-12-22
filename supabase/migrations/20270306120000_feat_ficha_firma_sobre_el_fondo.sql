-- =============================================================================
-- FEAT — La ficha v2 firma sobre el fondo del centro, y el servidor sabe el fondo vigente del mandato
--        (punto 9, pieza 2; 2026-12-22)
-- -----------------------------------------------------------------------------
-- Decisiones: docs/specs/fallos-leidos-c/decisiones/2026-12-22-fondo-*.md, en especial
-- `2026-12-22-fondo-sin-subir-se-firma-con-v1-y-v3.md`, `2026-12-22-fondo-el-mandato-no-guarda-su-fondo.md` y
-- `2026-12-22-fondo-de-la-ficha-se-baja-en-un-modulo-aparte.md`.
--
-- - `firmas_ficha.plantilla_fondo_id`: el fondo con el que se firmó. La ficha se vuelve a componer en cada
--   descarga, así que la firma tiene que decir sobre qué fondo. La plantilla 1 va sin fondo y la 2 con él
--   (CHECK), y un fondo nombrado por una firma no se borra (FK RESTRICT, además de su propia defensa).
--   La columna queda CERRADA para la sesión, como la foto: solo sale por `leer_ficha_firmada`.
--   Con ella la tabla cruza el niño con el fondo, y lleva su `zz_centro_coherente`: los dos, del mismo centro.
-- - `privado.fondo_vigente(centro, tipo)`: el último subido, con el orden de `plantillas_fondo_admin`.
-- - `privado.firmar_ficha_comun`: con fondo de ficha vigente, plantilla 2 y ese fondo; sin él, la 1, como hoy.
--   Nunca bloquea. El sello no cambia: la plantilla no entra en `privado.ficha_hash`.
-- - `public.leer_ficha_firmada`: devuelve además el sha256 y la ruta del fondo de la firma (NULL en la 1).
-- - `public.ficha_para_firmar`: `plantilla_pdf_version` es la que usaría la firma en ese momento, con la misma
--   regla; hasta aquí decía siempre la 1.
-- - `public.fondo_vigente_mandato(centro)`: el sha256 y la ruta del fondo vigente del mandato, solo para
--   service_role (el servidor compone el mandato v4). `plantillas_fondo` sigue sin privilegios para nadie.
--
-- Las tres funciones se reescriben desde su definición VIVA en producción (leída el 2026-12-22), y la guarda
-- previa comprueba su md5 normalizado. Sin orden con el despliegue: la app de hoy no lee las claves nuevas y
-- sin fondo subido todo firma como antes. La aplica el responsable por SQL Editor, copiando el fichero. Tras
-- aplicar: registrar en supabase_migrations.schema_migrations.
-- =============================================================================

-- ---- Guarda previa ----
DO $guarda$
DECLARE
  v_md5 text;
BEGIN
  IF to_regclass('public.plantillas_fondo') IS NULL THEN
    RAISE EXCEPTION 'falta 20270305120000 (public.plantillas_fondo): esta va detrás';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
              AND table_name = 'firmas_ficha' AND column_name = 'plantilla_fondo_id') THEN
    RAISE EXCEPTION 'ya aplicada: existe firmas_ficha.plantilla_fondo_id';
  END IF;
  IF EXISTS (SELECT 1 FROM public.firmas_ficha WHERE plantilla_pdf_version <> 1) THEN
    RAISE EXCEPTION 'hay firmas de la ficha con una plantilla distinta de la 1';
  END IF;
  -- Lo que se reescribe es lo que hay, tal como está en producción el 2026-12-22.
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p
   WHERE p.oid = to_regprocedure('privado.firmar_ficha_comun(uuid,text,text,text,inet,text,firma_metodo,tipo_vinculo,uuid)');
  IF v_md5 IS DISTINCT FROM '16876b9351fc9b34c17ad17666c65255' THEN
    RAISE EXCEPTION 'privado.firmar_ficha_comun no es la viva del 2026-12-22: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.leer_ficha_firmada(uuid)');
  IF v_md5 IS DISTINCT FROM '20add741628b8981a672e1ac90d858ce' THEN
    RAISE EXCEPTION 'public.leer_ficha_firmada no es la viva del 2026-12-22: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.ficha_para_firmar(uuid)');
  IF v_md5 IS DISTINCT FROM '4302feaee6ba3645daa27e6eb81417fb' THEN
    RAISE EXCEPTION 'public.ficha_para_firmar no es la viva del 2026-12-22: %', coalesce(v_md5, 'falta');
  END IF;
END
$guarda$;

-- ---- 1. La columna ----
ALTER TABLE public.firmas_ficha ADD COLUMN plantilla_fondo_id uuid
  REFERENCES public.plantillas_fondo(id) ON DELETE RESTRICT;
ALTER TABLE public.firmas_ficha ADD CONSTRAINT firmas_ficha_fondo_por_plantilla CHECK (
  (plantilla_pdf_version = 1 AND plantilla_fondo_id IS NULL)
  OR (plantilla_pdf_version = 2 AND plantilla_fondo_id IS NOT NULL));
COMMENT ON COLUMN public.firmas_ficha.plantilla_fondo_id IS
  '2026-12-22, punto 9: el fondo del centro sobre el que se firmó la ficha (plantilla 2); NULL en la 1. La descarga lo vuelve a bajar y comprueba su sha256. Cerrada para la sesión: sale solo por leer_ficha_firmada.';

-- ---- 1b. El niño y el fondo, del mismo centro ----
-- Con la columna, `firmas_ficha` (sin `centro_id`) nombra dos cosas con centro: es una tabla de cruce de
-- `privado.centro_coherente_cruces()`, y la regla de `zz_centro_coherente` (`20270108120000`) le pide su
-- comprobación. Misma forma que las que generó aquella migración: la lee `centro-coherente.rls.test.ts`.
CREATE FUNCTION privado.firmas_ficha_centro_coherente() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NEW.nino_id IS NOT NULL AND NEW.plantilla_fondo_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.ninos a, public.plantillas_fondo b
     WHERE a.id = NEW.nino_id AND b.id = NEW.plantilla_fondo_id AND a.centro_id IS DISTINCT FROM b.centro_id) THEN
    RAISE EXCEPTION 'public.firmas_ficha: nino_id y plantilla_fondo_id no son del mismo centro' USING ERRCODE = '23514', HINT = 'centro_ajeno';
  END IF;
  RETURN NEW;
END
$f$;
REVOKE ALL ON FUNCTION privado.firmas_ficha_centro_coherente() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER zz_centro_coherente BEFORE INSERT OR UPDATE OF nino_id, plantilla_fondo_id ON public.firmas_ficha
  FOR EACH ROW EXECUTE FUNCTION privado.firmas_ficha_centro_coherente();

-- ---- 2. El fondo vigente ----
CREATE OR REPLACE FUNCTION privado.fondo_vigente(p_centro_id uuid, p_tipo text)
 RETURNS public.plantillas_fondo
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  -- El último subido, con el mismo orden que enseña la pantalla (`plantillas_fondo_admin`).
  SELECT f.* FROM public.plantillas_fondo f
   WHERE f.centro_id = p_centro_id AND f.tipo = p_tipo
   ORDER BY f.subida_at DESC, f.id
   LIMIT 1
$function$;
REVOKE ALL ON FUNCTION privado.fondo_vigente(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- ---- 3. La firma de la ficha (desde la viva) ----
CREATE OR REPLACE FUNCTION privado.firmar_ficha_comun(p_nino_id uuid, p_hash_visto text, p_nombre_tecleado text, p_firma_imagen text, p_ip_address inet, p_user_agent text, p_metodo firma_metodo, p_rol tipo_vinculo, p_tutor uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_ficha jsonb;
  v_hash text;
  v_pendiente boolean;
  v_lista boolean;
  v_ultima public.firmas_ficha%ROWTYPE;
  v_id uuid;
  v_mat uuid;
  v_fondo public.plantillas_fondo%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('firmas_ficha:' || p_nino_id::text));

  SELECT bool_or(estado = 'pendiente'), bool_or(estado = 'lista') INTO v_pendiente, v_lista
    FROM public.matriculas
   WHERE nino_id = p_nino_id AND fecha_baja IS NULL AND deleted_at IS NULL;
  v_pendiente := COALESCE(v_pendiente, false);
  v_lista := COALESCE(v_lista, false);

  -- Qué se puede firmar: el alta pendiente (firmar es finalizar), el alta en `lista` cuya firma ya
  -- no vale (un cambio la invalidó: se vuelve a firmar), o, con el alta validada, solo si Dirección
  -- lo pidió después de la última firma. Las altas validadas no firman hacia atrás solas.
  IF NOT v_pendiente THEN
    SELECT * INTO v_ultima FROM public.firmas_ficha
     WHERE nino_id = p_nino_id ORDER BY firmado_at DESC, id DESC LIMIT 1;
    IF v_lista THEN
      IF privado.firma_ficha_vigente(p_nino_id) IS NOT NULL THEN
        RAISE EXCEPTION 'la ficha ya está firmada' USING HINT = 'nada_que_firmar';
      END IF;
    ELSIF NOT EXISTS (SELECT 1 FROM public.refirmas_ficha r
                       WHERE r.nino_id = p_nino_id
                         AND (v_ultima.id IS NULL OR r.pedida_at > v_ultima.firmado_at)) THEN
      RAISE EXCEPTION 'no hay nada que firmar' USING HINT = 'nada_que_firmar';
    END IF;
  END IF;

  -- La respuesta de imagen de quien cierra el alta (decisión del 2026-11-17: «basta que haya
  -- respuesta de quien firma»). [10b-3] En la presencial, la del tutor que firmó el papel, no la de
  -- Dirección, que solo la registra.
  IF v_pendiente AND privado.respuesta_imagen(COALESCE(p_tutor, auth.uid()), p_nino_id) IS NULL THEN
    RAISE EXCEPTION 'falta la respuesta de imagen de quien firma' USING HINT = 'imagen_sin_respuesta';
  END IF;

  -- Se firma lo que se vio: si la foto cambió entre verla y firmar, no.
  v_ficha := privado.ficha_canonica(p_nino_id, 1);
  v_hash := privado.ficha_hash(v_ficha);
  IF p_hash_visto IS DISTINCT FROM v_hash THEN
    RAISE EXCEPTION 'la ficha ha cambiado desde que se mostró' USING HINT = 'ficha_cambiada';
  END IF;

  -- [punto 9] Con fondo de ficha vigente en el centro, la plantilla del fondo (la 2) y el fondo, que la
  -- descarga vuelve a bajar; sin él, la de siempre (decisión 2026-12-22-fondo-sin-subir-se-firma-con-v1-y-v3).
  v_fondo := privado.fondo_vigente(privado.centro_de_nino(p_nino_id), 'ficha');

  INSERT INTO public.firmas_ficha
    (nino_id, firmante_id, tutor_id, rol_firmante, metodo_firma, nombre_tecleado, firma_imagen, ip_address,
     user_agent, ficha_version, plantilla_pdf_version, contenido_cifrado, contenido_sha256, plantilla_fondo_id)
  VALUES (p_nino_id, auth.uid(), p_tutor, p_rol, p_metodo, btrim(p_nombre_tecleado), p_firma_imagen,
          p_ip_address, p_user_agent, 1, COALESCE(v_fondo.plantilla_version, privado.ficha_plantilla_pdf_version()),
          pgp_sym_encrypt(v_ficha::text, public._get_medical_key()), v_hash, v_fondo.id)
  RETURNING id INTO v_id;

  IF v_pendiente THEN
    v_mat := public.marcar_matricula_lista(p_nino_id);
    IF v_mat IS NULL THEN
      RAISE EXCEPTION 'el alta no se ha podido cerrar' USING HINT = 'alta_no_cerrada';
    END IF;
  END IF;
  RETURN v_id;
END $function$;

-- ---- 4. La lectura de la copia firmada (desde la viva) ----
CREATE OR REPLACE FUNCTION public.leer_ficha_firmada(p_firma_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  f public.firmas_ficha%ROWTYPE;
  v_centro uuid;
  v_rol text;
  v_bloqueada date;
  v_ficha jsonb;
  v_fondo_sha256 text;
  v_fondo_ruta text;
BEGIN
  SELECT * INTO f FROM public.firmas_ficha WHERE id = p_firma_id;
  IF NOT FOUND OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_centro := privado.centro_de_nino(f.nino_id);

  -- Las puertas de `ficha_para_firmar`: Dirección del centro, sin el superusuario (ADR-0061); si no,
  -- el tutor legal que puede ver la ficha médica. El autorizado y la profe, 42501.
  IF public.es_admin(v_centro) AND NOT public.is_superadmin() THEN
    SELECT CASE WHEN bool_or(r.rol::text = 'admin') THEN 'admin' ELSE 'directora' END INTO v_rol
      FROM public.roles_usuario r
     WHERE r.usuario_id = auth.uid() AND r.centro_id = v_centro AND r.deleted_at IS NULL
       AND r.rol::text IN ('admin', 'directora');
  ELSE
    PERFORM privado.puerta_firma_tutor(f.nino_id);
    v_rol := 'tutor_legal';
  END IF;

  -- El bloqueo de la firma: la del tutor olvidado no se enseña (la misma regla que la tabla).
  IF privado.firma_ficha_bloqueada(f.nino_id, f.firmante_id, f.tutor_id) THEN
    RAISE EXCEPTION 'firma bloqueada por la retención'
      USING ERRCODE = 'object_not_in_prerequisite_state', HINT = 'firma_bloqueada';
  END IF;
  -- El bloqueo de la ficha médica tras el curso de la baja (y desde la purga), como `ficha_para_firmar`.
  v_bloqueada := privado.ficha_medica_bloqueada_desde(f.nino_id);
  IF v_bloqueada IS NOT NULL THEN
    RAISE EXCEPTION 'ficha médica bloqueada desde %', v_bloqueada
      USING ERRCODE = 'object_not_in_prerequisite_state', DETAIL = v_bloqueada::text, HINT = 'ficha_bloqueada';
  END IF;

  v_ficha := pgp_sym_decrypt(f.contenido_cifrado, public._get_medical_key())::jsonb;
  -- La copia es la firmada solo si da su sello: si no, no hay copia que dar.
  IF privado.ficha_hash(v_ficha) IS DISTINCT FROM f.contenido_sha256 THEN
    RAISE EXCEPTION 'la copia de la ficha no da el sello de su firma'
      USING ERRCODE = 'data_corrupted', HINT = 'sello_distinto';
  END IF;

  INSERT INTO public.lecturas_ficha_medica (nino_id, centro_id, lector_id, rol_lector, origen, campos)
  SELECT f.nino_id, v_centro, auth.uid(), v_rol, 'ficha_firmada',
         COALESCE(ARRAY(SELECT k FROM jsonb_each_text(CASE WHEN jsonb_typeof(v_ficha->'medico') = 'object' THEN v_ficha->'medico' ELSE '{}'::jsonb END) e(k, v)
                         WHERE v IS NOT NULL ORDER BY k), '{}');

  -- [punto 9] El fondo con el que se firmó (la plantilla 2): la descarga lo baja y comprueba su sha256.
  IF f.plantilla_fondo_id IS NOT NULL THEN
    SELECT pf.sha256, pf.ruta INTO v_fondo_sha256, v_fondo_ruta
      FROM public.plantillas_fondo pf WHERE pf.id = f.plantilla_fondo_id;
  END IF;

  RETURN jsonb_build_object(
    'firma_id', f.id, 'nino_id', f.nino_id, 'firmado_at', f.firmado_at,
    'metodo_firma', f.metodo_firma, 'rol_firmante', f.rol_firmante,
    'nombre_tecleado', f.nombre_tecleado, 'firma_imagen', f.firma_imagen,
    'ficha_version', f.ficha_version, 'plantilla_pdf_version', f.plantilla_pdf_version,
    'contenido_sha256', f.contenido_sha256, 'ficha', v_ficha,
    'fondo_sha256', v_fondo_sha256, 'fondo_ruta', v_fondo_ruta);
END $function$;

-- ---- 4b. Ver para firmar dice la plantilla con la que se firmaría (desde la viva) ----
-- La misma regla que la firma (paso 3): la del fondo de ficha vigente y, sin él, la de siempre. Decisión
-- `2026-12-22-fondo-ficha-para-firmar-dice-la-plantilla-de-verdad.md`. Solo cambia esa clave: el campo se
-- queda porque la app de hoy lo exige (`fichaSchema`).
CREATE OR REPLACE FUNCTION public.ficha_para_firmar(p_nino_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ficha jsonb;
  v_rol text;
  v_centro uuid := privado.centro_de_nino(p_nino_id);
  v_bloqueada date;
BEGIN
  IF auth.uid() IS NOT NULL AND public.es_admin(v_centro) AND NOT public.is_superadmin() THEN
    SELECT CASE WHEN bool_or(r.rol::text = 'admin') THEN 'admin' ELSE 'directora' END INTO v_rol
      FROM public.roles_usuario r
     WHERE r.usuario_id = auth.uid() AND r.centro_id = v_centro AND r.deleted_at IS NULL
       AND r.rol::text IN ('admin', 'directora');
  ELSE
    PERFORM privado.puerta_firma_tutor(p_nino_id);
    v_rol := 'tutor_legal';
  END IF;

  v_bloqueada := privado.ficha_medica_bloqueada_desde(p_nino_id);
  IF v_bloqueada IS NOT NULL THEN
    RAISE EXCEPTION 'ficha médica bloqueada desde %', v_bloqueada
      USING ERRCODE = 'object_not_in_prerequisite_state', DETAIL = v_bloqueada::text;
  END IF;

  v_ficha := privado.ficha_canonica(p_nino_id, 1);
  INSERT INTO public.lecturas_ficha_medica (nino_id, centro_id, lector_id, rol_lector, origen, campos)
  SELECT p_nino_id, v_centro, auth.uid(), v_rol, 'alta',
         COALESCE(ARRAY(SELECT k FROM jsonb_each_text(CASE WHEN jsonb_typeof(v_ficha->'medico') = 'object' THEN v_ficha->'medico' ELSE '{}'::jsonb END) e(k, v)
                         WHERE v IS NOT NULL ORDER BY k), '{}');
  RETURN jsonb_build_object(
    'ficha', v_ficha, 'hash', privado.ficha_hash(v_ficha),
    'ficha_version', 1,
    'plantilla_pdf_version', COALESCE((privado.fondo_vigente(v_centro, 'ficha')).plantilla_version,
                                      privado.ficha_plantilla_pdf_version()));
END $function$;

-- ---- 5. El fondo vigente del mandato, para el servidor ----
CREATE OR REPLACE FUNCTION public.fondo_vigente_mandato(p_centro_id uuid)
 RETURNS TABLE(sha256 text, ruta text)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT f.sha256, f.ruta FROM privado.fondo_vigente(p_centro_id, 'mandato') f WHERE f.id IS NOT NULL
$function$;
REVOKE ALL ON FUNCTION public.fondo_vigente_mandato(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fondo_vigente_mandato(uuid) TO service_role;

-- ---- Guarda posterior ----
DO $guarda$
DECLARE
  v text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.firmas_ficha'::regclass AND contype = 'f'
                  AND confrelid = 'public.plantillas_fondo'::regclass AND confdeltype = 'r') THEN
    RAISE EXCEPTION 'firmas_ficha.plantilla_fondo_id no apunta a plantillas_fondo con ON DELETE RESTRICT';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.firmas_ficha'::regclass
                  AND conname = 'firmas_ficha_fondo_por_plantilla' AND convalidated) THEN
    RAISE EXCEPTION 'falta el CHECK que ata la plantilla al fondo';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'zz_centro_coherente' AND tgenabled = 'O'
                  AND tgrelid = 'public.firmas_ficha'::regclass
                  AND tgfoid = 'privado.firmas_ficha_centro_coherente()'::regprocedure)
     OR has_function_privilege('authenticated', 'privado.firmas_ficha_centro_coherente()', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.firmas_ficha_centro_coherente()', 'EXECUTE')
     OR has_function_privilege('anon', 'privado.firmas_ficha_centro_coherente()', 'EXECUTE') THEN
    RAISE EXCEPTION 'firmas_ficha sin su zz_centro_coherente (el niño y el fondo, del mismo centro)';
  END IF;
  -- La sesión sigue leyendo de firmas_ficha las diez de la 10b-3, y ninguna más.
  SELECT string_agg(column_name::text, ',' ORDER BY column_name) INTO v
    FROM information_schema.column_privileges
   WHERE table_schema = 'public' AND table_name = 'firmas_ficha' AND grantee = 'authenticated' AND privilege_type = 'SELECT';
  IF v IS DISTINCT FROM 'contenido_sha256,ficha_version,firmado_at,firmante_id,id,metodo_firma,nino_id,plantilla_pdf_version,rol_firmante,tutor_id' THEN
    RAISE EXCEPTION 'la sesión lee de firmas_ficha otras columnas que las diez: %', v;
  END IF;
  IF has_function_privilege('authenticated', 'privado.fondo_vigente(uuid,text)', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.fondo_vigente(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'privado.fondo_vigente(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'privado.fondo_vigente la puede llamar alguien';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.fondo_vigente_mandato(uuid)'::regprocedure)
     OR NOT has_function_privilege('service_role', 'public.fondo_vigente_mandato(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fondo_vigente_mandato(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fondo_vigente_mandato(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'public.fondo_vigente_mandato no es SECURITY DEFINER solo para service_role';
  END IF;
  IF has_function_privilege('authenticated', 'privado.firmar_ficha_comun(uuid,text,text,text,inet,text,firma_metodo,tipo_vinculo,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'privado.firmar_ficha_comun la puede llamar la sesión';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.leer_ficha_firmada(uuid)'::regprocedure)
     OR NOT has_function_privilege('authenticated', 'public.leer_ficha_firmada(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.leer_ficha_firmada(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'public.leer_ficha_firmada perdió su forma (SECURITY DEFINER para authenticated)';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.ficha_para_firmar(uuid)'::regprocedure)
     OR NOT has_function_privilege('authenticated', 'public.ficha_para_firmar(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.ficha_para_firmar(uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.ficha_para_firmar(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'public.ficha_para_firmar perdió su forma (SECURITY DEFINER solo para authenticated)';
  END IF;
  IF position('privado.fondo_vigente(' IN (SELECT prosrc FROM pg_proc WHERE oid = 'privado.firmar_ficha_comun(uuid,text,text,text,inet,text,firma_metodo,tipo_vinculo,uuid)'::regprocedure)) = 0
     OR position('fondo_sha256' IN (SELECT prosrc FROM pg_proc WHERE oid = 'public.leer_ficha_firmada(uuid)'::regprocedure)) = 0
     OR position('privado.fondo_vigente(' IN (SELECT prosrc FROM pg_proc WHERE oid = 'public.ficha_para_firmar(uuid)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'la firma, la lectura o ver para firmar no quedaron con el fondo';
  END IF;
  IF has_table_privilege('authenticated', 'public.plantillas_fondo', 'SELECT')
     OR has_table_privilege('service_role', 'public.plantillas_fondo', 'SELECT') THEN
    RAISE EXCEPTION 'public.plantillas_fondo tiene privilegios para alguien';
  END IF;
  RAISE NOTICE 'guarda posterior: la columna con su FK, su CHECK y su centro coherente, la sesión con sus diez columnas, 5 funciones en su sitio';
END
$guarda$;
