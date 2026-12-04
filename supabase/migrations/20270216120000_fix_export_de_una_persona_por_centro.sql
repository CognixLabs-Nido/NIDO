-- =============================================================================
-- El export de una persona es del centro desde el que se pide; la persona entera, solo ella misma o el superusuario
-- (docs/specs/fallos-leidos-c/decisiones/2026-11-30-el-export-de-una-persona-es-del-centro-desde-el-que-se-pide.md,
--  2026-11-30-el-articulo-15-se-entrega-entero.md y 2026-11-30-los-centros-no-se-cruzan.md).
-- -----------------------------------------------------------------------------
-- export_datos_sujeto gana p_centro_id (por defecto NULL):
--   · persona (usuario): con centro, cada sección con centro da solo las filas de ese centro, y quien pide tiene que
--     ser responsable de ese centro con la persona con rol vivo en él. Sin centro, la persona entera de todos sus
--     centros: solo ella misma o el superusuario; cualquier otro, 22023 (falta el centro). Devuelve además
--     `_alcance` (sus centros y sus niños, de todos o del pedido), con el que la app acota sus lecturas de sesión.
--   · niño y tutor: con centro, solo el de ese centro (42501 si es de otro). Sin centro: el niño, su tutor legal o
--     el superusuario; el tutor, el superusuario.
-- privado.datos_bloqueados y privado.consultas_datos_bloqueados ganan p_centro_id, con el mismo filtro. Su única
-- llamada es export_datos_sujeto.
-- Los cuerpos son los VIVOS leídos de producción el 2026-11-30 (sin CR) con solo esos cambios.
-- =============================================================================

-- Guarda de entrada: lo que se reescribe y lo que se usa, como se leyó; las firmas nuevas, libres; nadie más llama
-- a las dos funciones de privado.
DO $guarda$
DECLARE
  v_md5 text;
  r     record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('public.export_datos_sujeto(text,uuid)', 'c14203621885206480594e2b7da1a733'),
      ('privado.datos_bloqueados(text,uuid,boolean)', '7097accede47e79f88125d56502636fd'),
      ('privado.consultas_datos_bloqueados(text,uuid,boolean)', '07b5f54bdf8cfde273cee2679f53c486'),
      ('privado.es_responsable(uuid)', 'dc038a356022c35f8ca840ff5a2b2344'),
      ('public.is_superadmin()', 'e5b750968737756e992fc03aacc862d6'),
      ('privado.centro_de_nino(uuid)', '7b5b55363325e117e858ab793b227073'),
      ('public.es_tutor_legal_de(uuid)', '325ff04c13cc8877f7aecbbce5377d00')) AS t(f, esperado)
  LOOP
    SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.f);
    IF v_md5 IS DISTINCT FROM r.esperado THEN
      RAISE EXCEPTION 'export por centro: % no es la leída: %', r.f, v_md5;
    END IF;
  END LOOP;
  IF to_regprocedure('public.export_datos_sujeto(text,uuid,uuid)') IS NOT NULL
     OR to_regprocedure('privado.datos_bloqueados(text,uuid,boolean,uuid)') IS NOT NULL
     OR to_regprocedure('privado.consultas_datos_bloqueados(text,uuid,boolean,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'export por centro: alguna firma nueva ya existe';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p
              WHERE p.oid <> 'public.export_datos_sujeto(text,uuid)'::regprocedure
                AND p.prosrc ~ 'privado\.(consultas_)?datos_bloqueados\(') THEN
    RAISE EXCEPTION 'export por centro: otra función llama a datos_bloqueados o consultas_datos_bloqueados';
  END IF;
END
$guarda$;

DROP FUNCTION public.export_datos_sujeto(text, uuid);
DROP FUNCTION privado.datos_bloqueados(text, uuid, boolean);
DROP FUNCTION privado.consultas_datos_bloqueados(text, uuid, boolean);

