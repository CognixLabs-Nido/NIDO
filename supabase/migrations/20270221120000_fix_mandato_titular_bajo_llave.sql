-- Los datos del titular de un mandato SEPA cerrado van bajo llave
-- (decisiones del 2026-12-02 del PR del mandato, en docs/specs/fallos-leidos-c/decisiones/).
--
-- Un mandato está cerrado si quien lo firmó está purgado en el centro, o si la familia se quedó sin nadie (ningún niño
-- sin purgar ni ningún tutor con datos): regla (c). Lo primero cubre el digital desde el primer momento; lo segundo, el
-- de papel, que firma la admin. Se calcula al leer (privado.mandato_cerrado).
--
-- De un mandato cerrado, sus siete datos del titular (titular, titular_documento, titular_direccion, nombre_tecleado,
-- firma_imagen, ip_address y user_agent) y su PDF, que los lleva dentro, solo se leen por datos bloqueados, con motivo.
-- Nada se borra: el nombre del titular lo sigue usando el servidor para el fichero de la remesa.
--   · Las sesiones dejan de leer las siete columnas de mandatos_sepa; las piden a titular_mandatos, que no da las de un
--     mandato cerrado.
--   · get_mandatos_remesa (el nombre del titular y el IBAN descifrado) solo la llama el servidor, después de que la ruta
--     autorice la sesión: ninguna sesión, tampoco la admin a pelo.
--   · abrir_documento_mandato niega el PDF de un mandato cerrado (55000 mandato_bloqueado); abrir_mandato_bloqueado lo
--     abre con motivo, y deja su fila en accesos_datos_bloqueados y en lecturas_mandato_sepa.
--   · Ninguna sesión lee el bucket mandato-sepa: una URL firmada sobrevive al cierre hasta que caduca (medido en la CI),
--     así que ninguna sesión puede emitirlas. El PDF lo sirve la ruta con el servidor.
--   · export_datos_sujeto no entrega de un mandato cerrado sus siete datos ni su PDF, y datos_bloqueados dice que
--     existen; contenido_bloqueado los da con motivo.
-- audit_log no cambia: ya excluye los siete datos del mandato (medido: 0 filas).
--
-- La regla de la familia sin nadie sale a privado.familia_sin_nadie, y cerrar_etiqueta_familia la usa (misma regla).
-- Las funciones reescritas, desde su definición viva (guarda de entrada por el md5 normalizado de su cuerpo).

DO $guarda$
DECLARE
  v_md5      text;
  v_f        text;
  v_esperado text;
