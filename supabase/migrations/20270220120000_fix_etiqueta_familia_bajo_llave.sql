-- La etiqueta de una familia que se queda sin nadie se cierra bajo llave
-- (docs/specs/fallos-leidos-c/decisiones/2026-12-01-la-etiqueta-de-la-familia-del-nino-purgado-se-borra-si-no-queda-nadie.md,
-- 2026-12-02-la-etiqueta-se-borra-aunque-haya-recibos-y-la-identidad-sigue-por-datos-bloqueados.md y
-- 2026-12-02-la-etiqueta-va-bajo-llave-antes-de-borrarse.md).
--
-- La etiqueta de la familia nace con el nombre y los apellidos del niño (crear_o_anadir_a_familia) y la lee
-- Dirección en pantallas normales. Cuando, tras una purga, en la familia no queda ningún niño sin purgar ni
-- ningún tutor con datos, la etiqueta deja de ser de nadie:
--   1. se copia bajo llave (privado.etiquetas_familia_bloqueadas), y solo se lee por ver_datos_bloqueados,
--      dejando constancia del motivo: el recibo de esa familia sigue teniendo quién lo identifique;
--   2. la de la tabla pasa a '[borrado]', como el nombre del niño purgado;
--   3. su copia en audit_log se redacta: nada vive más en el log que en su tabla.
-- Lo dispara la purga que deja la familia sin nadie, sea la del niño (ninos.deleted_reason pasa a
-- 'purga_rgpd': privado.purgar_nino, del olvido y del plazo del expediente) o la del tutor (su fila de
-- familia_tutores queda dada de baja y sin ningún dato: las dos ramas de purgar_sujeto_db). Con triggers, como
-- ninos_borra_nombre_congelado: cubren todos los caminos de purga sin reescribir purgar_sujeto_db.
--
-- «Tutor con datos»: su fila sigue viva (su cuenta es suya, aunque la fila no lleve nombre), o, dada de baja,
-- conserva alguno de los doce datos personales que la purga vacía. Un tutor quitado de la familia sin purgar
-- conserva sus datos: la etiqueta es suya y se queda.
--
-- La copia bajo llave se va con la familia (ON DELETE CASCADE): destruir_fiscal_familia borra la familia al
-- vencer el plazo fiscal, y con ella esto.
--
-- privado.contenido_bloqueado y privado.datos_bloqueados se reescriben desde su definición viva (guarda de
-- entrada por el md5 normalizado de su cuerpo) con un apartado más, 'etiqueta_familia', y nada más.

DO $guarda$
DECLARE
  v_md5      text;
  v_f        text;
  v_esperado text;
BEGIN
  FOR v_md5, v_f, v_esperado IN SELECT
      md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')), t.f, t.esperado
    FROM (VALUES ('privado.contenido_bloqueado(uuid,text,uuid)', 'e4aff93755587eb6af146b33c0025547'),
                 ('privado.datos_bloqueados(text,uuid,boolean,uuid)', 'f5492db38fbefd20562356f92b8a609f')) t(f, esperado)
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.f)
  LOOP
    IF v_md5 IS DISTINCT FROM v_esperado THEN
      RAISE EXCEPTION '% no es la leída: %', v_f, coalesce(v_md5, 'falta');
    END IF;
  END LOOP;
  IF to_regclass('privado.etiquetas_familia_bloqueadas') IS NOT NULL THEN
    RAISE EXCEPTION 'privado.etiquetas_familia_bloqueadas ya existe';
  END IF;
END
$guarda$;

-- ---- La copia bajo llave ----
CREATE TABLE privado.etiquetas_familia_bloqueadas (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  familia_id   uuid NOT NULL REFERENCES public.familias(id) ON DELETE CASCADE,
  centro_id    uuid NOT NULL REFERENCES public.centros(id) ON DELETE CASCADE,
  etiqueta     text NOT NULL CHECK (char_length(etiqueta) BETWEEN 1 AND 200),
  bloqueada_en timestamptz NOT NULL DEFAULT now(),
  -- Si Dirección vuelve a nombrar la familia y se cierra otra vez, se guardan las dos.
  UNIQUE (familia_id, etiqueta)
);
CREATE INDEX idx_etiquetas_familia_bloqueadas_centro ON privado.etiquetas_familia_bloqueadas (centro_id, familia_id);
COMMENT ON TABLE privado.etiquetas_familia_bloqueadas IS
  'La etiqueta de una familia que se quedó sin nadie (ningún niño sin purgar ni ningún tutor con datos), cerrada bajo llave: solo la lee ver_datos_bloqueados, con motivo (Jose, 2026-12-02). Se va con la familia.';