CREATE FUNCTION public.export_datos_sujeto(p_sujeto_tipo text, p_sujeto_id uuid, p_centro_id uuid DEFAULT NULL::uuid)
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

CREATE FUNCTION privado.datos_bloqueados(p_sujeto_tipo text, p_sujeto_id uuid, p_todos boolean, p_centro_id uuid)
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
  )
  SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'n', n, 'desde', desde) ORDER BY codigo)
    FROM (SELECT codigo, count(*) AS n, min(desde) AS desde FROM filas GROUP BY codigo) x;
$function$;

CREATE FUNCTION privado.consultas_datos_bloqueados(p_sujeto_tipo text, p_sujeto_id uuid, p_todos boolean, p_centro_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_agg(jsonb_build_object('motivo_tipo', a.motivo_tipo,
                                      'fecha', (a.leido_en AT TIME ZONE 'Europe/Madrid')::date)
                   ORDER BY a.leido_en)
    FROM public.accesos_datos_bloqueados a
   WHERE ((a.sujeto_tipo::text = p_sujeto_tipo AND a.sujeto_id = p_sujeto_id)
          OR (p_sujeto_tipo = 'usuario' AND a.sujeto_tipo = 'nino'
              AND EXISTS (SELECT 1 FROM public.vinculos_familiares v
                           WHERE v.nino_id = a.sujeto_id AND v.usuario_id = p_sujeto_id
                             AND v.tipo_vinculo IN ('tutor_legal_principal', 'tutor_legal_secundario'))))
     AND (p_todos OR privado.es_responsable(a.centro_id))
     AND (p_centro_id IS NULL OR a.centro_id = p_centro_id);
$function$;

-- Los permisos, los de antes: la de la app, a authenticated y service_role; las de privado, solo su dueño.
REVOKE ALL ON FUNCTION public.export_datos_sujeto(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_datos_sujeto(text, uuid, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION privado.datos_bloqueados(text, uuid, boolean, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION privado.consultas_datos_bloqueados(text, uuid, boolean, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Guarda de salida: cada pieza es la de este fichero, con sus permisos, y las firmas viejas ya no están.
DO $guarda$
DECLARE
  v_md5 text;
  r     record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('public.export_datos_sujeto(text,uuid,uuid)', 'aa23c66b53ada978bd5aca18e7feb225'),
      ('privado.datos_bloqueados(text,uuid,boolean,uuid)', 'f5492db38fbefd20562356f92b8a609f'),
      ('privado.consultas_datos_bloqueados(text,uuid,boolean,uuid)', '5dda7e1bf56e741269f093f8adddc9b2')) AS t(f, esperado)
  LOOP
    SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.f);
    IF v_md5 IS DISTINCT FROM r.esperado THEN
      RAISE EXCEPTION 'export por centro: % no quedó como este fichero: %', r.f, v_md5;
    END IF;
  END LOOP;
  IF to_regprocedure('public.export_datos_sujeto(text,uuid)') IS NOT NULL
     OR to_regprocedure('privado.datos_bloqueados(text,uuid,boolean)') IS NOT NULL
     OR to_regprocedure('privado.consultas_datos_bloqueados(text,uuid,boolean)') IS NOT NULL THEN
    RAISE EXCEPTION 'export por centro: queda alguna firma vieja';
  END IF;
  IF has_function_privilege('anon', 'public.export_datos_sujeto(text,uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.export_datos_sujeto(text,uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.export_datos_sujeto(text,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'privado.datos_bloqueados(text,uuid,boolean,uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.datos_bloqueados(text,uuid,boolean,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'privado.consultas_datos_bloqueados(text,uuid,boolean,uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'privado.consultas_datos_bloqueados(text,uuid,boolean,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'export por centro: permisos distintos de los previstos';
  END IF;
  RAISE NOTICE 'guarda de salida: el export de una persona, por centro';
END
$guarda$;