BEGIN
  FOR v_md5, v_f, v_esperado IN SELECT
      md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')), t.f, t.esperado
    FROM (VALUES ('privado.contenido_bloqueado(uuid,text,uuid)', 'b4a758836c0bb9fed65f8e6a6a449f51'),
                 ('privado.datos_bloqueados(text,uuid,boolean,uuid)', '85024f5884bd5313569765e628dcd34b'),
                 ('privado.cerrar_etiqueta_familia(uuid)', '2e79b45bf110d22bb84621dbff322245'),
                 ('public.export_datos_sujeto(text,uuid,uuid)', 'aa23c66b53ada978bd5aca18e7feb225'),
                 ('public.get_mandatos_remesa(uuid)', '64c3ef42b79b9ce51e8ce45ac67c1ec9'),
                 ('public.abrir_documento_mandato(uuid,text)', 'd979106072b5ef3c909819f55c0ab2e8')) t(f, esperado)
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.f)
  LOOP
    IF v_md5 IS DISTINCT FROM v_esperado THEN
      RAISE EXCEPTION '% no es la leída: %', v_f, coalesce(v_md5, 'falta');
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname IN ('mandato_sepa_select', 'mandato_sepa_select_familia') AND cmd = 'SELECT') <> 2 THEN
    RAISE EXCEPTION 'las dos políticas de lectura del bucket mandato-sepa no son las leídas';
  END IF;
  IF (SELECT qual FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mandatos_sepa'
        AND policyname = 'mandatos_sepa_select') IS DISTINCT FROM '(es_admin(centro_id) OR es_tutor_de_familia(familia_id))' THEN
    RAISE EXCEPTION 'mandatos_sepa_select no es la leída (titular_mandatos la copia)';
  END IF;
  IF to_regprocedure('privado.mandato_cerrado(uuid,uuid,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'privado.mandato_cerrado ya existe';
  END IF;
END
$guarda$;

-- ---- La regla, una sola vez: la familia que se quedó sin nadie ----
-- Ningún niño sin purgar ni ningún tutor con datos (fila viva, o dada de baja con alguno de los doce datos
-- personales que la purga vacía). La misma de 20270220120000, sacada a su función: la usan la etiqueta y el mandato.
CREATE FUNCTION privado.familia_sin_nadie(p_familia_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = ''
AS $function$
  SELECT NOT EXISTS (SELECT 1 FROM public.ninos n
                      WHERE n.familia_id = p_familia_id AND n.deleted_reason IS DISTINCT FROM 'purga_rgpd')
     AND NOT EXISTS (SELECT 1 FROM public.familia_tutores ft
                      WHERE ft.familia_id = p_familia_id
                        AND (ft.deleted_at IS NULL
                             OR num_nonnulls(ft.nombre_completo, ft.email, ft.direccion_calle, ft.direccion_numero,
                                             ft.direccion_cp, ft.direccion_ciudad, ft.dni_documento_path, ft.telefono,
                                             ft.fecha_nacimiento, ft.dni_numero, ft.estudios, ft.empresa) > 0));
$function$;
COMMENT ON FUNCTION privado.familia_sin_nadie(uuid) IS
  'Ningún niño sin purgar ni ningún tutor con datos en la familia (Jose, 2026-12-01 y 2026-12-02). La usan cerrar_etiqueta_familia y mandato_cerrado.';
REVOKE ALL ON FUNCTION privado.familia_sin_nadie(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ---- El mandato cerrado ----
-- Regla (c) (Jose, 2026-12-02): quien lo firmó está purgado en el centro, o la familia se quedó sin nadie. Lo primero
-- cubre el digital desde el primer momento; lo segundo, el de papel (que firma la admin) en cuanto no queda nadie.
-- Se calcula al leer: no hay que dispararlo.
CREATE FUNCTION privado.mandato_cerrado(p_familia_id uuid, p_usuario_id uuid, p_centro_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = ''
AS $function$
  SELECT privado.usuario_olvidado_en(p_usuario_id, p_centro_id) OR privado.familia_sin_nadie(p_familia_id);
$function$;
COMMENT ON FUNCTION privado.mandato_cerrado(uuid, uuid, uuid) IS
  'Los siete datos del titular del mandato están bajo llave: quien firmó está purgado en el centro o la familia se quedó sin nadie (Jose, 2026-12-02, regla c).';
REVOKE ALL ON FUNCTION privado.mandato_cerrado(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ---- Las siete columnas, fuera de la lectura de las sesiones ----
-- titular, titular_documento, titular_direccion, nombre_tecleado, firma_imagen, ip_address y user_agent: las sesiones
-- las leen por titular_mandatos, que no da las de un mandato cerrado. El servidor (la remesa) y las funciones las
-- siguen leyendo. Cada columna nueva de mandatos_sepa necesita su GRANT SELECT (columna) o su sitio en la función.
REVOKE SELECT ON TABLE public.mandatos_sepa FROM authenticated;
GRANT SELECT (id, centro_id, nino_id, usuario_id, identificador_mandato, documento_path, estado, texto_hash,
              fecha_firma, created_at, updated_at, deleted_at, iban_cifrado, metodo_firma, familia_id, iban_ultimos4,
              version_canonico, acreedor_cid, acreedor_nombre, documento_sha256, documento_idioma,
              plantilla_pdf_version, acreedor_direccion)
  ON public.mandatos_sepa TO authenticated;

CREATE FUNCTION public.titular_mandatos(p_ids uuid[])
 RETURNS TABLE(id uuid, titular text, titular_documento text, titular_direccion text, nombre_tecleado text,
               firma_imagen text, ip_address inet, user_agent text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = ''
AS $function$
  -- Las filas que la sesión ve (la condición de mandatos_sepa_select) y que no están cerradas.
  SELECT m.id, m.titular, m.titular_documento, m.titular_direccion, m.nombre_tecleado, m.firma_imagen,
         m.ip_address, m.user_agent
    FROM public.mandatos_sepa m
   WHERE m.id = ANY (p_ids)
     AND (public.es_admin(m.centro_id) OR public.es_tutor_de_familia(m.familia_id))
     AND NOT privado.mandato_cerrado(m.familia_id, m.usuario_id, m.centro_id);
$function$;
COMMENT ON FUNCTION public.titular_mandatos(uuid[]) IS
  'Los siete datos del titular de los mandatos que la sesión ve (mandatos_sepa_select), salvo los cerrados (privado.mandato_cerrado): esos, solo por ver_datos_bloqueados, con motivo.';
REVOKE ALL ON FUNCTION public.titular_mandatos(uuid[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.titular_mandatos(uuid[]) TO authenticated;

-- ---- El PDF de un mandato cerrado, con motivo ----
ALTER TABLE public.lecturas_mandato_sepa DROP CONSTRAINT lecturas_mandato_sepa_origen_check;
ALTER TABLE public.lecturas_mandato_sepa ADD CONSTRAINT lecturas_mandato_sepa_origen_check
  CHECK (origen = ANY (ARRAY['alta', 'ficha', 'recibos', 'export', 'datos_bloqueados']));

CREATE FUNCTION public.abrir_mandato_bloqueado(p_centro_id uuid, p_sujeto_tipo text, p_sujeto_id uuid,
                                               p_mandato_id uuid, p_motivo_tipo text, p_motivo text)
 RETURNS TABLE(documento_path text, identificador_mandato text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  m     public.mandatos_sepa%ROWTYPE;
BEGIN
  -- La puerta de ver_datos_bloqueados: la titular, con tipo y motivo.
  IF v_uid IS NULL OR p_centro_id IS NULL OR NOT privado.es_titular(p_centro_id) THEN
    RAISE EXCEPTION 'no autorizado a ver lo bloqueado de este centro' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_motivo_tipo IS NULL OR p_motivo_tipo NOT IN ('agencia_tributaria', 'juzgado', 'reclamacion',
                                                    'proteccion_datos', 'otro')
     OR p_motivo IS NULL OR char_length(btrim(p_motivo)) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'hace falta un motivo (de 10 a 1000 caracteres) y su tipo'
      USING ERRCODE = 'invalid_parameter_value', HINT = 'motivo';
  END IF;
  SELECT * INTO m FROM public.mandatos_sepa x WHERE x.id = p_mandato_id AND x.centro_id = p_centro_id;
  -- Solo un mandato cerrado, con su PDF, del sujeto por el que se pide: el mismo apartado que contenido_bloqueado.
  IF NOT FOUND OR m.documento_path IS NULL
     OR NOT privado.mandato_cerrado(m.familia_id, m.usuario_id, m.centro_id)
     OR NOT (CASE p_sujeto_tipo
              WHEN 'nino' THEN EXISTS (SELECT 1 FROM public.ninos n
                                        WHERE n.id = p_sujeto_id AND n.familia_id = m.familia_id
                                          AND privado.nino_bloqueado(n.id))
              WHEN 'usuario' THEN privado.usuario_olvidado_en(p_sujeto_id, p_centro_id)
                                  AND (m.usuario_id = p_sujeto_id
                                       OR EXISTS (SELECT 1 FROM public.familia_tutores ft
                                                   WHERE ft.familia_id = m.familia_id
                                                     AND ft.usuario_id = p_sujeto_id))
              ELSE false END) THEN
    RAISE EXCEPTION 'este mandato no está bloqueado para este sujeto'
      USING ERRCODE = 'object_not_in_prerequisite_state', HINT = 'no_bloqueado';
  END IF;
  INSERT INTO public.accesos_datos_bloqueados
    (centro_id, sujeto_tipo, sujeto_id, lector_id, motivo_tipo, motivo, accion, apartados)
  VALUES (p_centro_id, p_sujeto_tipo::public.olvido_sujeto_tipo, p_sujeto_id, v_uid, p_motivo_tipo,
          btrim(p_motivo), 'descargar', ARRAY['titular_mandato']);
  INSERT INTO public.lecturas_mandato_sepa (mandato_id, centro_id, lector_id, rol_lector, origen)
  VALUES (m.id, m.centro_id, v_uid, 'admin', 'datos_bloqueados');
  RETURN QUERY SELECT m.documento_path, m.identificador_mandato;
END
$function$;
COMMENT ON FUNCTION public.abrir_mandato_bloqueado(uuid, text, uuid, uuid, text, text) IS
  'El PDF de un mandato cerrado, por datos bloqueados: la titular, con motivo; deja su fila en accesos_datos_bloqueados y en lecturas_mandato_sepa antes de que la ruta lea un byte (Jose, 2026-12-02).';
REVOKE ALL ON FUNCTION public.abrir_mandato_bloqueado(uuid, text, uuid, uuid, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.abrir_mandato_bloqueado(uuid, text, uuid, uuid, text, text) TO authenticated;

-- ---- La etiqueta usa la misma regla (sin cambio de comportamiento) ----
CREATE OR REPLACE FUNCTION privado.cerrar_etiqueta_familia(p_familia_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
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
  -- Un niño sin purgar o un tutor con datos: la etiqueta es de ellos (la regla, en privado.familia_sin_nadie,
  -- 20270221120000; la misma que cierra el mandato).
  IF NOT privado.familia_sin_nadie(p_familia_id) THEN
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

-- ---- La remesa: solo el servidor ----
CREATE OR REPLACE FUNCTION public.get_mandatos_remesa(p_remesa_id uuid)
 RETURNS TABLE(recibo_id uuid, familia_id uuid, familia_etiqueta text, total_centimos integer, identificador_mandato text, iban text, titular text, fecha_mandato date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_clave  text := public._get_sepa_key();
  v_centro uuid := public.centro_de_remesa(p_remesa_id);
BEGIN
  IF v_centro IS NULL THEN
    RAISE EXCEPTION 'Remesa no encontrada';
  END IF;
  -- 20270221120000: lleva el nombre del titular y el IBAN descifrado. Solo el servidor, después de que la ruta
  -- autorice la sesión (la remesa por su RLS, `remesas_select`, que es `es_admin` de su centro). Una sesión no la
  -- llama: ni la admin a pelo.
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'solo el servidor genera la remesa' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.familia_id,
    f.etiqueta,
    r.total_centimos,
    m.identificador_mandato,
    CASE
      WHEN m.iban_cifrado IS NULL THEN NULL
      ELSE pgp_sym_decrypt(m.iban_cifrado, v_clave)
    END,
    m.titular,
    m.fecha_mandato
  FROM public.recibos_remesa rr
  JOIN public.recibos r ON r.id = rr.recibo_id
  -- F-4-5: familia del recibo DIRECTA (antes se puenteaba por ninos; roto con nino_id NULL).
  JOIN public.familias f ON f.id = r.familia_id
  -- Mandato ACTIVO más reciente de la FAMILIA (determinista). LEFT JOIN: si no hay,
  -- la fila sale con los campos de mandato en NULL (el generador la señala y rechaza).
  LEFT JOIN LATERAL (
    SELECT
      ms.identificador_mandato,
      ms.iban_cifrado,
      ms.titular,
      COALESCE(ms.fecha_firma, ms.created_at)::date AS fecha_mandato
    FROM public.mandatos_sepa ms
    WHERE ms.familia_id = r.familia_id
      AND ms.estado = 'activo'
      AND ms.deleted_at IS NULL
    ORDER BY ms.fecha_firma DESC NULLS LAST, ms.created_at DESC, ms.id DESC
    LIMIT 1
  ) m ON true
  WHERE rr.remesa_id = p_remesa_id
    AND r.metodo = 'sepa'
    -- Gate defensivo (ver cabecera): red contra borradores/estados no cobrables en un
    -- enlace ya creado. Incluye enviado_banco para permitir la RE-DESCARGA (G1).
    AND r.estado IN ('pendiente_procesar', 'enviado_banco')
    AND r.deleted_at IS NULL
  ORDER BY r.familia_id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.get_mandatos_remesa(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_mandatos_remesa(uuid) TO service_role;

-- ---- El PDF de la ruta normal: el de un mandato cerrado, no ----
CREATE OR REPLACE FUNCTION public.abrir_documento_mandato(p_mandato_id uuid, p_origen text)
 RETURNS TABLE(documento_path text, identificador_mandato text, fecha_firma timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  m     public.mandatos_sepa%ROWTYPE;
  v_rol text;
BEGIN
  IF p_origen IS NULL OR p_origen NOT IN ('alta', 'ficha', 'recibos', 'export') THEN
    RAISE EXCEPTION 'origen no válido' USING ERRCODE = '22023', HINT = 'origen';
  END IF;
  SELECT * INTO m FROM public.mandatos_sepa x WHERE x.id = p_mandato_id AND x.deleted_at IS NULL;
  -- Un mandato que no existe y uno ajeno contestan lo mismo: no se dice cuál es.
  IF v_uid IS NULL OR NOT FOUND OR m.documento_path IS NULL THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  -- 20270221120000: el documento de un titular purgado (o de una familia que se quedó sin nadie) está bajo
  -- llave: solo por datos bloqueados, con motivo (abrir_mandato_bloqueado). Antes de dejar ninguna lectura.
  IF (public.es_admin(m.centro_id) OR public.es_tutor_de_familia(m.familia_id))
     AND privado.mandato_cerrado(m.familia_id, m.usuario_id, m.centro_id) THEN
    RAISE EXCEPTION 'el documento está bloqueado' USING ERRCODE = '55000', HINT = 'mandato_bloqueado';
  END IF;
  IF public.es_admin(m.centro_id) THEN
    v_rol := CASE
      WHEN EXISTS (SELECT 1 FROM public.roles_usuario r WHERE r.usuario_id = v_uid AND r.centro_id = m.centro_id
                     AND r.rol::text = 'admin' AND r.deleted_at IS NULL) THEN 'admin'
      WHEN EXISTS (SELECT 1 FROM public.roles_usuario r WHERE r.usuario_id = v_uid AND r.centro_id = m.centro_id
                     AND r.rol::text = 'directora' AND r.deleted_at IS NULL) THEN 'directora'
      ELSE 'superusuario' END;
  ELSIF public.es_tutor_de_familia(m.familia_id) THEN
    v_rol := 'tutor';
  ELSE
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.lecturas_mandato_sepa (mandato_id, centro_id, lector_id, rol_lector, origen)
  VALUES (m.id, m.centro_id, v_uid, v_rol, p_origen);
  RETURN QUERY SELECT m.documento_path, m.identificador_mandato, m.fecha_firma;
END $function$;

-- ---- El export: sin los datos del titular ni el PDF de un mandato cerrado ----
CREATE OR REPLACE FUNCTION public.export_datos_sujeto(p_sujeto_tipo text, p_sujeto_id uuid, p_centro_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_self   boolean;
  v_admin  boolean;
  v_centro uuid;
  v_email  text;
  v_bloq   boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'no autorizado a exportar este sujeto'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ---------------------------------------------------------------- USUARIO
  IF p_sujeto_tipo = 'usuario' THEN
    v_self := v_uid = p_sujeto_id;
    IF NOT v_self AND NOT EXISTS (
      SELECT 1 FROM public.roles_usuario ru
       WHERE ru.usuario_id = p_sujeto_id
         AND ru.deleted_at IS NULL
         AND privado.es_responsable(ru.centro_id)
         AND (p_centro_id IS NULL OR ru.centro_id = p_centro_id)
    ) THEN
      RAISE EXCEPTION 'no autorizado a exportar este sujeto'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- Sin centro, la persona entera: solo ella misma o el superusuario (art. 15, 2026-11-30). La
    -- Dirección pide desde un centro y recibe lo de ese centro (los centros no se cruzan). Después de
    -- autorizar: a quien no puede exportarla se le contesta lo de siempre, 42501.
    IF p_centro_id IS NULL AND NOT v_self AND NOT public.is_superadmin() THEN
      RAISE EXCEPTION 'export de una persona: falta el centro desde el que se pide'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_sujeto_id;

    -- Cada fila con centro pasa si es el propio usuario o si quien exporta es admin de ese
    -- centro (centro NULL nunca: es_responsable(NULL) es FALSE).
    RETURN jsonb_build_object(
      'preferencias', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'clave', p.clave, 'valor', p.valor, 'actualizado_en', p.updated_at)
               ORDER BY p.clave)
          FROM public.preferencias_usuario p
         WHERE p.usuario_id = p_sujeto_id), '[]'::jsonb),

      'dispositivos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'actualizado_en', s.updated_at,
                 'navegador', s.user_agent, 'registrado_en', s.created_at,
                 'ultima_actividad', s.last_active_at)
               ORDER BY s.created_at)
          FROM public.push_subscriptions s
         WHERE s.usuario_id = p_sujeto_id), '[]'::jsonb),

      'lecturas_conversaciones', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'conversacion_id', l.conversacion_id, 'leido_hasta', l.last_read_at)
               ORDER BY l.last_read_at)
          FROM public.lectura_conversacion l
          JOIN public.conversaciones c ON c.id = l.conversacion_id
         WHERE l.usuario_id = p_sujeto_id
           AND (v_self OR (c.centro_id IS NOT NULL AND privado.es_responsable(c.centro_id)))
           AND (p_centro_id IS NULL OR c.centro_id = p_centro_id)), '[]'::jsonb),

      'lecturas_anuncios', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'anuncio_id', l.anuncio_id, 'anuncio', a.titulo, 'leido_en', l.leido_at)
               ORDER BY l.leido_at)
          FROM public.lectura_anuncio l
          JOIN public.anuncios a ON a.id = l.anuncio_id
         WHERE l.usuario_id = p_sujeto_id
           AND (v_self OR (a.centro_id IS NOT NULL AND privado.es_responsable(a.centro_id)))
           AND (p_centro_id IS NULL OR a.centro_id = p_centro_id)), '[]'::jsonb),

      'invitaciones', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'email', i.email, 'nombre_completo', i.nombre_completo,
                 'rol_objetivo', i.rol_objetivo, 'tipo_vinculo', i.tipo_vinculo,
                 -- 2c (2026-11-02, columnas-export.ts)
                 'tipo_personal_aula', i.tipo_personal_aula,
                 'enviada_en', i.created_at, 'expira_en', i.expires_at,
                 'aceptada_en', i.accepted_at, 'rechazada_en', i.rejected_at)
               ORDER BY i.created_at)
          FROM public.invitaciones i
         WHERE v_email IS NOT NULL
           AND lower(i.email) = lower(v_email)
           AND (v_self OR privado.es_responsable(i.centro_id))
           AND (p_centro_id IS NULL OR i.centro_id = p_centro_id)), '[]'::jsonb),

      'lista_espera_contacto', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', le.created_at, 'actualizado_en', le.updated_at,
                 'telefono_tutor', le.telefono_tutor, 'email_tutor', le.email_tutor,
                 -- 2c (2026-11-02, columnas-export.ts): el prospecto entero, nota incluida
                 'nombre_nino', le.nombre_nino, 'apellidos_nino', le.apellidos_nino,
                 'fecha_nacimiento', le.fecha_nacimiento, 'nota', le.nota,
                 'posicion', le.posicion, 'estado', le.estado, 'curso', ca.nombre,
                 'descartado_en', le.descartado_at)
               ORDER BY le.created_at)
          FROM public.lista_espera le
          LEFT JOIN public.cursos_academicos ca ON ca.id = le.curso_academico_id
         WHERE le.tutor_usuario_id = p_sujeto_id
           AND (v_self OR privado.es_responsable(le.centro_id))
           AND (p_centro_id IS NULL OR le.centro_id = p_centro_id)), '[]'::jsonb),

      'exportaciones', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'exportado_en', e.created_at,
                 'solicitado_por_ti', e.solicitado_por = p_sujeto_id)
               ORDER BY e.created_at)
          FROM public.export_log e
         WHERE e.sujeto_tipo = 'usuario' AND e.sujeto_id = p_sujeto_id
           AND (v_self OR privado.es_responsable(e.centro_id))
           AND (p_centro_id IS NULL OR e.centro_id = p_centro_id)), '[]'::jsonb),

      'solicitudes_olvido', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', o.created_at,
                 -- 2c (2026-11-02, columnas-export.ts)
                 'por_plazo', o.por_plazo,
                 'solicitado_en', o.solicitado_en, 'estado', o.estado,
                 'pedida_por_centro', o.pedida_por_centro, 'inmediato', o.inmediato,
                 'confirmada_en', o.confirmada_en, 'gracia_hasta', o.gracia_hasta,
                 'rechazada_en', o.rechazada_en, 'motivo_rechazo', o.motivo_rechazo,
                 'retirada_en', o.retirada_en, 'nota_centro', o.nota_centro,
                 'purgado_en', o.purgado_en)
               ORDER BY o.solicitado_en)
          FROM public.olvido_solicitudes o
         WHERE o.sujeto_tipo = 'usuario' AND o.sujeto_id = p_sujeto_id
           AND (v_self OR privado.es_responsable(o.centro_id))
           AND (p_centro_id IS NULL OR o.centro_id = p_centro_id)), '[]'::jsonb),

      -- Su perfil de tutor en cada familia (solo su fila, no la del otro tutor).
      'perfiles_familia', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', ft.created_at, 'actualizado_en', ft.updated_at, 'borrado_en', ft.deleted_at,
                 'familia_id', ft.familia_id, 'rol_familia', ft.rol_familia,
                 'nombre_completo', ft.nombre_completo, 'email', ft.email,
                 'direccion_calle', ft.direccion_calle, 'direccion_numero', ft.direccion_numero,
                 'direccion_cp', ft.direccion_cp, 'direccion_ciudad', ft.direccion_ciudad,
                 'dni_documento_path', ft.dni_documento_path,
                 -- Fase 6 (20270118120000): los cinco datos nuevos, de SU fila.
                 'telefono', ft.telefono, 'fecha_nacimiento', ft.fecha_nacimiento,
                 'dni_numero', ft.dni_numero, 'estudios', ft.estudios, 'empresa', ft.empresa)
               ORDER BY ft.created_at)
          FROM public.familia_tutores ft
          JOIN public.familias f ON f.id = ft.familia_id
         WHERE ft.usuario_id = p_sujeto_id AND ft.deleted_at IS NULL
           AND (v_self OR privado.es_responsable(f.centro_id))
           AND (p_centro_id IS NULL OR f.centro_id = p_centro_id)), '[]'::jsonb),

      -- Los mandatos que firmó él. Del IBAN, solo los 4 últimos dígitos.
      'mandatos_sepa', COALESCE((
        -- 20270221120000: de un mandato cerrado (titular purgado o familia sin nadie), sin los datos del titular
        -- ni el PDF: están bloqueados, y `datos_bloqueados` dice que existen.
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'texto_hash', m.texto_hash, 'creado_en', m.created_at, 'actualizado_en', m.updated_at, 'borrado_en', m.deleted_at, 'familia_id', m.familia_id,
                 'identificador_mandato', m.identificador_mandato, 'titular', m.titular,
                 'iban_ultimos4', m.iban_ultimos4, 'estado', m.estado,
                 'metodo_firma', m.metodo_firma, 'fecha_firma', m.fecha_firma,
                 'nombre_tecleado', m.nombre_tecleado, 'firma_imagen', m.firma_imagen,
                 'ip_firma', host(m.ip_address), 'navegador_firma', m.user_agent,
                 'documento_path', m.documento_path,
                 -- 0c-1 (20261229120000): el texto canónico v2 y sus datos
                 'version_canonico', m.version_canonico,
                 'titular_documento', m.titular_documento, 'titular_direccion', m.titular_direccion,
                 'acreedor_cid', m.acreedor_cid, 'acreedor_nombre', m.acreedor_nombre)
                 - CASE WHEN privado.mandato_cerrado(m.familia_id, m.usuario_id, m.centro_id)
                        THEN ARRAY['titular', 'nombre_tecleado', 'firma_imagen', 'ip_firma', 'navegador_firma',
                                   'titular_documento', 'titular_direccion', 'documento_path']
                        ELSE ARRAY[]::text[] END
               ORDER BY m.created_at)
          FROM public.mandatos_sepa m
         WHERE m.usuario_id = p_sujeto_id AND m.deleted_at IS NULL
           AND (v_self OR privado.es_responsable(m.centro_id))
           AND (p_centro_id IS NULL OR m.centro_id = p_centro_id)), '[]'::jsonb),

      -- Cobros de cada familia de la que es tutor (los dos tutores reciben lo mismo).
      'cobros_familia', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'id', f.id, 'creado_en', f.created_at, 'actualizado_en', f.updated_at, 'borrado_en', f.deleted_at, 'motivo_borrado', f.deleted_reason,
                 'familia', f.etiqueta, 'metodo_pago', f.metodo_pago,
                 -- 2c (2026-11-02, columnas-export.ts)
                 'metodo_pago_manual', f.metodo_pago_manual,
                 'recibos', COALESCE((
                   SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', r.created_at, 'actualizado_en', r.updated_at, 'borrado_en', r.deleted_at,
                            'id', r.id,
                            'anio', r.anio, 'mes', r.mes, 'estado', r.estado, 'metodo', r.metodo,
                            'total_centimos', r.total_centimos, 'es_esporadico', r.es_esporadico,
                            'concepto_esporadico', r.concepto_esporadico,
                            'fecha_envio_banco', r.fecha_envio_banco,
                            'fecha_devolucion', r.fecha_devolucion,
                            'cobro_forma', r.cobro_forma, 'cobro_fecha', r.cobro_fecha,
                            'cobro_nota', r.cobro_nota,
                            'cobro_importe_centimos', r.cobro_importe_centimos,
                            'devolucion_gastos_centimos', r.devolucion_gastos_centimos,
                            'devolucion_salida', r.devolucion_salida,
                            -- 20261215120000: la red del export (columnas-export.ts).
                            'regiro_de', r.devuelto_de_recibo_id,
                            'diferencia_de', r.diferencia_de_recibo_id,
                            'fecha_cobro_banco', r.fecha_cobro_banco,
                            'lineas', COALESCE((
                              SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', lr.created_at, 'arrastre_de_recibo_id', lr.arrastre_de_recibo_id, 'sobrante_de_desborde_id', lr.sobrante_de_desborde_id,
                                       'descripcion', lr.descripcion, 'cantidad', lr.cantidad,
                                       'precio_unitario_centimos', lr.precio_unitario_centimos,
                 -- 2c (2026-11-02, columnas-export.ts)
                 'origen', lr.origen,
                                       'importe_centimos', lr.importe_centimos)
                                     ORDER BY lr.created_at, lr.id)
                                FROM public.lineas_recibo lr
                               WHERE lr.recibo_id = r.id), '[]'::jsonb))
                          ORDER BY r.anio, r.mes, r.created_at)
                     FROM public.recibos r
                    WHERE r.familia_id = f.id AND r.deleted_at IS NULL), '[]'::jsonb),
                 'metodos_pago', COALESCE((
                   SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', mp.created_at, 'actualizado_en', mp.updated_at, 'borrado_en', mp.deleted_at,
                            'anio', mp.anio, 'mes', mp.mes, 'metodo', mp.metodo)
                          ORDER BY mp.anio, mp.mes)
                     FROM public.metodo_pago_familia mp
                    WHERE mp.familia_id = f.id AND mp.deleted_at IS NULL), '[]'::jsonb),
                 'conceptos_asignados', COALESCE((
                   SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', ac.created_at, 'actualizado_en', ac.updated_at, 'borrado_en', ac.deleted_at,
                 -- 2c (2026-11-02, columnas-export.ts)
                            'origen', ac.origen,
                            'concepto', cc.nombre, 'cantidad', ac.cantidad_default,
                            'importe_especial_centimos', ac.importe_override_centimos,
                            'porcentaje_especial_bp', ac.porcentaje_override_bp,
                            'vigencia_desde', ac.vigencia_desde,
                            'vigencia_hasta', ac.vigencia_hasta)
                          ORDER BY ac.created_at)
                     FROM public.asignacion_concepto ac
                     JOIN public.conceptos_cobro cc ON cc.id = ac.concepto_id
                    WHERE ac.familia_id = f.id AND ac.deleted_at IS NULL), '[]'::jsonb),
                 'beca_comedor_excesos', COALESCE((
                   SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'id', d.id, 'recibo_id', d.recibo_id, 'creado_en', d.created_at, 'actualizado_en', d.updated_at,
                            'anio', d.anio, 'mes', d.mes, 'origen', d.origen,
                            'cuota_total_centimos', d.cuota_total_centimos,
                            'beca_total_centimos', d.beca_total_centimos,
                            'exceso_centimos', d.exceso_centimos,
                            'estado', d.estado, 'via', d.via, 'resuelto_en', d.resuelto_at)
                          ORDER BY d.anio, d.mes)
                     FROM public.beca_comedor_desborde d
                    WHERE d.familia_id = f.id), '[]'::jsonb),
                 'beca_comedor_transferencias', COALESCE((
                   SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'recibo_id', bt.recibo_id, 'creado_en', bt.created_at, 'actualizado_en', bt.updated_at,
                            'anio', bt.anio, 'mes', bt.mes, 'origen', bt.origen,
                            'importe_centimos', bt.importe_centimos,
                            'estado', bt.estado, 'realizada_en', bt.realizada_at)
                          ORDER BY bt.anio, bt.mes)
                     FROM public.beca_comedor_transferencia bt
                    WHERE bt.familia_id = f.id), '[]'::jsonb))
               ORDER BY f.created_at)
          FROM public.familias f
         WHERE f.id IN (SELECT ft.familia_id FROM public.familia_tutores ft
                         WHERE ft.usuario_id = p_sujeto_id AND ft.deleted_at IS NULL)
           AND (v_self OR privado.es_responsable(f.centro_id))
           AND (p_centro_id IS NULL OR f.centro_id = p_centro_id)), '[]'::jsonb),

      -- Retención (PR-7): lo que se conserva por obligación legal y está bloqueado. No sale, y
      -- no se calla: qué es, cuánto y desde cuándo.
      'datos_bloqueados', privado.datos_bloqueados('usuario', p_sujeto_id, v_self, p_centro_id),
      'consultas_datos_bloqueados', privado.consultas_datos_bloqueados('usuario', p_sujeto_id, v_self, p_centro_id),

      -- El alcance de las lecturas que la app hace con la sesión (no sale en el export): los centros y
      -- los niños de la persona, de todos (sin centro) o del pedido. Lo que fija el centro de cada fila
      -- es el centro del niño o la columna centro_id de la fila; se mira la tabla, no la RLS de quien
      -- pide, para que a la persona no se le caiga un niño con el que ya no tiene vínculo.
      '_alcance', jsonb_build_object(
        'ninos', COALESCE((
          SELECT jsonb_agg(DISTINCT x.nino_id)
            FROM (SELECT c.nino_id FROM public.consentimientos c
                   WHERE c.usuario_id = p_sujeto_id AND c.nino_id IS NOT NULL
                  UNION SELECT v.nino_id FROM public.vinculos_familiares v WHERE v.usuario_id = p_sujeto_id
                  UNION SELECT au.nino_id FROM public.ausencias au WHERE au.reportada_por = p_sujeto_id
                  UNION SELECT fa.nino_id FROM public.firmas_autorizacion fa WHERE fa.firmante_id = p_sujeto_id
                  UNION SELECT ff.nino_id FROM public.firmas_ficha ff WHERE ff.firmante_id = p_sujeto_id) x
            JOIN public.ninos n ON n.id = x.nino_id
           WHERE p_centro_id IS NULL OR n.centro_id = p_centro_id), '[]'::jsonb),
        'centros', CASE WHEN p_centro_id IS NOT NULL THEN jsonb_build_array(p_centro_id) ELSE COALESCE((
          SELECT jsonb_agg(DISTINCT x.centro_id)
            FROM (SELECT ru.centro_id FROM public.roles_usuario ru WHERE ru.usuario_id = p_sujeto_id
                  UNION SELECT cv.centro_id FROM public.conversaciones cv
                   WHERE cv.tutor_id = p_sujeto_id
                      OR cv.nino_id IN (SELECT v.nino_id FROM public.vinculos_familiares v
                                         WHERE v.usuario_id = p_sujeto_id)
                  UNION SELECT ci.centro_id FROM public.cita_invitados ci WHERE ci.usuario_id = p_sujeto_id
                  UNION SELECT r.centro_id FROM public.recordatorios r WHERE r.usuario_destinatario_id = p_sujeto_id
                  UNION SELECT fd.centro_id FROM public.firmas_documentos_centro fd WHERE fd.firmante_id = p_sujeto_id
                  UNION SELECT ms.centro_id FROM public.mandatos_sepa ms WHERE ms.usuario_id = p_sujeto_id
                  UNION SELECT n.centro_id
                    FROM (SELECT c.nino_id FROM public.consentimientos c
                           WHERE c.usuario_id = p_sujeto_id AND c.nino_id IS NOT NULL
                          UNION SELECT v.nino_id FROM public.vinculos_familiares v WHERE v.usuario_id = p_sujeto_id
                          UNION SELECT au.nino_id FROM public.ausencias au WHERE au.reportada_por = p_sujeto_id
                          UNION SELECT fa.nino_id FROM public.firmas_autorizacion fa WHERE fa.firmante_id = p_sujeto_id
                          UNION SELECT ff.nino_id FROM public.firmas_ficha ff WHERE ff.firmante_id = p_sujeto_id) y
                    JOIN public.ninos n ON n.id = y.nino_id) x), '[]'::jsonb) END)
    );
  END IF;

  -- ---------------------------------------------------------------- NIÑO
  IF p_sujeto_tipo = 'nino' THEN
    v_centro := privado.centro_de_nino(p_sujeto_id);
    IF v_centro IS NULL THEN
      RAISE EXCEPTION 'no autorizado a exportar este sujeto'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    v_admin := privado.es_responsable(v_centro);
    v_bloq  := privado.nino_bloqueado(p_sujeto_id);
    IF NOT v_admin AND NOT public.es_tutor_legal_de(p_sujeto_id) THEN
      RAISE EXCEPTION 'no autorizado a exportar este sujeto'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- La Dirección exporta al niño desde su centro; sin centro, su tutor legal o el superusuario.
    IF p_centro_id IS NOT NULL AND p_centro_id <> v_centro THEN
      RAISE EXCEPTION 'no autorizado a exportar este sujeto'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF p_centro_id IS NULL AND NOT public.es_tutor_legal_de(p_sujeto_id) AND NOT public.is_superadmin() THEN
      RAISE EXCEPTION 'export de un niño: falta el centro desde el que se pide'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    RETURN jsonb_build_object(
      -- Su prospecto entero.
      'lista_espera', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'actualizado_en', le.updated_at,
                 'nombre_nino', le.nombre_nino, 'apellidos_nino', le.apellidos_nino,
                 'fecha_nacimiento', le.fecha_nacimiento, 'telefono_tutor', le.telefono_tutor,
                 'email_tutor', le.email_tutor, 'nota', le.nota, 'posicion', le.posicion,
                 'estado', le.estado, 'curso', ca.nombre, 'apuntado_en', le.created_at,
                 -- 2d (2026-11-02, columnas-export.ts)
                 'descartado_en', le.descartado_at)
               ORDER BY le.created_at)
          FROM public.lista_espera le
          LEFT JOIN public.cursos_academicos ca ON ca.id = le.curso_academico_id
         WHERE le.nino_id = p_sujeto_id), '[]'::jsonb),

      -- Sin motivo_baja. La familia, solo activa/baja (como get_recorrido_nino_familia).
      'matriculas', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', m.created_at, 'borrado_en', m.deleted_at,
                 'id', m.id, 'aula', a.nombre, 'curso', ca.nombre, 'estado', m.estado,
                 'fecha_alta', m.fecha_alta, 'fecha_baja', m.fecha_baja,
                 'activada_en', m.activada_at)
               ORDER BY ca.fecha_inicio, m.fecha_alta, m.id)
          FROM public.matriculas m
          JOIN public.aulas a ON a.id = m.aula_id
          JOIN public.cursos_academicos ca ON ca.id = m.curso_academico_id
         WHERE m.nino_id = p_sujeto_id AND m.deleted_at IS NULL
           AND (v_admin OR m.estado IN ('activa', 'baja'))), '[]'::jsonb),

      -- Por sujeto, no por quién firmó: sale también el que dio el otro tutor.
      'consentimientos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', c.created_at,
                 'tipo', c.tipo, 'version_texto', c.version, 'aceptado_en', c.aceptado_en,
                 'revocado_en', c.revocado_en, 'metodo_firma', c.metodo_firma,
                 'otorgado_por', u.nombre_completo)
               ORDER BY c.aceptado_en)
          FROM public.consentimientos c
          LEFT JOIN public.usuarios u ON u.id = c.usuario_id
         WHERE c.nino_id = p_sujeto_id AND NOT v_bloq
           AND NOT privado.usuario_olvidado_en(c.usuario_id, v_centro)), '[]'::jsonb),

      'acuses_alta', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'tipo', aa.tipo, 'metodo', aa.metodo, 'aceptado_en', aa.aceptado_en)
               ORDER BY aa.aceptado_en)
          FROM public.acuses_alta aa
         WHERE aa.nino_id = p_sujeto_id AND NOT v_bloq
           AND NOT (aa.firmante_id IS NOT NULL
                    AND privado.usuario_olvidado_en(aa.firmante_id, aa.centro_id))), '[]'::jsonb),

      'cambios_solicitados', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'entidad', cp.entidad, 'campo', cp.campo,
                 'valor_propuesto', cp.valor_propuesto, 'detalle', cp.payload,
                 'estado', cp.estado, 'solicitado_en', cp.created_at,
                 'decidido_en', cp.decided_at)
               ORDER BY cp.created_at)
          FROM public.cambios_pendientes cp
         WHERE cp.nino_id = p_sujeto_id), '[]'::jsonb),

      'fin_de_curso', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('curso', ca.nombre, 'registrado_en', rf.created_at)
               ORDER BY rf.created_at)
          FROM public.rollover_finaliza rf
          JOIN public.cursos_academicos ca ON ca.id = rf.curso_academico_id
         WHERE rf.nino_id = p_sujeto_id), '[]'::jsonb),

      'citas', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', ci.created_at, 'actualizado_en', ci.updated_at,
                 'titulo', ci.titulo, 'tipo', ci.tipo, 'fecha', ci.fecha,
                 'hora_inicio', ci.hora_inicio, 'hora_fin', ci.hora_fin, 'lugar', ci.lugar,
                 'descripcion', ci.descripcion, 'estado', ci.estado)
               ORDER BY ci.fecha, ci.hora_inicio)
          FROM public.citas ci
         WHERE ci.nino_id = p_sujeto_id), '[]'::jsonb),

      'eventos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'id', e.id, 'creado_en', e.created_at, 'actualizado_en', e.updated_at,
                 'titulo', e.titulo, 'tipo', e.tipo, 'fecha', e.fecha, 'fecha_fin', e.fecha_fin,
                 'hora_inicio', e.hora_inicio, 'hora_fin', e.hora_fin, 'lugar', e.lugar,
                 'descripcion', e.descripcion, 'estado', e.estado,
                 -- 2d (2026-11-02, columnas-export.ts)
                 'requiere_confirmacion', e.requiere_confirmacion)
               ORDER BY e.fecha, e.hora_inicio)
          FROM public.eventos e
         WHERE e.nino_id = p_sujeto_id), '[]'::jsonb),

      'confirmaciones_eventos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'evento_id', ce.evento_id, 'creado_en', ce.created_at, 'actualizado_en', ce.updated_at,
                 'evento', e.titulo, 'fecha_evento', e.fecha, 'estado', ce.estado,
                 'comentario', ce.comentario, 'confirmado_at', ce.confirmado_at)
               ORDER BY e.fecha)
          FROM public.confirmaciones_evento ce
          JOIN public.eventos e ON e.id = ce.evento_id
         WHERE ce.nino_id = p_sujeto_id), '[]'::jsonb),

      -- Los dirigidos a la familia sobre el niño; los del personal son trabajo del centro.
      'recordatorios', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', r.created_at, 'actualizado_en', r.updated_at,
                 'titulo', r.titulo, 'descripcion', r.descripcion,
                 'vencimiento', r.vencimiento, 'completado_en', r.completado_en,
                 -- 2d (2026-11-02, columnas-export.ts)
                 'erroneo', r.erroneo)
               ORDER BY r.created_at)
          FROM public.recordatorios r
         WHERE r.nino_id = p_sujeto_id AND r.destinatario = 'familia_individual'), '[]'::jsonb),

      'conceptos_asignados', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', ac.created_at, 'actualizado_en', ac.updated_at, 'borrado_en', ac.deleted_at,
                 -- 2c (2026-11-02, columnas-export.ts)
                 'origen', ac.origen,
                 'concepto', cc.nombre, 'cantidad', ac.cantidad_default,
                 'importe_especial_centimos', ac.importe_override_centimos,
                            'porcentaje_especial_bp', ac.porcentaje_override_bp,
                 'vigencia_desde', ac.vigencia_desde, 'vigencia_hasta', ac.vigencia_hasta)
               ORDER BY ac.created_at)
          FROM public.asignacion_concepto ac
          JOIN public.conceptos_cobro cc ON cc.id = ac.concepto_id
         WHERE ac.nino_id = p_sujeto_id AND ac.deleted_at IS NULL), '[]'::jsonb),

      'lineas_recibo', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', lr.created_at, 'beca_tramo_id', lr.beca_tramo_id,
                 'anio', r.anio, 'mes', r.mes, 'descripcion', lr.descripcion,
                 'cantidad', lr.cantidad, 'importe_centimos', lr.importe_centimos,
                 -- 2c (2026-11-02, columnas-export.ts)
                 'precio_unitario_centimos', lr.precio_unitario_centimos, 'origen', lr.origen)
               ORDER BY r.anio, r.mes, lr.created_at)
          FROM public.lineas_recibo lr
          JOIN public.recibos r ON r.id = lr.recibo_id
         WHERE lr.nino_id = p_sujeto_id AND r.deleted_at IS NULL), '[]'::jsonb),

      'servicios_diarios', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', ps.created_at, 'actualizado_en', ps.updated_at,
                 'fecha', ps.fecha, 'servicio', ps.servicio, 'presente', ps.presente)
               ORDER BY ps.fecha, ps.servicio)
          FROM public.parte_servicio_diario ps
         WHERE ps.nino_id = p_sujeto_id), '[]'::jsonb),

      'servicios_pedidos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', sp.created_at, 'actualizado_en', sp.updated_at,
                 -- 8b (2026-11-14): lo que la familia pidió para cada servicio, y el concepto por su nombre.
                 'servicio', sp.servicio, 'respuesta', sp.respuesta, 'concepto', cc.nombre)
               ORDER BY sp.servicio)
          FROM public.peticion_servicio sp
          LEFT JOIN public.conceptos_cobro cc ON cc.id = sp.concepto_id
         WHERE sp.nino_id = p_sujeto_id), '[]'::jsonb),

      'gastos_gestion', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', gg.created_at, 'actualizado_en', gg.updated_at,
                 -- Fase 9 (2026-11-16): el curso, cómo se pagó, el importe de este niño si Dirección lo
                 -- cambió y cuándo se marcó cobrado. El justificante es un fichero: se dice si está.
                 'curso', k.nombre, 'forma', gg.forma, 'importe_centimos', gg.importe_centimos,
                 'con_justificante', gg.justificante_path IS NOT NULL, 'cobrado_en', gg.cobrado_at)
               ORDER BY k.fecha_inicio)
          FROM public.gastos_gestion gg
          JOIN public.cursos_academicos k ON k.id = gg.curso_academico_id
         WHERE gg.nino_id = p_sujeto_id), '[]'::jsonb),

      'beca_comedor_elegibilidad', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', be.created_at, 'actualizado_en', be.updated_at,
                 'curso', ca.nombre, 'fecha_alta', be.fecha_alta,
                 'fecha_baja', be.fecha_baja, 'activa', be.activa)
               ORDER BY be.fecha_alta)
          FROM public.beca_comedor_elegibilidad be
          JOIN public.cursos_academicos ca ON ca.id = be.curso_academico_id
         WHERE be.nino_id = p_sujeto_id), '[]'::jsonb),

      'beca_comedor_tramos', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'id', bt.id, 'tramo_padre_id', bt.tramo_padre_id, 'creado_en', bt.created_at, 'actualizado_en', bt.updated_at,
                 'anio_correspondiente', bt.anio_correspondiente,
                 'mes_correspondiente', bt.mes_correspondiente,
                 'anio_aplicacion', bt.anio_aplicacion, 'mes_aplicacion', bt.mes_aplicacion,
                 'importe_centimos', bt.importe_centimos, 'estado', bt.estado,
                 'origen', bt.origen)
               ORDER BY bt.anio_correspondiente, bt.mes_correspondiente, bt.created_at)
          FROM public.beca_comedor_tramo bt
         WHERE bt.nino_id = p_sujeto_id), '[]'::jsonb),

      -- Sus peticiones de olvido, con su estado (las mismas columnas que en el usuario).
      'solicitudes_olvido', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 -- R1-R7 (2026-11-01, columnas-export.ts)
                 'creado_en', o.created_at,
                 'solicitado_en', o.solicitado_en, 'estado', o.estado,
                 'pedida_por_centro', o.pedida_por_centro, 'inmediato', o.inmediato,
                 'confirmada_en', o.confirmada_en, 'gracia_hasta', o.gracia_hasta,
                 'rechazada_en', o.rechazada_en, 'motivo_rechazo', o.motivo_rechazo,
                 'retirada_en', o.retirada_en, 'nota_centro', o.nota_centro,
                 'purgado_en', o.purgado_en,
                 -- 2d (2026-11-02, columnas-export.ts)
                 'por_plazo', o.por_plazo)
               ORDER BY o.solicitado_en)
          FROM public.olvido_solicitudes o
         WHERE o.sujeto_tipo = 'nino' AND o.sujeto_id = p_sujeto_id), '[]'::jsonb),

      -- Quién ha leído su ficha médica (20261128120000). El nombre, solo si es de la familia del
      -- niño; del personal del centro y del soporte, solo el rol (R4, 2026-11-01).
      'lecturas_ficha_medica', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'leida_en', l.leida_en, 'lector', u.nombre_completo, 'rol_lector', l.rol_lector,
                 'origen', l.origen, 'campos', l.campos)
               ORDER BY l.leida_en)
          FROM public.lecturas_ficha_medica l
          LEFT JOIN public.usuarios u ON u.id = l.lector_id
                                     AND l.rol_lector IN ('tutor_legal', 'autorizado')
         WHERE l.nino_id = p_sujeto_id AND NOT v_bloq), '[]'::jsonb),

      -- Retención (PR-7): lo que se conserva por obligación legal y está bloqueado.
      'datos_bloqueados', privado.datos_bloqueados('nino', p_sujeto_id, v_admin, NULL),
      'consultas_datos_bloqueados', privado.consultas_datos_bloqueados('nino', p_sujeto_id, true, NULL)
    );
  END IF;

  -- ------------------------------------------------------------------ TUTOR
  -- Fase 6 (20270118120000): un tutor SIN cuenta (el segundo, antes de aceptar la invitación) no es
  -- un usuario y no podía exportarse por ningún camino (medido el 2026-11-13). Lo exporta la
  -- Dirección de su centro, por el id de su fila en `familia_tutores`: su fila entera, y nada del otro
  -- tutor ni del niño (eso va por sus propios sujetos).
  IF p_sujeto_tipo = 'tutor' THEN
    SELECT f.centro_id INTO v_centro
      FROM public.familia_tutores ft JOIN public.familias f ON f.id = ft.familia_id
     WHERE ft.id = p_sujeto_id;
    IF v_centro IS NULL OR NOT privado.es_responsable(v_centro) THEN
      RAISE EXCEPTION 'no autorizado a exportar este sujeto'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- Desde su centro; sin centro, solo el superusuario.
    IF (p_centro_id IS NOT NULL AND p_centro_id <> v_centro)
       OR (p_centro_id IS NULL AND NOT public.is_superadmin()) THEN
      RAISE EXCEPTION 'no autorizado a exportar este sujeto'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN jsonb_build_object(
      'perfiles_familia', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'creado_en', ft.created_at, 'actualizado_en', ft.updated_at, 'borrado_en', ft.deleted_at,
                 'familia_id', ft.familia_id, 'rol_familia', ft.rol_familia,
                 'nombre_completo', ft.nombre_completo, 'email', ft.email,
                 'direccion_calle', ft.direccion_calle, 'direccion_numero', ft.direccion_numero,
                 'direccion_cp', ft.direccion_cp, 'direccion_ciudad', ft.direccion_ciudad,
                 'dni_documento_path', ft.dni_documento_path,
                 'telefono', ft.telefono, 'fecha_nacimiento', ft.fecha_nacimiento,
                 'dni_numero', ft.dni_numero, 'estudios', ft.estudios, 'empresa', ft.empresa))
          FROM public.familia_tutores ft
         WHERE ft.id = p_sujeto_id), '[]'::jsonb)
    );
  END IF;

  RAISE EXCEPTION 'tipo de sujeto inválido: %', p_sujeto_tipo
    USING ERRCODE = 'invalid_parameter_value';