REVOKE ALL ON TABLE privado.etiquetas_familia_bloqueadas FROM PUBLIC, anon, authenticated, service_role;

-- ---- El cierre ----
CREATE FUNCTION privado.cerrar_etiqueta_familia(p_familia_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE
  v_centro   uuid;
  v_etiqueta text;
BEGIN
  SELECT f.centro_id, f.etiqueta INTO v_centro, v_etiqueta
    FROM public.familias f WHERE f.id = p_familia_id FOR UPDATE;
  IF NOT FOUND OR v_etiqueta = '[borrado]' THEN
    RETURN;
  END IF;
  -- Un niño sin purgar: la etiqueta es de él.
  IF EXISTS (SELECT 1 FROM public.ninos n
              WHERE n.familia_id = p_familia_id AND n.deleted_reason IS DISTINCT FROM 'purga_rgpd') THEN
    RETURN;
  END IF;
  -- Un tutor con datos: la etiqueta es de él.
  IF EXISTS (SELECT 1 FROM public.familia_tutores ft
              WHERE ft.familia_id = p_familia_id
                AND (ft.deleted_at IS NULL
                     OR num_nonnulls(ft.nombre_completo, ft.email, ft.direccion_calle, ft.direccion_numero,
                                     ft.direccion_cp, ft.direccion_ciudad, ft.dni_documento_path, ft.telefono,
                                     ft.fecha_nacimiento, ft.dni_numero, ft.estudios, ft.empresa) > 0)) THEN
    RETURN;
  END IF;

  INSERT INTO privado.etiquetas_familia_bloqueadas (familia_id, centro_id, etiqueta)
  VALUES (p_familia_id, v_centro, v_etiqueta)
  ON CONFLICT (familia_id, etiqueta) DO NOTHING;

  UPDATE public.familias SET etiqueta = '[borrado]' WHERE id = p_familia_id;

  -- Su copia en audit_log, también la fila que acaba de escribir el UPDATE de arriba.
  UPDATE public.audit_log SET
    valores_antes   = public._redactar_jsonb(valores_antes,   ARRAY['etiqueta']),
    valores_despues = public._redactar_jsonb(valores_despues, ARRAY['etiqueta'])
  WHERE tabla = 'familias' AND registro_id = p_familia_id;
END
$function$;
COMMENT ON FUNCTION privado.cerrar_etiqueta_familia(uuid) IS
  'Si en la familia no queda ningún niño sin purgar ni ningún tutor con datos: su etiqueta bajo llave, a [borrado] en la tabla y redactada en audit_log (Jose, 2026-12-02). La llaman los triggers de la purga.';
REVOKE ALL ON FUNCTION privado.cerrar_etiqueta_familia(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION privado.ninos_cierra_etiqueta_familia()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  PERFORM privado.cerrar_etiqueta_familia(NEW.familia_id);
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION privado.ninos_cierra_etiqueta_familia() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER ninos_cierra_etiqueta_familia
  AFTER UPDATE OF deleted_reason ON public.ninos
  FOR EACH ROW
  WHEN (NEW.deleted_reason = 'purga_rgpd' AND OLD.deleted_reason IS DISTINCT FROM 'purga_rgpd'
        AND NEW.familia_id IS NOT NULL)
  EXECUTE FUNCTION privado.ninos_cierra_etiqueta_familia();

CREATE FUNCTION privado.familia_tutores_cierra_etiqueta_familia()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  PERFORM privado.cerrar_etiqueta_familia(NEW.familia_id);
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION privado.familia_tutores_cierra_etiqueta_familia() FROM PUBLIC, anon, authenticated, service_role;

-- La fila del tutor queda dada de baja y sin ningún dato: lo que deja la purga, en sus dos ramas.
CREATE TRIGGER familia_tutores_cierra_etiqueta_familia
  AFTER UPDATE ON public.familia_tutores
  FOR EACH ROW
  WHEN (NEW.deleted_at IS NOT NULL
        AND num_nonnulls(NEW.nombre_completo, NEW.email, NEW.direccion_calle, NEW.direccion_numero,
                         NEW.direccion_cp, NEW.direccion_ciudad, NEW.dni_documento_path, NEW.telefono,
                         NEW.fecha_nacimiento, NEW.dni_numero, NEW.estudios, NEW.empresa) = 0
        AND (OLD.deleted_at IS NULL
             OR num_nonnulls(OLD.nombre_completo, OLD.email, OLD.direccion_calle, OLD.direccion_numero,
                             OLD.direccion_cp, OLD.direccion_ciudad, OLD.dni_documento_path, OLD.telefono,
                             OLD.fecha_nacimiento, OLD.dni_numero, OLD.estudios, OLD.empresa) > 0))
  EXECUTE FUNCTION privado.familia_tutores_cierra_etiqueta_familia();

-- ---- La lectura con motivo: un apartado más ----
CREATE OR REPLACE FUNCTION privado.contenido_bloqueado(p_centro_id uuid, p_sujeto_tipo text, p_sujeto_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN p_sujeto_tipo = 'nino' THEN jsonb_build_object(
    'firmas', COALESCE((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.firmado_at)
                          FROM public.firmas_autorizacion f WHERE f.nino_id = p_sujeto_id), '[]'::jsonb),
    'autorizaciones', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at)
                                  FROM public.autorizaciones a WHERE a.nino_id = p_sujeto_id), '[]'::jsonb),
    'consentimientos', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.aceptado_en)
                                   FROM public.consentimientos c WHERE c.nino_id = p_sujeto_id), '[]'::jsonb),
    'acuses_alta', COALESCE((SELECT jsonb_agg(to_jsonb(aa) ORDER BY aa.aceptado_en)
                               FROM public.acuses_alta aa WHERE aa.nino_id = p_sujeto_id), '[]'::jsonb),
    'firmas_documentos', COALESCE((SELECT jsonb_agg(to_jsonb(fd) ORDER BY fd.firmado_at)
                                     FROM public.firmas_documentos_centro fd
                                    WHERE fd.nino_id = p_sujeto_id), '[]'::jsonb),
    -- [10b-3] La ficha firmada, sin la foto cifrada (la foto es de la 10c).
    'firmas_ficha', COALESCE((SELECT jsonb_agg(to_jsonb(ff) - 'contenido_cifrado' ORDER BY ff.firmado_at)
                                FROM public.firmas_ficha ff WHERE ff.nino_id = p_sujeto_id), '[]'::jsonb),
    'medicacion_administrada', COALESCE((SELECT jsonb_agg(to_jsonb(am) ORDER BY am.administrado_en)
                                           FROM public.administraciones_medicacion am
                                          WHERE am.nino_id = p_sujeto_id), '[]'::jsonb),
    'lecturas_ficha_medica', COALESCE((SELECT jsonb_agg(to_jsonb(l) || jsonb_build_object('lector', u.nombre_completo)
                                                        ORDER BY l.leida_en)
                                         FROM public.lecturas_ficha_medica l
                                         LEFT JOIN public.usuarios u ON u.id = l.lector_id
                                        WHERE l.nino_id = p_sujeto_id), '[]'::jsonb),
    -- La etiqueta de su familia, cerrada al quedarse la familia sin nadie (20270220120000).
    'etiqueta_familia', COALESCE((SELECT jsonb_agg(jsonb_build_object('familia_id', e.familia_id,
                                                                      'etiqueta', e.etiqueta,
                                                                      'bloqueada_en', e.bloqueada_en)
                                                   ORDER BY e.bloqueada_en, e.id)
                                    FROM privado.etiquetas_familia_bloqueadas e
                                    JOIN public.ninos n ON n.familia_id = e.familia_id
                                   WHERE n.id = p_sujeto_id AND e.centro_id = p_centro_id), '[]'::jsonb))
  ELSE jsonb_build_object(
    'firmas', COALESCE((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.firmado_at)
                          FROM public.firmas_autorizacion f
                         WHERE f.firmante_id = p_sujeto_id
                           AND privado.centro_de_nino(f.nino_id) = p_centro_id), '[]'::jsonb),
    'consentimientos', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.aceptado_en)
                                   FROM public.consentimientos c
                                  WHERE c.usuario_id = p_sujeto_id AND c.nino_id IS NOT NULL
                                    AND privado.centro_de_nino(c.nino_id) = p_centro_id), '[]'::jsonb),
    'acuses_alta', COALESCE((SELECT jsonb_agg(to_jsonb(aa) ORDER BY aa.aceptado_en)
                               FROM public.acuses_alta aa
                              WHERE aa.firmante_id = p_sujeto_id AND aa.centro_id = p_centro_id), '[]'::jsonb),
    'firmas_documentos', COALESCE((SELECT jsonb_agg(to_jsonb(fd) ORDER BY fd.firmado_at)
                                     FROM public.firmas_documentos_centro fd
                                    WHERE fd.firmante_id = p_sujeto_id
                                      AND fd.centro_id = p_centro_id), '[]'::jsonb),
    -- [10b-3] Las de la ficha que firmó, o que Dirección registró en papel a su nombre.
    'firmas_ficha', COALESCE((SELECT jsonb_agg(to_jsonb(ff) - 'contenido_cifrado' ORDER BY ff.firmado_at)
                                FROM public.firmas_ficha ff
                               WHERE (ff.firmante_id = p_sujeto_id OR ff.tutor_id = p_sujeto_id)
                                 AND privado.centro_de_nino(ff.nino_id) = p_centro_id), '[]'::jsonb),
    -- La etiqueta de las familias de las que fue tutor, cerrada al quedarse sin nadie (20270220120000).
    'etiqueta_familia', COALESCE((SELECT jsonb_agg(jsonb_build_object('familia_id', e.familia_id,
                                                                      'etiqueta', e.etiqueta,
                                                                      'bloqueada_en', e.bloqueada_en)
                                                   ORDER BY e.bloqueada_en, e.id)
                                    FROM privado.etiquetas_familia_bloqueadas e
                                   WHERE e.centro_id = p_centro_id
                                     AND EXISTS (SELECT 1 FROM public.familia_tutores ft
                                                  WHERE ft.familia_id = e.familia_id
                                                    AND ft.usuario_id = p_sujeto_id)), '[]'::jsonb))
  END;
