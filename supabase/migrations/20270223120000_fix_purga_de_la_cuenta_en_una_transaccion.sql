-- La purga de una cuenta, en una sola transacción; Dirección ve la que quedó sin cumplir (decisiones de Jose del
-- 2026-12-02, punto 9 del censo C).
--
-- 1. public.purgar_sujeto_db, reescrita desde su definición viva (guarda de md5 normalizado). En la rama del usuario:
--    · lee el email de la cuenta en auth.users y, con él, TACHA (email y nombre '[borrado]') y CIERRA (rejected_at, el
--      sello de revocarInvitacionProfe) sus invitaciones: todas en su último centro, las de ese centro si le queda
--      otro. Por el email exacto sin mayúsculas, no por ilike: «_» y «%» casaban la invitación de otra persona.
--    · en su último centro, anonimiza la cuenta de Auth en la misma transacción: lo que cambiaba la Admin API, medido
--      (auth.users: email, raw_user_meta_data, banned_until, updated_at; auth.identities: el email de identity_data,
--      del que se genera auth.identities.email). Se revoca la Decisión B para la cuenta.
--    Si cualquier paso falla, no se marca purgado_en: la solicitud sigue en la cola y la purga se reintenta entera.
--    La app (purgar-vencidos.ts) deja de tachar invitaciones y de llamar a la Admin API para la cuenta.
-- 2. public.peticiones_olvido_centro: una columna más, sin_cumplir (confirmada, sin purgar, gracia vencida hace más de
--    2 días y nada que la retenga, con las condiciones de olvido_pendientes). Cambia lo que devuelve: DROP y CREATE,
--    con sus permisos de antes (authenticated y service_role).

-- ============================================================================ guarda previa
DO $guarda$
DECLARE
  v_md5 text;
  v_n   integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20270222120000') THEN
    RAISE EXCEPTION 'falta la migración 20270222120000';
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.purgar_sujeto_db(uuid)');
  IF v_md5 IS DISTINCT FROM 'e39df3f1ea26c74a3eafd7d6e5ec0acb' THEN
    RAISE EXCEPTION 'purgar_sujeto_db no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.peticiones_olvido_centro(uuid)');
  IF v_md5 IS DISTINCT FROM '651fab551b62e26c076d4b278bc2fbad' THEN
    RAISE EXCEPTION 'peticiones_olvido_centro no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  -- La función escribe en auth con los permisos de su dueño (postgres, que en producción no es superusuario).
  IF NOT (has_table_privilege('postgres', 'auth.users', 'SELECT, UPDATE')
          AND has_table_privilege('postgres', 'auth.identities', 'UPDATE')) THEN
    RAISE EXCEPTION 'postgres no puede escribir auth.users o auth.identities';
  END IF;
  IF (SELECT c.is_generated FROM information_schema.columns c
       WHERE c.table_schema = 'auth' AND c.table_name = 'identities' AND c.column_name = 'email')
     IS DISTINCT FROM 'ALWAYS' THEN
    RAISE EXCEPTION 'auth.identities.email ya no se genera de identity_data: hay que escribirla también';
  END IF;
  -- Una purga a medias de la app de antes (Auth ya anonimizada, la base sin purgar) perdería sus invitaciones.
  SELECT count(*) INTO v_n
    FROM public.olvido_solicitudes s JOIN auth.users u ON u.id = s.sujeto_id
   WHERE s.sujeto_tipo = 'usuario' AND s.purgado_en IS NULL AND u.email LIKE 'borrado+%';
  IF v_n <> 0 THEN
    RAISE EXCEPTION '% solicitudes de una cuenta con Auth ya anonimizada y sin purgar: revisar antes', v_n;
  END IF;
END
$guarda$;