END
$function$;

-- ---- Lo bloqueado: los mandatos cerrados, con motivo ----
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
                                   WHERE n.id = p_sujeto_id AND e.centro_id = p_centro_id), '[]'::jsonb),
    -- Los mandatos de su familia con el titular bajo llave (titular purgado o familia sin nadie;
    -- 20270221120000): los siete datos del titular, y si hay PDF (abrir_mandato_bloqueado).
    'titular_mandato', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'identificador_mandato', m.identificador_mandato,
                                                      'familia_id', m.familia_id, 'estado', m.estado,
                                                      'metodo_firma', m.metodo_firma, 'fecha_firma', m.fecha_firma,
                                                      'titular', m.titular, 'titular_documento', m.titular_documento,
                                                      'titular_direccion', m.titular_direccion,
                                                      'nombre_tecleado', m.nombre_tecleado,
                                                      'firma_imagen', m.firma_imagen, 'ip_firma', host(m.ip_address),
                                                      'navegador_firma', m.user_agent,
                                                      'con_documento', m.documento_path IS NOT NULL) ORDER BY m.created_at, m.id)
                                 FROM public.mandatos_sepa m
                                 JOIN public.ninos n ON n.familia_id = m.familia_id
                                WHERE n.id = p_sujeto_id AND m.centro_id = p_centro_id
                                  AND privado.mandato_cerrado(m.familia_id, m.usuario_id, m.centro_id)), '[]'::jsonb))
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
                                                    AND ft.usuario_id = p_sujeto_id)), '[]'::jsonb),
    -- Los mandatos que firmó, o de sus familias, con el titular bajo llave (20270221120000).
    'titular_mandato', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'identificador_mandato', m.identificador_mandato,
                                                      'familia_id', m.familia_id, 'estado', m.estado,
                                                      'metodo_firma', m.metodo_firma, 'fecha_firma', m.fecha_firma,
                                                      'titular', m.titular, 'titular_documento', m.titular_documento,
                                                      'titular_direccion', m.titular_direccion,
                                                      'nombre_tecleado', m.nombre_tecleado,
                                                      'firma_imagen', m.firma_imagen, 'ip_firma', host(m.ip_address),
                                                      'navegador_firma', m.user_agent,
                                                      'con_documento', m.documento_path IS NOT NULL) ORDER BY m.created_at, m.id)
                                 FROM public.mandatos_sepa m
                                WHERE m.centro_id = p_centro_id
                                  AND (m.usuario_id = p_sujeto_id
                                       OR EXISTS (SELECT 1 FROM public.familia_tutores ft
                                                   WHERE ft.familia_id = m.familia_id
                                                     AND ft.usuario_id = p_sujeto_id))
                                  AND privado.mandato_cerrado(m.familia_id, m.usuario_id, m.centro_id)), '[]'::jsonb))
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
    UNION ALL
    -- Los mandatos de su familia con el titular bajo llave (20270221120000).
    SELECT 'titular_mandato', privado.nino_bloqueado_desde(n.id)
      FROM public.mandatos_sepa m
      JOIN public.ninos n ON n.familia_id = m.familia_id
     WHERE p_sujeto_tipo = 'nino' AND n.id = p_sujeto_id AND m.centro_id = n.centro_id
       AND privado.mandato_cerrado(m.familia_id, m.usuario_id, m.centro_id)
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
    UNION ALL
    SELECT 'titular_mandato', privado.usuario_olvidado_desde(p_sujeto_id, m.centro_id)
      FROM public.mandatos_sepa m
     WHERE p_sujeto_tipo = 'usuario'
       AND (m.usuario_id = p_sujeto_id
            OR EXISTS (SELECT 1 FROM public.familia_tutores ft
                        WHERE ft.familia_id = m.familia_id AND ft.usuario_id = p_sujeto_id))
       AND privado.mandato_cerrado(m.familia_id, m.usuario_id, m.centro_id)
       AND (p_todos OR privado.es_responsable(m.centro_id))
       AND (p_centro_id IS NULL OR m.centro_id = p_centro_id)
  )
  SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'n', n, 'desde', desde) ORDER BY codigo)
    FROM (SELECT codigo, count(*) AS n, min(desde) AS desde FROM filas GROUP BY codigo) x;