$function$;

CREATE OR REPLACE FUNCTION privado.datos_bloqueados(p_sujeto_tipo text, p_sujeto_id uuid, p_todos boolean, p_centro_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH filas(codigo, desde) AS (
    -- ---- del niño ----
    SELECT 'firmas', LEAST(privado.nino_bloqueado_desde(f.nino_id),
                           privado.usuario_olvidado_desde(f.firmante_id, privado.centro_de_nino(f.nino_id)))
      FROM public.firmas_autorizacion f
     WHERE p_sujeto_tipo = 'nino' AND f.nino_id = p_sujeto_id
       AND privado.firma_bloqueada(f.nino_id, f.firmante_id)
    UNION ALL
    SELECT 'autorizaciones', privado.nino_bloqueado_desde(a.nino_id)
      FROM public.autorizaciones a
     WHERE p_sujeto_tipo = 'nino' AND a.nino_id = p_sujeto_id AND privado.nino_bloqueado(a.nino_id)
    UNION ALL
    SELECT 'consentimientos', LEAST(privado.nino_bloqueado_desde(c.nino_id),
                                    privado.usuario_olvidado_desde(c.usuario_id, privado.centro_de_nino(c.nino_id)))
      FROM public.consentimientos c
     WHERE p_sujeto_tipo = 'nino' AND c.nino_id = p_sujeto_id
       AND privado.consentimiento_bloqueado(c.usuario_id, c.nino_id)
    UNION ALL
    SELECT 'acuses_alta', LEAST(privado.nino_bloqueado_desde(aa.nino_id),
                                privado.usuario_olvidado_desde(aa.firmante_id, aa.centro_id))
      FROM public.acuses_alta aa
     WHERE p_sujeto_tipo = 'nino' AND aa.nino_id = p_sujeto_id
       AND privado.firma_bloqueada(aa.nino_id, aa.firmante_id)
    UNION ALL
    SELECT 'firmas_documentos', LEAST(privado.nino_bloqueado_desde(fd.nino_id),
                                      privado.usuario_olvidado_desde(fd.firmante_id, fd.centro_id))
      FROM public.firmas_documentos_centro fd
     WHERE p_sujeto_tipo = 'nino' AND fd.nino_id = p_sujeto_id
       AND privado.firma_bloqueada(fd.nino_id, fd.firmante_id)
    UNION ALL
    SELECT 'firmas_ficha', LEAST(privado.nino_bloqueado_desde(ff.nino_id),
                                 privado.usuario_olvidado_desde(ff.firmante_id, privado.centro_de_nino(ff.nino_id)),
                                 privado.usuario_olvidado_desde(ff.tutor_id, privado.centro_de_nino(ff.nino_id)))
      FROM public.firmas_ficha ff
     WHERE p_sujeto_tipo = 'nino' AND ff.nino_id = p_sujeto_id
       AND privado.firma_ficha_bloqueada(ff.nino_id, ff.firmante_id, ff.tutor_id)
    UNION ALL
    SELECT 'medicacion_administrada', privado.nino_bloqueado_desde(am.nino_id)
      FROM public.administraciones_medicacion am
     WHERE p_sujeto_tipo = 'nino' AND am.nino_id = p_sujeto_id AND privado.nino_bloqueado(am.nino_id)
    UNION ALL
    SELECT 'lecturas_ficha_medica', privado.nino_bloqueado_desde(l.nino_id)
      FROM public.lecturas_ficha_medica l
     WHERE p_sujeto_tipo = 'nino' AND l.nino_id = p_sujeto_id AND privado.nino_bloqueado(l.nino_id)
    UNION ALL
    -- La etiqueta de su familia, cerrada al quedarse la familia sin nadie (20270220120000).
    SELECT 'etiqueta_familia', e.bloqueada_en::date
      FROM privado.etiquetas_familia_bloqueadas e
      JOIN public.ninos n ON n.familia_id = e.familia_id
     WHERE p_sujeto_tipo = 'nino' AND n.id = p_sujeto_id
    -- ---- del usuario ----
    UNION ALL
    SELECT 'firmas', LEAST(privado.nino_bloqueado_desde(f.nino_id),
                           privado.usuario_olvidado_desde(f.firmante_id, privado.centro_de_nino(f.nino_id)))
      FROM public.firmas_autorizacion f
     WHERE p_sujeto_tipo = 'usuario' AND f.firmante_id = p_sujeto_id
       AND privado.firma_bloqueada(f.nino_id, f.firmante_id)
       AND (p_todos OR privado.es_responsable(privado.centro_de_nino(f.nino_id)))
       AND (p_centro_id IS NULL OR privado.centro_de_nino(f.nino_id) = p_centro_id)
    UNION ALL
    SELECT 'consentimientos', CASE WHEN c.nino_id IS NULL
                                   THEN privado.usuario_olvidado_desde(c.usuario_id, NULL)
                                   ELSE LEAST(privado.nino_bloqueado_desde(c.nino_id),
                                              privado.usuario_olvidado_desde(c.usuario_id,
                                                                             privado.centro_de_nino(c.nino_id))) END
      FROM public.consentimientos c
     WHERE p_sujeto_tipo = 'usuario' AND c.usuario_id = p_sujeto_id
       AND privado.consentimiento_bloqueado(c.usuario_id, c.nino_id)
       AND (p_todos OR (c.nino_id IS NOT NULL AND privado.es_responsable(privado.centro_de_nino(c.nino_id))))
       AND (p_centro_id IS NULL OR privado.centro_de_nino(c.nino_id) = p_centro_id)
    UNION ALL
    SELECT 'acuses_alta', LEAST(privado.nino_bloqueado_desde(aa.nino_id),
                                privado.usuario_olvidado_desde(aa.firmante_id, aa.centro_id))
      FROM public.acuses_alta aa
     WHERE p_sujeto_tipo = 'usuario' AND aa.firmante_id = p_sujeto_id
       AND privado.firma_bloqueada(aa.nino_id, aa.firmante_id)
       AND (p_todos OR privado.es_responsable(aa.centro_id))
       AND (p_centro_id IS NULL OR aa.centro_id = p_centro_id)
    UNION ALL
    SELECT 'firmas_documentos', LEAST(privado.nino_bloqueado_desde(fd.nino_id),
                                      privado.usuario_olvidado_desde(fd.firmante_id, fd.centro_id))
      FROM public.firmas_documentos_centro fd
     WHERE p_sujeto_tipo = 'usuario' AND fd.firmante_id = p_sujeto_id
       AND privado.firma_bloqueada(fd.nino_id, fd.firmante_id)
       AND (p_todos OR privado.es_responsable(fd.centro_id))
       AND (p_centro_id IS NULL OR fd.centro_id = p_centro_id)
    UNION ALL
    SELECT 'firmas_ficha', LEAST(privado.nino_bloqueado_desde(ff.nino_id),
                                 privado.usuario_olvidado_desde(p_sujeto_id, privado.centro_de_nino(ff.nino_id)))
      FROM public.firmas_ficha ff
     WHERE p_sujeto_tipo = 'usuario' AND (ff.firmante_id = p_sujeto_id OR ff.tutor_id = p_sujeto_id)
       AND privado.firma_ficha_bloqueada(ff.nino_id, ff.firmante_id, ff.tutor_id)
       AND (p_todos OR privado.es_responsable(privado.centro_de_nino(ff.nino_id)))
       AND (p_centro_id IS NULL OR privado.centro_de_nino(ff.nino_id) = p_centro_id)
    UNION ALL
    SELECT 'etiqueta_familia', e.bloqueada_en::date
      FROM privado.etiquetas_familia_bloqueadas e
     WHERE p_sujeto_tipo = 'usuario'
       AND EXISTS (SELECT 1 FROM public.familia_tutores ft
                    WHERE ft.familia_id = e.familia_id AND ft.usuario_id = p_sujeto_id)
       AND (p_todos OR privado.es_responsable(e.centro_id))
       AND (p_centro_id IS NULL OR e.centro_id = p_centro_id)
  )
  SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'n', n, 'desde', desde) ORDER BY codigo)
    FROM (SELECT codigo, count(*) AS n, min(desde) AS desde FROM filas GROUP BY codigo) x;