-- ============================================================================ 1 · la purga, en una transacción
CREATE OR REPLACE FUNCTION public.purgar_sujeto_db(p_solicitud_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s        public.olvido_solicitudes%ROWTYPE;
  v_nombre text;
  v_lista  uuid[];
  v_ft     uuid[];
  v_bloqueos jsonb;
  v_email  text;
  k_nino  text[] := ARRAY['nombre','apellidos','fecha_nacimiento','sexo','nacionalidad',
                          'foto_url','notas_admin'];
  k_med   text[] := ARRAY['alergias_graves','notas_emergencia','medicacion_habitual',
                          'alergias_leves','medico_familia','telefono_emergencia'];
  k_user  text[] := ARRAY['nombre_completo','foto_url'];
  k_ft    text[] := ARRAY['nombre_completo','email','direccion_calle','direccion_numero',
                          'direccion_cp','direccion_ciudad','dni_documento_path',
                          -- Fase 6 (20270118120000): los cinco datos nuevos del tutor.
                          'telefono','fecha_nacimiento','dni_numero','estudios','empresa'];
  k_extra text[] := ARRAY['ip_address','user_agent','descripcion_parentesco',
                          'nombre_externo','observaciones','observaciones_generales',
                          'contenido','nombre_tecleado','comentario'];
BEGIN
  -- [CRIT-ANON] Sin uid solo entra el servicio: service_role o sesión directa sin JWT
  -- (SQL Editor / psql). anon, o un JWT sin sub, ya no se cuela por la rama "uid NULL". Patrón #284.
  IF auth.uid() IS NULL
     AND NOT (COALESCE(auth.role(), '') = 'service_role'
              OR (session_user <> 'authenticator'
                  AND nullif(current_setting('request.jwt.claims', true), '') IS NULL
                  AND nullif(current_setting('request.jwt.claim.role', true), '') IS NULL)) THEN
    RAISE EXCEPTION 'no autorizado: sin sesión solo el servicio'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- [/CRIT-ANON]
  SELECT * INTO s FROM public.olvido_solicitudes WHERE id = p_solicitud_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'solicitud de olvido no encontrada: %', p_solicitud_id
      USING ERRCODE = 'no_data_found';
  END IF;
  IF auth.uid() IS NOT NULL AND NOT privado.es_responsable(s.centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF s.purgado_en IS NOT NULL THEN
    RETURN;
  END IF;

  -- Retención (PR-8): el sujeto retenido por un procedimiento abierto espera, también con la
  -- petición ya confirmada (olvido_pendientes ya no la lista; esto cubre cualquier otro camino).
  IF privado.retenido(s.centro_id, s.sujeto_tipo::text, s.sujeto_id) THEN
    RAISE EXCEPTION 'el sujeto está retenido por un procedimiento abierto'
      USING ERRCODE = 'object_not_in_prerequisite_state', HINT = 'retenido';
  END IF;

  -- Retención (PR-8, pieza 2): la petición por plazo vuelve a mirar que la cuenta siga purgable
  -- (todos sus hijos de baja y ningún otro rol vivo): entre abrirla y purgarla le pudieron dar un
  -- rol, o un hijo pudo volver. Sin la fecha: el plazo, una vez cumplido, no deja de estarlo.
  IF s.por_plazo AND NOT privado.cuenta_purgable(s.sujeto_id, s.centro_id) THEN
    RAISE EXCEPTION 'la cuenta ya no se purga por plazo'
      USING ERRCODE = 'object_not_in_prerequisite_state', HINT = 'plazo';
  END IF;

  -- Retención (PR-7): ningún tutor se olvida con un hijo matriculado. Lo que impide confirmar
  -- impide purgar (olvido_pendientes ya no la lista; esto cubre cualquier otro camino).
  -- Retención (PR-8, pieza 3): la petición por plazo no mira cualquier recibo sin cerrar, sino el
  -- dinero vivo de sus familias (privado.bloqueos_por_plazo): un borrador sin deuda dentro no frena.
  IF s.sujeto_tipo = 'usuario' THEN
    v_bloqueos := CASE WHEN s.por_plazo
                       THEN privado.bloqueos_por_plazo(s.sujeto_id, s.centro_id)
                       ELSE privado.olvido_bloqueos(s.sujeto_tipo, s.sujeto_id, s.centro_id) -> 'bloqueos'
                  END;
    IF jsonb_array_length(v_bloqueos) > 0 THEN
      RAISE EXCEPTION 'todavía falta algo para purgar'
        USING ERRCODE = 'object_not_in_prerequisite_state', HINT = 'hay_bloqueos',
              DETAIL = v_bloqueos::text;
    END IF;
  END IF;

  -- Grupo 1 (PR B): las filas de auditoría que escribe la purga llevan su etiqueta.
  PERFORM set_config('app.audit_actor', 'system:purgar_sujeto_db', true);

  IF s.sujeto_tipo = 'nino' THEN
    -- Retención (F11-B, punto 6, PR-6): la purga del niño, la misma para el olvido y para el
    -- plazo del expediente (20261204120000).
    PERFORM privado.purgar_nino(s.sujeto_id);

  ELSE  -- usuario
    SELECT nombre_completo INTO v_nombre FROM public.usuarios WHERE id = s.sujeto_id;
    -- 20270223120000: el email de la cuenta, leído aquí, en la misma transacción que lo borra. Con él se tachan y se
    -- cierran sus invitaciones (antes lo hacía la app, fuera de la transacción, y si fallaba la purga seguía).
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = s.sujeto_id;

    IF public.olvido_es_ultimo_centro(s.id) THEN
      -- Último centro: la cuenta entera y todo lo que quede, también lo de los centros sin
      -- solicitud. Es literal la rama del usuario de 20261019120000.
      IF v_nombre IS NOT NULL AND length(trim(v_nombre)) > 0 THEN
        UPDATE public.mensajes
          SET contenido = replace(contenido, v_nombre, '[borrado]')
          WHERE contenido LIKE '%' || v_nombre || '%';

        -- Grupo 1 (PR B): el nombre tampoco se queda en la auditoría de los mensajes: ni en la
        -- fila que acaba de escribir el UPDATE de arriba ni en las anteriores, de cualquier autor.
        UPDATE public.audit_log SET
          valores_antes = CASE WHEN strpos(valores_antes->>'contenido', v_nombre) > 0
            THEN jsonb_set(valores_antes, '{contenido}',
                           to_jsonb(replace(valores_antes->>'contenido', v_nombre, '[borrado]')))
            ELSE valores_antes END,
          valores_despues = CASE WHEN strpos(valores_despues->>'contenido', v_nombre) > 0
            THEN jsonb_set(valores_despues, '{contenido}',
                           to_jsonb(replace(valores_despues->>'contenido', v_nombre, '[borrado]')))
            ELSE valores_despues END
        WHERE tabla = 'mensajes'
          AND (strpos(valores_antes->>'contenido', v_nombre) > 0
               OR strpos(valores_despues->>'contenido', v_nombre) > 0);
      END IF;

      -- Cierre de la purga: también la foto de perfil (el objeto lo borra antes el manifiesto).
      UPDATE public.usuarios SET
        nombre_completo = '[borrado]',
        foto_url        = NULL,
        deleted_at      = COALESCE(deleted_at, now())
      WHERE id = s.sujeto_id;

      UPDATE public.consentimientos SET ip_address = NULL, user_agent = NULL
        WHERE usuario_id = s.sujeto_id;
      DELETE FROM public.push_subscriptions WHERE usuario_id = s.sujeto_id;
      -- Cierre de la purga: preferencias y lecturas, igual que los dispositivos.
      DELETE FROM public.preferencias_usuario WHERE usuario_id = s.sujeto_id;
      DELETE FROM public.lectura_conversacion WHERE usuario_id = s.sujeto_id;
      DELETE FROM public.lectura_anuncio      WHERE usuario_id = s.sujeto_id;

      -- Cierre de la purga: su perfil de tutor en familia_tutores. Se anonimiza y se da de baja;
      -- usuario_id, familia_id y rol_familia se quedan (seudónimos; el trigger los congela). No se
      -- asciende al otro tutor: lo decide la directora (promover_a_titular). Su copia en
      -- audit_log se redacta por registro_id, que alcanza también las filas de antes de tener
      -- cuenta. El DNI en Storage lo borra antes el manifiesto, por su ruta exacta.
      WITH anonimizados AS (
        UPDATE public.familia_tutores SET
          nombre_completo    = NULL,
          email              = NULL,
          direccion_calle    = NULL,
          direccion_numero   = NULL,
          direccion_cp       = NULL,
          direccion_ciudad   = NULL,
          dni_documento_path = NULL,
          telefono           = NULL,
          fecha_nacimiento   = NULL,
          dni_numero         = NULL,
          estudios           = NULL,
          empresa            = NULL,
          deleted_at         = COALESCE(deleted_at, now())
        WHERE usuario_id = s.sujeto_id RETURNING id
      )
      SELECT array_agg(id) INTO v_ft FROM anonimizados;
      UPDATE public.audit_log SET
        valores_antes   = public._redactar_jsonb(valores_antes,   k_ft),
        valores_despues = public._redactar_jsonb(valores_despues, k_ft)
      WHERE tabla = 'familia_tutores' AND registro_id = ANY (v_ft);

      -- Cierre de la purga: los cambios que pidió sobre sus propios datos de tutor (email,
      -- dirección, ruta de su DNI en el payload). Los que pidió sobre el niño son del niño.
      DELETE FROM public.cambios_pendientes
       WHERE solicitado_por = s.sujeto_id AND entidad IN ('datos_tutor', 'datos_tutor_dni');

      -- Cierre de la purga: su texto al responder a una cita (la auditoría la redacta k_extra).
      UPDATE public.cita_invitados SET comentario = NULL
       WHERE usuario_id = s.sujeto_id AND comentario IS NOT NULL;

      -- Purga de lista_espera: el teléfono y el email que el tutor dejó en sus prospectos. El
      -- prospecto es del niño y se queda; su copia en audit_log pierde esas dos claves.
      WITH limpiados AS (
        UPDATE public.lista_espera SET telefono_tutor = NULL, email_tutor = NULL
        WHERE tutor_usuario_id = s.sujeto_id RETURNING id
      )
      SELECT array_agg(id) INTO v_lista FROM limpiados;
      UPDATE public.audit_log SET
        valores_antes   = public._redactar_jsonb(valores_antes,   ARRAY['telefono_tutor', 'email_tutor']),
        valores_despues = public._redactar_jsonb(valores_despues, ARRAY['telefono_tutor', 'email_tutor'])
      WHERE tabla = 'lista_espera' AND registro_id = ANY (v_lista);

      -- D-5: motivo 'purga_rgpd' → la reactivación de familia NUNCA revive estas filas.
      UPDATE public.roles_usuario SET
        deleted_reason = 'purga_rgpd',
        deleted_at     = COALESCE(deleted_at, now())
        WHERE usuario_id = s.sujeto_id;
      UPDATE public.vinculos_familiares SET
        descripcion_parentesco = NULL,
        deleted_reason         = 'purga_rgpd',
        deleted_at             = COALESCE(deleted_at, now())
      WHERE usuario_id = s.sujeto_id;

      UPDATE public.audit_log SET
        valores_antes   = public._redactar_jsonb(valores_antes,   k_user || k_extra),
        valores_despues = public._redactar_jsonb(valores_despues, k_user || k_extra)
      WHERE registro_id = s.sujeto_id OR usuario_id = s.sujeto_id
         -- Grupo 1 (PR B): también las filas que LLEVAN al sujeto (vínculos, roles…), como su
         -- vínculo con descripcion_parentesco, escritas por otros o por esta misma purga.
         OR valores_antes->>'usuario_id'   = s.sujeto_id::text
         OR valores_despues->>'usuario_id' = s.sujeto_id::text;

      -- 20270223120000: sus invitaciones, todas: email y nombre tachados, y la pendiente CERRADA (rejected_at, el
      -- sello de revocarInvitacionProfe): su enlace deja de servir por diseño. Por el email exacto, sin mayúsculas:
      -- el ilike de antes leía «_» y «%» como comodines y tachaba la invitación de otra persona.
      UPDATE public.invitaciones SET
        email           = '[borrado]',
        nombre_completo = '[borrado]',
        rejected_at     = CASE WHEN accepted_at IS NULL THEN COALESCE(rejected_at, now()) ELSE rejected_at END
      WHERE v_email IS NOT NULL AND lower(email) = lower(v_email);

      -- Grupo 1 (PR B): sus copias en audit_log (la fila del UPDATE de arriba y las anteriores). Idempotente.
      UPDATE public.audit_log SET
        valores_antes   = public._redactar_jsonb(valores_antes,   ARRAY['email', 'nombre_completo']),
        valores_despues = public._redactar_jsonb(valores_despues, ARRAY['email', 'nombre_completo'])
      WHERE tabla = 'invitaciones'
        AND registro_id IN (SELECT i.id FROM public.invitaciones i WHERE i.email = '[borrado]');

      -- 20270223120000: la cuenta de Auth, en esta misma transacción (se revoca la Decisión B para la cuenta: antes
      -- la Admin API, fuera y antes del commit). Lo mismo que cambiaba la Admin API, medido: el email, los
      -- metadatos, el bloqueo de ~100 años y updated_at en auth.users, y el email de su identidad (auth.identities.email
      -- se genera de identity_data). Con banned_until puesto, GoTrue rechaza su token y no lo renueva (medido).
      UPDATE auth.users SET
        email              = 'borrado+' || id::text || '@borrado.invalid',
        raw_user_meta_data = '{}'::jsonb,
        banned_until       = now() + interval '876000 hours',
        updated_at         = now()
      WHERE id = s.sujeto_id;
      UPDATE auth.identities SET
        identity_data = identity_data || jsonb_build_object('email', 'borrado+' || user_id::text || '@borrado.invalid'),
        updated_at    = now()
      WHERE user_id = s.sujeto_id AND identity_data ? 'email';
    ELSE
      -- Multicentro (Fase 2 · PR B): le queda otro centro. Cada sentencia es la de la rama de
      -- arriba acotada a ESTE centro (s.centro_id). No se tocan usuarios, push, preferencias ni
      -- los consentimientos sin niño: son de la cuenta y se van con el último centro.

      -- Su nombre en los mensajes de las conversaciones de este centro, y en su auditoría.
      IF v_nombre IS NOT NULL AND length(trim(v_nombre)) > 0 THEN
        UPDATE public.mensajes
          SET contenido = replace(contenido, v_nombre, '[borrado]')
          WHERE contenido LIKE '%' || v_nombre || '%'
            AND conversacion_id IN (SELECT c.id FROM public.conversaciones c
                                     WHERE c.centro_id = s.centro_id);

        UPDATE public.audit_log SET
          valores_antes = CASE WHEN strpos(valores_antes->>'contenido', v_nombre) > 0
            THEN jsonb_set(valores_antes, '{contenido}',
                           to_jsonb(replace(valores_antes->>'contenido', v_nombre, '[borrado]')))
            ELSE valores_antes END,
          valores_despues = CASE WHEN strpos(valores_despues->>'contenido', v_nombre) > 0
            THEN jsonb_set(valores_despues, '{contenido}',
                           to_jsonb(replace(valores_despues->>'contenido', v_nombre, '[borrado]')))
            ELSE valores_despues END
        WHERE tabla = 'mensajes' AND centro_id = s.centro_id
          AND (strpos(valores_antes->>'contenido', v_nombre) > 0
               OR strpos(valores_despues->>'contenido', v_nombre) > 0);
      END IF;

      -- Los consentimientos ligados a un niño de este centro.
      UPDATE public.consentimientos SET ip_address = NULL, user_agent = NULL
        WHERE usuario_id = s.sujeto_id
          AND nino_id IN (SELECT n.id FROM public.ninos n WHERE n.centro_id = s.centro_id);
      -- Las lecturas de conversaciones y anuncios de este centro.
      DELETE FROM public.lectura_conversacion
        WHERE usuario_id = s.sujeto_id
          AND conversacion_id IN (SELECT c.id FROM public.conversaciones c
                                   WHERE c.centro_id = s.centro_id);
      DELETE FROM public.lectura_anuncio
        WHERE usuario_id = s.sujeto_id
          AND anuncio_id IN (SELECT a.id FROM public.anuncios a WHERE a.centro_id = s.centro_id);

      -- Su perfil de tutor en la familia de este centro (el DNI de esa familia lo borra antes el
      -- manifiesto, solo el de este centro).
      WITH anonimizados AS (
        UPDATE public.familia_tutores SET
          nombre_completo    = NULL,
          email              = NULL,
          direccion_calle    = NULL,
          direccion_numero   = NULL,
          direccion_cp       = NULL,
          direccion_ciudad   = NULL,
          dni_documento_path = NULL,
          telefono           = NULL,
          fecha_nacimiento   = NULL,
          dni_numero         = NULL,
          estudios           = NULL,
          empresa            = NULL,
          deleted_at         = COALESCE(deleted_at, now())
        WHERE usuario_id = s.sujeto_id AND centro_id = s.centro_id RETURNING id
      )
      SELECT array_agg(id) INTO v_ft FROM anonimizados;
      UPDATE public.audit_log SET
        valores_antes   = public._redactar_jsonb(valores_antes,   k_ft),
        valores_despues = public._redactar_jsonb(valores_despues, k_ft)
      WHERE tabla = 'familia_tutores' AND registro_id = ANY (v_ft);

      -- Los cambios que pidió sobre sus datos de tutor en este centro.
      DELETE FROM public.cambios_pendientes
       WHERE solicitado_por = s.sujeto_id AND entidad IN ('datos_tutor', 'datos_tutor_dni')
         AND centro_id = s.centro_id;

      -- Su texto al responder a las citas de este centro.
      UPDATE public.cita_invitados SET comentario = NULL
       WHERE usuario_id = s.sujeto_id AND comentario IS NOT NULL AND centro_id = s.centro_id;

      -- El teléfono y el email de sus prospectos de este centro.
      WITH limpiados AS (
        UPDATE public.lista_espera SET telefono_tutor = NULL, email_tutor = NULL
        WHERE tutor_usuario_id = s.sujeto_id AND centro_id = s.centro_id RETURNING id
      )
      SELECT array_agg(id) INTO v_lista FROM limpiados;
      UPDATE public.audit_log SET
        valores_antes   = public._redactar_jsonb(valores_antes,   ARRAY['telefono_tutor', 'email_tutor']),
        valores_despues = public._redactar_jsonb(valores_despues, ARRAY['telefono_tutor', 'email_tutor'])
      WHERE tabla = 'lista_espera' AND registro_id = ANY (v_lista);

      -- Sus roles en este centro y sus vínculos con niños de este centro.
      UPDATE public.roles_usuario SET
        deleted_reason = 'purga_rgpd',
        deleted_at     = COALESCE(deleted_at, now())
        WHERE usuario_id = s.sujeto_id AND centro_id = s.centro_id;
      UPDATE public.vinculos_familiares SET
        descripcion_parentesco = NULL,
        deleted_reason         = 'purga_rgpd',
        deleted_at             = COALESCE(deleted_at, now())
      WHERE usuario_id = s.sujeto_id
        AND nino_id IN (SELECT n.id FROM public.ninos n WHERE n.centro_id = s.centro_id);

      -- Su auditoría en este centro. Las filas sin centro (las de usuarios) son de la cuenta.
      UPDATE public.audit_log SET
        valores_antes   = public._redactar_jsonb(valores_antes,   k_user || k_extra),
        valores_despues = public._redactar_jsonb(valores_despues, k_user || k_extra)
      WHERE centro_id = s.centro_id
        AND (registro_id = s.sujeto_id OR usuario_id = s.sujeto_id
             OR valores_antes->>'usuario_id'   = s.sujeto_id::text
             OR valores_despues->>'usuario_id' = s.sujeto_id::text);

      -- 20270223120000: sus invitaciones de este centro, tachadas y la pendiente cerrada, por el email exacto (como
      -- en la rama de arriba). La cuenta de Auth no se toca: se va con el último centro.
      UPDATE public.invitaciones SET
        email           = '[borrado]',
        nombre_completo = '[borrado]',
        rejected_at     = CASE WHEN accepted_at IS NULL THEN COALESCE(rejected_at, now()) ELSE rejected_at END
      WHERE v_email IS NOT NULL AND lower(email) = lower(v_email) AND centro_id = s.centro_id;

      -- Y su auditoría.
      UPDATE public.audit_log SET
        valores_antes   = public._redactar_jsonb(valores_antes,   ARRAY['email', 'nombre_completo']),
        valores_despues = public._redactar_jsonb(valores_despues, ARRAY['email', 'nombre_completo'])
      WHERE tabla = 'invitaciones' AND centro_id = s.centro_id
        AND registro_id IN (SELECT i.id FROM public.invitaciones i
                             WHERE i.email = '[borrado]' AND i.centro_id = s.centro_id);
    END IF;
  END IF;

  UPDATE public.olvido_solicitudes SET purgado_en = now() WHERE id = p_solicitud_id;
  PERFORM set_config('app.audit_actor', '', true);
END $function$;

-- ============================================================================ 2 · lo que ve Dirección
DROP FUNCTION public.peticiones_olvido_centro(uuid);
CREATE FUNCTION public.peticiones_olvido_centro(p_centro_id uuid)
 RETURNS TABLE(id uuid, sujeto_tipo olvido_sujeto_tipo, sujeto_id uuid, sujeto_nombre text, solicitado_por_nombre text, pedida_por_centro boolean, solicitado_en timestamp with time zone, estado olvido_estado, inmediato boolean, confirmada_en timestamp with time zone, gracia_hasta timestamp with time zone, rechazada_en timestamp with time zone, motivo_rechazo text, retirada_en timestamp with time zone, nota_centro text, purgado_en timestamp with time zone, falta jsonb, por_plazo boolean, deuda jsonb, sin_cumplir boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT privado.es_responsable(p_centro_id) THEN
    RAISE EXCEPTION 'no autorizado a ejercer el olvido en este centro'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  SELECT s.id, s.sujeto_tipo, s.sujeto_id,
         CASE WHEN s.sujeto_tipo = 'nino'
              THEN (SELECT btrim(n.nombre || ' ' || coalesce(n.apellidos, '')) FROM public.ninos n WHERE n.id = s.sujeto_id)
              ELSE (SELECT u.nombre_completo FROM public.usuarios u WHERE u.id = s.sujeto_id) END,
         (SELECT u.nombre_completo FROM public.usuarios u WHERE u.id = s.solicitado_por),
         s.pedida_por_centro, s.solicitado_en, s.estado, s.inmediato, s.confirmada_en,
         s.gracia_hasta, s.rechazada_en, s.motivo_rechazo, s.retirada_en, s.nota_centro,
         s.purgado_en,
         -- PR-B1: también de las confirmadas sin purgar, como lo mira la purga.
         privado.olvido_falta(s.id),
         -- Retención (PR-8, pieza 2): la etiqueta «por plazo».
         s.por_plazo,
         -- PR-B1: la deuda de la familia del tutor, y si se puede dar por perdida.
         privado.deuda_olvido(s.id),
         -- 20270223120000: SIN CUMPLIR. Confirmada, sin purgar, con la gracia vencida hace más de 2 días y nada que
         -- la retenga, con las mismas condiciones que olvido_pendientes y purgar_sujeto_db: la purga nocturna ya
         -- tendría que haberla hecho. Se calcula, no se anota al fallar: también salta si el cron no corre.
         (s.estado = 'confirmada' AND s.purgado_en IS NULL
          AND s.gracia_hasta < now() - interval '2 days'
          AND NOT privado.retenido(s.centro_id, s.sujeto_tipo::text, s.sujeto_id)
          AND (s.sujeto_tipo <> 'usuario'
               OR jsonb_array_length(coalesce(privado.olvido_falta(s.id) -> 'bloqueos', '[]'::jsonb)) = 0))
    FROM public.olvido_solicitudes s
   WHERE s.centro_id = p_centro_id
     AND ((s.estado IN ('pendiente', 'confirmada') AND s.purgado_en IS NULL)
          OR coalesce(s.purgado_en, s.rechazada_en, s.retirada_en) >= now() - interval '90 days')
   ORDER BY s.solicitado_en;
END;
$function$;
REVOKE ALL ON FUNCTION public.peticiones_olvido_centro(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peticiones_olvido_centro(uuid) TO authenticated, service_role;

-- ============================================================================ guarda posterior
DO $salida$
DECLARE
  v_f text;
  v_md5 text;
BEGIN
  FOR v_f, v_md5 IN
    SELECT t.f, md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      FROM (VALUES ('public.purgar_sujeto_db(uuid)', '9dda7546bc9b98bcdb3625dfc1eb7d6e'),
                   ('public.peticiones_olvido_centro(uuid)', 'b23c441cd61e6f375dff3b143ac08037')) t(f, esperado)
      LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.f)
     WHERE p.prosrc IS NULL OR md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) IS DISTINCT FROM t.esperado
  LOOP
    RAISE EXCEPTION '% no es la del fichero: %', v_f, coalesce(v_md5, 'falta');
  END LOOP;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.purgar_sujeto_db(uuid)'::regprocedure)
     OR has_function_privilege('authenticated', 'public.purgar_sujeto_db(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.purgar_sujeto_db(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.purgar_sujeto_db(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'purgar_sujeto_db cambió de permisos';
  END IF;
  IF has_function_privilege('anon', 'public.peticiones_olvido_centro(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.peticiones_olvido_centro(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.peticiones_olvido_centro(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'peticiones_olvido_centro no tiene los permisos de antes';
  END IF;
END
$salida$;