$function$;

-- ---- El PDF: ninguna sesión lee el bucket mandato-sepa ----
-- Medido en la CI (2026-12-02, sonda en un bucket temporal): una URL firmada por una sesión sigue bajando el fichero
-- después de quitarle la política de lectura, hasta que caduca; y subir con sesión no necesita ninguna política de
-- lectura. Así que la única forma de que no haya URLs vivas del PDF de un mandato cerrado es que ninguna sesión pueda
-- emitirlas: se quitan las dos políticas de SELECT. La subida (mandato_sepa_insert_familia) no cambia. El PDF lo sirve
-- la ruta con el servidor, después de abrir_documento_mandato (o de abrir_mandato_bloqueado, con motivo).
DROP POLICY mandato_sepa_select ON storage.objects;
DROP POLICY mandato_sepa_select_familia ON storage.objects;

-- ---- Guarda de salida ----
DO $salida$
DECLARE
  v_md5      text;
  v_f        text;
  v_esperado text;
  v_col      text;
BEGIN
  FOR v_md5, v_f, v_esperado IN SELECT
      md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')), t.f, t.esperado
    FROM (VALUES ('privado.contenido_bloqueado(uuid,text,uuid)', '67f460e5a82b1e56ae5080099cf8cf78'),
                 ('privado.datos_bloqueados(text,uuid,boolean,uuid)', '175ebff46053050aeb1575f6a3562bac'),
                 ('privado.cerrar_etiqueta_familia(uuid)', '488d354496465ae6414ee15880f7115b'),
                 ('public.export_datos_sujeto(text,uuid,uuid)', '079de7865978018808c82320eb971d73'),
                 ('public.get_mandatos_remesa(uuid)', '9ff9fb31f1ab18f051afd2c7683a4dbd'),
                 ('public.abrir_documento_mandato(uuid,text)', 'e85c426217e7e5c7954f34067ef325c4'),
                 ('privado.familia_sin_nadie(uuid)', '38c44c399282c58e1b5f91734282b177'),
                 ('privado.mandato_cerrado(uuid,uuid,uuid)', 'fbca67b5938e9309f3bf0f22e753844c'),
                 ('public.titular_mandatos(uuid[])', 'a7352ad8ad1ad5a8892e1194540aaddd'),
                 ('public.abrir_mandato_bloqueado(uuid,text,uuid,uuid,text,text)', '3e3aecac8a7ad75b5ea55da05247bf9f')) t(f, esperado)
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.f)
  LOOP
    IF v_md5 IS DISTINCT FROM v_esperado THEN
      RAISE EXCEPTION '% no es la del fichero: %', v_f, coalesce(v_md5, 'falta');
    END IF;
  END LOOP;
  FOREACH v_col IN ARRAY ARRAY['titular', 'titular_documento', 'titular_direccion', 'nombre_tecleado', 'firma_imagen',
                               'ip_address', 'user_agent'] LOOP
    IF has_column_privilege('authenticated', 'public.mandatos_sepa', v_col, 'SELECT')
       OR has_column_privilege('anon', 'public.mandatos_sepa', v_col, 'SELECT') THEN
      RAISE EXCEPTION 'una sesión sigue leyendo mandatos_sepa.%', v_col;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.table_name = 'mandatos_sepa'
         AND has_column_privilege('authenticated', 'public.mandatos_sepa', c.column_name, 'SELECT')) <> 23 THEN
    RAISE EXCEPTION 'la sesión no lee las 23 columnas de siempre de mandatos_sepa';
  END IF;
  IF has_function_privilege('authenticated', 'public.get_mandatos_remesa(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.get_mandatos_remesa(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.get_mandatos_remesa(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'get_mandatos_remesa: solo el servidor';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.titular_mandatos(uuid[])', 'EXECUTE')
     OR has_function_privilege('anon', 'public.titular_mandatos(uuid[])', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.abrir_mandato_bloqueado(uuid,text,uuid,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.abrir_mandato_bloqueado(uuid,text,uuid,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'privado.mandato_cerrado(uuid,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'privado.familia_sin_nadie(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'los privilegios de las funciones nuevas no son los del fichero';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd IN ('SELECT', 'ALL')
               AND (coalesce(qual, '') ~ 'mandato-sepa' OR coalesce(with_check, '') ~ 'mandato-sepa')) THEN
    RAISE EXCEPTION 'una sesión sigue pudiendo leer el bucket mandato-sepa';
  END IF;
END
$salida$;