$function$;

-- ---- Las familias que ya se quedaron sin nadie antes de esta migración ----
-- Las que tienen un niño purgado o un tutor purgado: el cierre decide con la misma regla.
DO $cierre$
DECLARE
  v_n integer := 0;
  v_f uuid;
BEGIN
  FOR v_f IN SELECT f.id FROM public.familias f
              WHERE f.etiqueta <> '[borrado]'
                AND (EXISTS (SELECT 1 FROM public.ninos n
                              WHERE n.familia_id = f.id AND n.deleted_reason = 'purga_rgpd')
                     OR EXISTS (SELECT 1 FROM public.familia_tutores ft
                                 WHERE ft.familia_id = f.id AND ft.deleted_at IS NOT NULL
                                   AND num_nonnulls(ft.nombre_completo, ft.email, ft.direccion_calle,
                                                    ft.direccion_numero, ft.direccion_cp, ft.direccion_ciudad,
                                                    ft.dni_documento_path, ft.telefono, ft.fecha_nacimiento,
                                                    ft.dni_numero, ft.estudios, ft.empresa) = 0))
  LOOP
    PERFORM privado.cerrar_etiqueta_familia(v_f);
    IF (SELECT etiqueta FROM public.familias WHERE id = v_f) = '[borrado]' THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RAISE NOTICE 'familias que ya estaban sin nadie, cerradas ahora: %', v_n;
END
$cierre$;

-- ---- Guarda de salida ----
DO $salida$
DECLARE
  v_md5      text;
  v_f        text;
  v_esperado text;
BEGIN
  FOR v_md5, v_f, v_esperado IN SELECT
      md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')), t.f, t.esperado
    FROM (VALUES ('privado.contenido_bloqueado(uuid,text,uuid)', 'b4a758836c0bb9fed65f8e6a6a449f51'),
                 ('privado.datos_bloqueados(text,uuid,boolean,uuid)', '85024f5884bd5313569765e628dcd34b'),
                 ('privado.cerrar_etiqueta_familia(uuid)', '2e79b45bf110d22bb84621dbff322245')) t(f, esperado)
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.f)
  LOOP
    IF v_md5 IS DISTINCT FROM v_esperado THEN
      RAISE EXCEPTION '% no es la del fichero: %', v_f, coalesce(v_md5, 'falta');
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_trigger
       WHERE tgname IN ('ninos_cierra_etiqueta_familia', 'familia_tutores_cierra_etiqueta_familia')
         AND NOT tgisinternal) <> 2 THEN
    RAISE EXCEPTION 'faltan los triggers del cierre';
  END IF;
  IF has_table_privilege('authenticated', 'privado.etiquetas_familia_bloqueadas', 'SELECT')
     OR has_table_privilege('anon', 'privado.etiquetas_familia_bloqueadas', 'SELECT')
     OR has_table_privilege('service_role', 'privado.etiquetas_familia_bloqueadas', 'SELECT')
     OR has_function_privilege('authenticated', 'privado.cerrar_etiqueta_familia(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'la copia bajo llave o su cierre se pueden leer o llamar desde fuera';
  END IF;
END
$salida$;
