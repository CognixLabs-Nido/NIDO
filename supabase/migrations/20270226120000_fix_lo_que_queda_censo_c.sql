-- Lo que queda del censo C que lleva migración (PR 2; decisiones de Jose del 2026-12-03, en
-- docs/specs/fallos-leidos-c/decisiones/). Con esto se cierra el censo C.
--
-- 1. La forma (d) en la columna: siete DEFAULT que guardaban un valor como si alguien lo hubiera elegido se quitan.
--    biberones.tomado_completo (true), profes_aulas.tipo_personal_aula ('profesora'), lineas_recibo.cantidad (1) y
--    cuatro de conceptos_cobro: signo (1), ambito ('nino'), aplicacion ('manual'), tipo_valor ('fijo'). Medido el
--    2026-12-03: todas las funciones de la base que insertan en esas tablas mandan la columna, y la app también; sin
--    DEFAULT, quien no la mande falla (NOT NULL) en vez de guardar lo que nadie eligió. Los formularios salen en
--    blanco (en el mismo PR). El guard `forma-d-en-la-columna` fija los DEFAULT que quedan, cada uno con su motivo.
-- 2. get_info_medica_emergencia: «No autorizado» con su ERRCODE (42501) y «Niño no encontrado» con el suyo (P0002),
--    para que el export del artículo 15 distinga «no puede verla» de «no se pudo leer» por el código, no por el
--    texto. Desde la definición VIVA (md5 normalizado 0b00f375…), sin tocar nada más.
-- 3. resolver_desborde_beca: el desborde de una beca se resuelve en UNA transacción (reclamarlo y aplicar su efecto).
--    Antes la app lo marcaba resuelto y aplicaba después; si el efecto fallaba y la vuelta atrás también, quedaba
--    «resuelto» sin aplicar y nadie podía reintentarlo. Como resolver_sobrante_cheque (20261119120000).
-- 4. avisos_plataforma: lo que solo iba a Sentry y tiene que verlo quien puede resolverlo, en el panel del
--    superusuario. La escribe solo el servicio (avisar_plataforma), la lee y la cierra solo el superusuario.
-- 5. El superusuario no tiene roles propios (ADR-0061): ni se le da un rol vivo, ni entra en platform_admins quien
--    tiene uno. Hasta hoy lo sostenía que nadie lo hiciera; esp. esSuperusuario lo usa para decidir (2026-12-03).
-- 6. Ningún rol vivo sin el acuse de la cuenta (términos y privacidad, sin revocar): cubre el panel de Supabase y las
--    migraciones, que es por donde entró la admin de CEI Ejemplo (20261023120100). Solo al DAR un rol (insertarlo
--    vivo, reactivarlo o cambiarlo de cuenta): las dos filas vivas sin acuse de hoy (una admin que no ha entrado
--    nunca y una profe que no entra desde junio) no se tocan; la puerta del acuse les pide aceptar al entrar
--    (decisión del 2026-12-03). La versión vigente la mira la app (la puerta); aquí, que exista.
-- 7. Otros siete DEFAULT de la forma (d), hallados al escribir el guard (decisiones de Jose del 2026-12-03):
--    ninos.requiere_ambos_firmantes (false): el alta lo escribe a la vista («a priori es un tutor») y la directora lo
--    cambia en la ficha; ninos.idioma_principal ('es'): sin contestar (NULL) hasta que el alta lo confirma, con el
--    castellano propuesto en pantalla; familias.metodo_pago ('efectivo'): sin elegir (NULL) hasta que el mandato la
--    domicilia (por cualquier camino) o Dirección lo elige (la familia que nació así en producción, sin mandato, recibos ni matrícula
--    activada, vuelve a «sin elegir»); asignacion_concepto.cantidad_default (1): la escriben sus cuatro funciones y la
--    app, y Dirección la cambia; profes_aulas.fecha_inicio (hoy), firmas_autorizacion.metodo_firma y
--    consentimientos.metodo_firma ('digital'): los mandan sus escritores (firma_imagen_sync, aquí). Y aprobar un
--    mandato propuesto (decidir_mandato_propuesto) también domicilia a la familia sin método elegido. Las ocho
--    funciones, desde su definición VIVA (md5 normalizado en la guarda previa).

-- ============================================================================ guarda previa
DO $guarda$
DECLARE
  v_md5 text;
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20270225120000') THEN
    RAISE EXCEPTION 'falta la migración 20270225120000';
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_info_medica_emergencia(uuid,text)');
  IF v_md5 IS DISTINCT FROM '0b00f375d493666784a35991d1c99e7c' THEN
    RAISE EXCEPTION 'get_info_medica_emergencia no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.crear_o_anadir_a_familia(text,text,text,date,uuid,uuid,text,text,text,text,uuid,jsonb)');
  IF v_md5 IS DISTINCT FROM '1f0847cdf7946e050465ad36839069cc' THEN
    RAISE EXCEPTION 'crear_o_anadir_a_familia no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.registrar_mandato_sepa(uuid,uuid,text,text,text,text,text,text,text,inet,text,timestamp with time zone,firma_metodo,text,text,text,text,text,text,smallint,text)');
  IF v_md5 IS DISTINCT FROM '560fb08e382a4a61e76610d23440ae03' THEN
    RAISE EXCEPTION 'registrar_mandato_sepa no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.decidir_mandato_propuesto(uuid,boolean)');
  IF v_md5 IS DISTINCT FROM 'a92bfa533876e45eb0b2b210e631ea76' THEN
    RAISE EXCEPTION 'decidir_mandato_propuesto no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.proponer_asignaciones(uuid)');
  IF v_md5 IS DISTINCT FROM '754fa64613e8cd17d2b451bd64fafd6f' THEN
    RAISE EXCEPTION 'proponer_asignaciones no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.reproponer_asignaciones(uuid)');
  IF v_md5 IS DISTINCT FROM '9d69f407e43a1244687a0609c7b26e3d' THEN
    RAISE EXCEPTION 'reproponer_asignaciones no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.fijar_asignaciones_concepto(uuid,jsonb)');
  IF v_md5 IS DISTINCT FROM 'c056c89840367bcd5082fb7cac1d83b2' THEN
    RAISE EXCEPTION 'fijar_asignaciones_concepto no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('privado.poner_mensual(uuid,uuid,date,boolean)');
  IF v_md5 IS DISTINCT FROM 'f1493af1015c4d225b7e88d1ce5c5efa' THEN
    RAISE EXCEPTION 'privado.poner_mensual no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.firma_imagen_sync()');
  IF v_md5 IS DISTINCT FROM '0c750b2f351a88304fb7104976a3b302' THEN
    RAISE EXCEPTION 'firma_imagen_sync no es la leída: %', coalesce(v_md5, 'falta');
  END IF;
  -- Los seis DEFAULT de la sección 7, como se leyeron (con su NOT NULL).
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND is_nullable = 'NO'
     AND ((table_name, column_name, column_default) IN (
           ('ninos', 'requiere_ambos_firmantes', 'false'),
           ('ninos', 'idioma_principal', '''es''::text'),
           ('familias', 'metodo_pago', '''efectivo''::metodo_pago'),
           ('asignacion_concepto', 'cantidad_default', '1'),
           ('profes_aulas', 'fecha_inicio', 'CURRENT_DATE'),
           ('firmas_autorizacion', 'metodo_firma', '''digital''::firma_metodo'),
           ('consentimientos', 'metodo_firma', '''digital''::firma_metodo')));
  IF v_n <> 7 THEN
    RAISE EXCEPTION 'los DEFAULT de la sección 7 no son los leídos (% de 7)', v_n;
  END IF;
  -- Los siete DEFAULT, como se leyeron.
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public'
     AND ((table_name, column_name, column_default) IN (
           ('biberones', 'tomado_completo', 'true'),
           ('profes_aulas', 'tipo_personal_aula', '''profesora''::tipo_personal_aula'),
           ('lineas_recibo', 'cantidad', '1'),
           ('conceptos_cobro', 'signo', '1'),
           ('conceptos_cobro', 'ambito', '''nino''::text'),
           ('conceptos_cobro', 'aplicacion', '''manual''::text'),
           ('conceptos_cobro', 'tipo_valor', '''fijo''::text')));
  IF v_n <> 7 THEN
    RAISE EXCEPTION 'los DEFAULT de la forma (d) no son los leídos (% de 7)', v_n;
  END IF;
  IF to_regprocedure('public.resolver_desborde_beca(uuid,text,jsonb)') IS NOT NULL
     OR to_regclass('public.avisos_plataforma') IS NOT NULL
     OR to_regprocedure('privado.roles_usuario_sin_superusuario()') IS NOT NULL
     OR to_regprocedure('privado.platform_admins_sin_roles()') IS NOT NULL
     OR to_regprocedure('privado.roles_usuario_con_acuse()') IS NOT NULL THEN
    RAISE EXCEPTION 'algo de esta migración ya existe';
  END IF;
  -- Lo que la constraint del superusuario no puede encontrarse ya roto (0 el 2026-12-03).
  SELECT count(*) INTO v_n FROM public.roles_usuario r
    JOIN public.platform_admins pa ON pa.usuario_id = r.usuario_id
   WHERE r.deleted_at IS NULL;
  IF v_n <> 0 THEN
    RAISE EXCEPTION '% roles vivos del superusuario: revisar antes', v_n;
  END IF;
  -- Las filas vivas sin acuse se cuentan y se dejan (2 el 2026-12-03): la constraint solo mira al dar un rol.
  SELECT count(*) INTO v_n FROM public.roles_usuario r
   WHERE r.deleted_at IS NULL
     AND NOT (EXISTS (SELECT 1 FROM public.consentimientos c WHERE c.usuario_id = r.usuario_id
                       AND c.tipo = 'terminos' AND c.revocado_en IS NULL)
          AND EXISTS (SELECT 1 FROM public.consentimientos c WHERE c.usuario_id = r.usuario_id
                       AND c.tipo = 'privacidad' AND c.revocado_en IS NULL));
  RAISE NOTICE 'roles vivos sin acuse que se dejan como están: %', v_n;
END
$guarda$;

-- ============================================================================ 1 · la forma (d) en la columna
ALTER TABLE public.biberones ALTER COLUMN tomado_completo DROP DEFAULT;
ALTER TABLE public.profes_aulas ALTER COLUMN tipo_personal_aula DROP DEFAULT;
ALTER TABLE public.lineas_recibo ALTER COLUMN cantidad DROP DEFAULT;
ALTER TABLE public.conceptos_cobro ALTER COLUMN signo DROP DEFAULT;
ALTER TABLE public.conceptos_cobro ALTER COLUMN ambito DROP DEFAULT;
ALTER TABLE public.conceptos_cobro ALTER COLUMN aplicacion DROP DEFAULT;
ALTER TABLE public.conceptos_cobro ALTER COLUMN tipo_valor DROP DEFAULT;

-- ============================================================================ 2 · la ficha médica, con sus códigos
CREATE OR REPLACE FUNCTION public.get_info_medica_emergencia(p_nino_id uuid, p_origen text DEFAULT 'ficha'::text)
 RETURNS TABLE(alergias_graves text, notas_emergencia text, medicacion_habitual text, alergias_leves text, medico_familia text, telefono_emergencia text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_clave text := public._get_medical_key();
  v_centro_del_nino uuid;
  v_autorizado boolean := false;
  v_uid uuid := auth.uid();
  v_rol text;
  v_ime public.info_medica_emergencia%ROWTYPE;
  v_campos text[] := '{}';
  v_bloqueada date;
BEGIN
  IF p_origen IS NULL OR p_origen NOT IN ('ficha', 'alta', 'export') THEN
    RAISE EXCEPTION 'origen de la lectura no válido: %', coalesce(p_origen, 'NULL')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT centro_id INTO v_centro_del_nino FROM public.ninos WHERE id = p_nino_id;
  IF v_centro_del_nino IS NULL THEN
    RAISE EXCEPTION 'Niño no encontrado: %', p_nino_id
      USING ERRCODE = 'no_data_found';
  END IF;

  -- Por qué puede leer, en el mismo orden que autoriza: es lo que se registra.
  IF public.es_admin(v_centro_del_nino) THEN
    v_autorizado := true;
    SELECT CASE WHEN bool_or(r.rol::text = 'admin') THEN 'admin'
                WHEN bool_or(r.rol::text = 'directora') THEN 'directora' END
      INTO v_rol
      FROM public.roles_usuario r
     WHERE r.usuario_id = v_uid AND r.centro_id = v_centro_del_nino AND r.deleted_at IS NULL
       AND r.rol::text IN ('admin', 'directora');
    v_rol := coalesce(v_rol, 'superusuario');
  ELSIF EXISTS (
    SELECT 1 FROM public.matriculas m
    WHERE m.nino_id = p_nino_id
      AND m.fecha_baja IS NULL AND m.deleted_at IS NULL AND m.estado = 'activa'
      AND public.es_profe_de_aula(m.aula_id)
  ) THEN
    v_autorizado := true;
    v_rol := 'profe';
  ELSIF public.tiene_permiso_sobre(p_nino_id, 'puede_ver_info_medica') THEN
    v_autorizado := true;
    v_rol := CASE WHEN public.es_tutor_legal_de(p_nino_id) THEN 'tutor_legal' ELSE 'autorizado' END;
  END IF;

  IF NOT v_autorizado THEN
    RAISE EXCEPTION 'No autorizado'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Retención (F11-B, punto 6, PR-6): terminado el curso de la baja, la ficha queda bloqueada
  -- (art. 32 LOPDGDD) para todos: no se entrega ni se registra la lectura. 55000 y la fecha
  -- en DETAIL: la app dice «bloqueada desde».
  v_bloqueada := privado.ficha_medica_bloqueada_desde(p_nino_id);
  IF v_bloqueada IS NOT NULL THEN
    RAISE EXCEPTION 'ficha médica bloqueada desde %', v_bloqueada
      USING ERRCODE = 'object_not_in_prerequisite_state', DETAIL = v_bloqueada::text;
  END IF;

  -- La lectura queda registrada con los campos que se entregan (los que tienen contenido), en la
  -- misma transacción que descifra (20261128120000).
  SELECT * INTO v_ime FROM public.info_medica_emergencia WHERE nino_id = p_nino_id;
  IF FOUND THEN
    v_campos := array_remove(ARRAY[
      CASE WHEN v_ime.alergias_graves     IS NOT NULL THEN 'alergias_graves' END,
      CASE WHEN v_ime.notas_emergencia    IS NOT NULL THEN 'notas_emergencia' END,
      CASE WHEN v_ime.medicacion_habitual IS NOT NULL THEN 'medicacion_habitual' END,
      CASE WHEN v_ime.alergias_leves      IS NOT NULL THEN 'alergias_leves' END,
      CASE WHEN v_ime.medico_familia      IS NOT NULL THEN 'medico_familia' END,
      CASE WHEN v_ime.telefono_emergencia IS NOT NULL THEN 'telefono_emergencia' END], NULL);
  END IF;
  INSERT INTO public.lecturas_ficha_medica (nino_id, centro_id, lector_id, rol_lector, origen, campos)
  VALUES (p_nino_id, v_centro_del_nino, v_uid, v_rol, p_origen, v_campos);

  RETURN QUERY
  SELECT
    CASE WHEN ime.alergias_graves     IS NULL THEN NULL ELSE pgp_sym_decrypt(ime.alergias_graves,     v_clave) END,
    CASE WHEN ime.notas_emergencia    IS NULL THEN NULL ELSE pgp_sym_decrypt(ime.notas_emergencia,    v_clave) END,
    CASE WHEN ime.medicacion_habitual IS NULL THEN NULL ELSE pgp_sym_decrypt(ime.medicacion_habitual, v_clave) END,
    CASE WHEN ime.alergias_leves      IS NULL THEN NULL ELSE pgp_sym_decrypt(ime.alergias_leves,      v_clave) END,
    CASE WHEN ime.medico_familia      IS NULL THEN NULL ELSE pgp_sym_decrypt(ime.medico_familia,      v_clave) END,
    CASE WHEN ime.telefono_emergencia IS NULL THEN NULL ELSE pgp_sym_decrypt(ime.telefono_emergencia, v_clave) END
  FROM public.info_medica_emergencia ime
  WHERE ime.nino_id = p_nino_id;
END;
$function$;

-- ============================================================================ 3 · el desborde de una beca, atómico
-- SECURITY INVOKER, como resolver_sobrante_cheque: escribe con los permisos de la Dirección (las RLS de las tablas de
-- beca). El reparto entre hermanos lo calcula la app (repartirExceso, resto mayor) y llega en p_restos; la base
-- comprueba lo que no puede fallar: que suma el exceso y que cada niño es un hijo activo de la familia.
CREATE FUNCTION public.resolver_desborde_beca(p_desborde_id uuid, p_via text, p_restos jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_d public.beca_comedor_desborde%ROWTYPE;
  v_anio integer;
  v_mes integer;
  v_hijos uuid[];
  v_suma bigint;
  v_fuera integer;
  v_n integer;
BEGIN
  SELECT * INTO v_d FROM public.beca_comedor_desborde WHERE id = p_desborde_id FOR UPDATE;
  IF NOT FOUND OR v_d.origen <> 'beca' THEN
    RAISE EXCEPTION 'este desborde de beca no existe' USING ERRCODE = 'P0002', HINT = 'no_existe';
  END IF;
  IF NOT public.es_admin(v_d.centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF v_d.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'este desborde ya está resuelto' USING ERRCODE = 'P0001', HINT = 'ya_resuelto';
  END IF;
  IF p_via IS NULL OR p_via NOT IN ('diferir', 'transferencia') THEN
    RAISE EXCEPTION 'vía no válida' USING ERRCODE = '22023', HINT = 'via_invalida';
  END IF;

  IF p_via = 'transferencia' THEN
    INSERT INTO public.beca_comedor_transferencia
      (centro_id, recibo_id, familia_id, anio, mes, importe_centimos, estado, origen)
      VALUES (v_d.centro_id, v_d.recibo_id, v_d.familia_id, v_d.anio, v_d.mes, v_d.exceso_centimos,
              'pendiente', 'beca');
    v_n := 1;
  ELSE
    v_anio := v_d.anio + v_d.mes / 12;
    v_mes := v_d.mes % 12 + 1;
    IF public.mes_cerrado(v_d.centro_id, v_anio, v_mes) THEN
      RAISE EXCEPTION 'el mes siguiente ya está cerrado' USING ERRCODE = 'P0001', HINT = 'mes_siguiente_cerrado';
    END IF;
    SELECT array_agg(DISTINCT n.id) INTO v_hijos
      FROM public.ninos n JOIN public.matriculas m ON m.nino_id = n.id
     WHERE n.familia_id = v_d.familia_id AND n.deleted_at IS NULL
       AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL;
    IF v_hijos IS NULL THEN
      RAISE EXCEPTION 'la familia no tiene hijos activos' USING ERRCODE = 'P0001', HINT = 'sin_hijos';
    END IF;
    IF p_restos IS NULL OR jsonb_typeof(p_restos) <> 'array' OR jsonb_array_length(p_restos) = 0 THEN
      RAISE EXCEPTION 'sin reparto' USING ERRCODE = 'P0001', HINT = 'sin_becas';
    END IF;
    SELECT sum((r->>'importe_centimos')::bigint),
           count(*) FILTER (WHERE NOT ((r->>'nino_id')::uuid = ANY (v_hijos))
                               OR (r->>'curso_academico_id') IS NULL
                               OR (r->>'importe_centimos')::bigint <= 0)
      INTO v_suma, v_fuera
      FROM jsonb_array_elements(p_restos) r;
    IF v_fuera <> 0 OR v_suma IS DISTINCT FROM v_d.exceso_centimos THEN
      RAISE EXCEPTION 'el reparto no cuadra con el exceso (% de %)', v_suma, v_d.exceso_centimos
        USING ERRCODE = 'P0001', HINT = 'descuadre';
    END IF;
    -- Los restos previos de este desborde (un reintento o una re-resolución), por todos los hijos activos.
    DELETE FROM public.beca_comedor_tramo
     WHERE centro_id = v_d.centro_id AND origen = 'resto'
       AND anio_correspondiente = v_d.anio AND mes_correspondiente = v_d.mes
       AND anio_aplicacion = v_anio AND mes_aplicacion = v_mes
       AND nino_id = ANY (v_hijos);
    INSERT INTO public.beca_comedor_tramo
      (centro_id, nino_id, curso_academico_id, anio_correspondiente, mes_correspondiente,
       anio_aplicacion, mes_aplicacion, importe_centimos, origen, estado)
    SELECT v_d.centro_id, (r->>'nino_id')::uuid, (r->>'curso_academico_id')::uuid, v_d.anio, v_d.mes,
           v_anio, v_mes, (r->>'importe_centimos')::integer, 'resto', 'pendiente'
      FROM jsonb_array_elements(p_restos) r;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  END IF;

  UPDATE public.beca_comedor_desborde
     SET estado = 'resuelto',
         via = CASE WHEN p_via = 'diferir' THEN 'reducir'::public.beca_desborde_via
                    ELSE 'transferencia'::public.beca_desborde_via END,
         resuelto_por = auth.uid(), resuelto_at = now()
   WHERE id = v_d.id AND estado = 'pendiente';
  RETURN v_n;
END
$function$;
REVOKE ALL ON FUNCTION public.resolver_desborde_beca(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolver_desborde_beca(uuid, text, jsonb) TO authenticated;

-- ============================================================================ 4 · los avisos de plataforma
-- Sin DEFAULT de negocio (la forma (d) también aquí): los pone avisar_plataforma.
CREATE TABLE public.avisos_plataforma (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN (
    'intento_de_entrada_sin_apuntar',
    'avatar_de_cuenta_borrada',
    'export_sin_registrar',
    'retencion_con_fallos')),
  clave text NOT NULL CHECK (length(clave) BETWEEN 1 AND 200),
  detalle text NOT NULL CHECK (length(detalle) BETWEEN 1 AND 500),
  veces integer NOT NULL CHECK (veces >= 1),
  primero_en timestamptz NOT NULL,
  ultimo_en timestamptz NOT NULL,
  resuelto_en timestamptz,
  resuelto_por uuid
);
-- Uno abierto por tipo y clave: si vuelve a pasar, suma.
CREATE UNIQUE INDEX avisos_plataforma_abierto_unico
  ON public.avisos_plataforma (tipo, clave) WHERE resuelto_en IS NULL;
ALTER TABLE public.avisos_plataforma ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.avisos_plataforma FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.avisos_plataforma TO authenticated;
CREATE POLICY avisos_plataforma_select ON public.avisos_plataforma
  FOR SELECT TO authenticated USING (public.is_superadmin());

-- Lo escribe solo el servidor (service_role, o una sesión directa sin JWT: SQL Editor / psql).
CREATE FUNCTION public.avisar_plataforma(p_tipo text, p_clave text, p_detalle text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL
     OR NOT (COALESCE(auth.role(), '') = 'service_role'
             OR (session_user <> 'authenticator'
                 AND nullif(current_setting('request.jwt.claims', true), '') IS NULL
                 AND nullif(current_setting('request.jwt.claim.role', true), '') IS NULL)) THEN
    RAISE EXCEPTION 'no autorizado: solo el servidor avisa a la plataforma' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public.avisos_plataforma (tipo, clave, detalle, veces, primero_en, ultimo_en)
  VALUES (p_tipo, p_clave, p_detalle, 1, now(), now())
  ON CONFLICT (tipo, clave) WHERE resuelto_en IS NULL
  DO UPDATE SET veces = public.avisos_plataforma.veces + 1, ultimo_en = now(), detalle = EXCLUDED.detalle;
END
$function$;
REVOKE ALL ON FUNCTION public.avisar_plataforma(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.avisar_plataforma(text, text, text) TO service_role;

-- Lo cierra el superusuario, cuando lo ha resuelto.
CREATE FUNCTION public.resolver_aviso_plataforma(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.avisos_plataforma SET resuelto_en = now(), resuelto_por = auth.uid()
   WHERE id = p_id AND resuelto_en IS NULL;
  RETURN FOUND;
END
$function$;
REVOKE ALL ON FUNCTION public.resolver_aviso_plataforma(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolver_aviso_plataforma(uuid) TO authenticated;

-- ============================================================================ 5 · el superusuario, sin roles propios
CREATE FUNCTION privado.roles_usuario_sin_superusuario()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.deleted_at IS NULL
     AND EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.usuario_id = NEW.usuario_id) THEN
    RAISE EXCEPTION 'el superusuario no tiene roles propios (ADR-0061)'
      USING ERRCODE = 'check_violation', HINT = 'superusuario_con_rol';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION privado.roles_usuario_sin_superusuario() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER roles_usuario_sin_superusuario
  BEFORE INSERT OR UPDATE OF usuario_id, deleted_at ON public.roles_usuario
  FOR EACH ROW EXECUTE FUNCTION privado.roles_usuario_sin_superusuario();

CREATE FUNCTION privado.platform_admins_sin_roles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.roles_usuario r
              WHERE r.usuario_id = NEW.usuario_id AND r.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'quien tiene un rol vivo no puede ser superusuario (ADR-0061)'
      USING ERRCODE = 'check_violation', HINT = 'superusuario_con_rol';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION privado.platform_admins_sin_roles() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER platform_admins_sin_roles
  BEFORE INSERT OR UPDATE OF usuario_id ON public.platform_admins
  FOR EACH ROW EXECUTE FUNCTION privado.platform_admins_sin_roles();

-- ============================================================================ 6 · ningún rol sin el acuse
-- SECURITY DEFINER: la lectura de consentimientos no puede pasar por la RLS de quien inserta el rol (un «no lo veo»
-- tendría la cara de un «no lo tiene»).
CREATE FUNCTION privado.roles_usuario_con_acuse()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.deleted_at IS NULL
     AND (TG_OP = 'INSERT' OR OLD.deleted_at IS NOT NULL OR OLD.usuario_id IS DISTINCT FROM NEW.usuario_id)
     AND NOT (EXISTS (SELECT 1 FROM public.consentimientos c WHERE c.usuario_id = NEW.usuario_id
                       AND c.tipo = 'terminos' AND c.revocado_en IS NULL)
          AND EXISTS (SELECT 1 FROM public.consentimientos c WHERE c.usuario_id = NEW.usuario_id
                       AND c.tipo = 'privacidad' AND c.revocado_en IS NULL)) THEN
    RAISE EXCEPTION 'la cuenta no ha aceptado los términos y la privacidad: no se le da un rol'
      USING ERRCODE = 'check_violation', HINT = 'sin_acuse';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION privado.roles_usuario_con_acuse() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER roles_usuario_con_acuse
  BEFORE INSERT OR UPDATE OF usuario_id, deleted_at ON public.roles_usuario
  FOR EACH ROW EXECUTE FUNCTION privado.roles_usuario_con_acuse();

-- ============================================================================ 7 · los siete de la forma (d) del guard
ALTER TABLE public.ninos ALTER COLUMN requiere_ambos_firmantes DROP DEFAULT;
ALTER TABLE public.ninos ALTER COLUMN idioma_principal DROP DEFAULT;
ALTER TABLE public.ninos ALTER COLUMN idioma_principal DROP NOT NULL;
ALTER TABLE public.familias ALTER COLUMN metodo_pago DROP DEFAULT;
ALTER TABLE public.familias ALTER COLUMN metodo_pago DROP NOT NULL;
ALTER TABLE public.asignacion_concepto ALTER COLUMN cantidad_default DROP DEFAULT;
ALTER TABLE public.profes_aulas ALTER COLUMN fecha_inicio DROP DEFAULT;
ALTER TABLE public.firmas_autorizacion ALTER COLUMN metodo_firma DROP DEFAULT;
ALTER TABLE public.consentimientos ALTER COLUMN metodo_firma DROP DEFAULT;

COMMENT ON COLUMN public.familias.metodo_pago IS
  'Cómo paga la familia. NULL = sin elegir: lo pone el mandato SEPA firmado (sepa) o Dirección en la ficha. Nunca nace con un valor que nadie eligió (2026-12-03).';
COMMENT ON COLUMN public.ninos.idioma_principal IS
  'Idioma principal del niño. NULL = sin contestar: el alta lo pregunta, con el castellano propuesto a la vista (2026-12-03).';

-- La familia que nació con «efectivo» sin que nadie lo eligiera y sin nada hecho con él (1 en producción el
-- 2026-12-03: sin mandato, sin recibos y sin matrícula activada) vuelve a «sin elegir». Las demás se quedan.
DO $sin_elegir$
DECLARE v_n integer;
BEGIN
  UPDATE public.familias f SET metodo_pago = NULL
   WHERE f.metodo_pago = 'efectivo' AND NOT f.metodo_pago_manual AND f.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.mandatos_sepa m WHERE m.familia_id = f.id)
     AND NOT EXISTS (SELECT 1 FROM public.recibos r WHERE r.familia_id = f.id)
     AND NOT EXISTS (SELECT 1 FROM public.matriculas m JOIN public.ninos n ON n.id = m.nino_id
                      WHERE n.familia_id = f.id AND m.activada_at IS NOT NULL);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'familias que vuelven a «sin elegir»: %', v_n;
END
$sin_elegir$;

-- El alta: el niño, con la firma de un tutor escrita a la vista; sin idioma ni método de pago que nadie eligió.
CREATE OR REPLACE FUNCTION public.crear_o_anadir_a_familia(p_nombre_nino text, p_primer_apellido_nino text, p_segundo_apellido_nino text, p_fecha_nacimiento date, p_centro_id uuid, p_aula_id uuid, p_tutor_email text, p_tutor_nombre_completo text, p_parentesco text, p_descripcion_parentesco text, p_usuario_id uuid, p_permisos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_email_norm    text := lower(trim(p_tutor_email));
  v_nombre_norm   text := lower(trim(p_tutor_nombre_completo));
  v_curso_id      uuid;
  v_familia_id    uuid;
  v_familia_nueva boolean := false;
  v_familia_estaba_archivada boolean := false;
  v_perfil        public.familia_tutores%ROWTYPE;
  v_nino_id       uuid;
  v_matricula_id  uuid;
  v_otro          record;
BEGIN
  IF NOT public.es_admin(p_centro_id) THEN
    RAISE EXCEPTION 'no autorizado a registrar altas en este centro'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- [PR 1 Fase 4] Una cuenta solo entra en el centro por aquí si ya tiene perfil en él (2.º hijo
  -- de una familia de este centro) o si nunca ha operado en ninguno: la cuenta recién creada de
  -- «Completar en Dirección». La de otro centro, el personal o el superusuario se INVITAN y
  -- aceptan; nunca se vinculan sin preguntarles.
  IF p_usuario_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.familia_tutores ft
         JOIN public.familias f ON f.id = ft.familia_id
        WHERE ft.usuario_id = p_usuario_id AND ft.deleted_at IS NULL
          AND f.centro_id = p_centro_id)
     AND (EXISTS (SELECT 1 FROM public.roles_usuario ru WHERE ru.usuario_id = p_usuario_id)
          OR EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.usuario_id = p_usuario_id)
          OR EXISTS (SELECT 1 FROM public.familia_tutores ft WHERE ft.usuario_id = p_usuario_id)) THEN
    RAISE EXCEPTION 'esa cuenta no tiene perfil en este centro: se invita, no se vincula'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_curso_id := public.curso_activo_de_centro(p_centro_id);
  IF v_curso_id IS NULL THEN
    RAISE EXCEPTION 'el centro no tiene curso academico activo' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.aulas_curso
    WHERE aula_id = p_aula_id AND curso_academico_id = v_curso_id
  ) THEN
    RAISE EXCEPTION 'el aula no pertenece al curso activo del centro' USING ERRCODE = 'foreign_key_violation';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(p_centro_id::text || ':' || COALESCE(p_usuario_id::text, v_email_norm))
  );

  IF p_usuario_id IS NOT NULL THEN
    SELECT ft.* INTO v_perfil
    FROM public.familia_tutores ft
    JOIN public.familias f ON f.id = ft.familia_id
    WHERE ft.usuario_id = p_usuario_id AND ft.deleted_at IS NULL
      AND f.centro_id = p_centro_id
    LIMIT 1;
  END IF;

  IF v_perfil.id IS NULL THEN
    SELECT ft.* INTO v_perfil
    FROM public.familia_tutores ft
    JOIN public.familias f ON f.id = ft.familia_id
    WHERE lower(trim(ft.email)) = v_email_norm AND ft.deleted_at IS NULL
      AND f.centro_id = p_centro_id
    LIMIT 1;
  END IF;

  IF v_perfil.id IS NOT NULL THEN
    -- [ALTA-HERMANO C1] Sin nombre con el que comparar (Invitar no lo tiene: p_tutor_nombre_completo
    -- = '') no hay colisión posible: antes, '' <> nombre guardado daba una falsa 'colision'.
    IF v_perfil.nombre_completo IS NOT NULL
       AND v_nombre_norm <> ''
       AND lower(trim(v_perfil.nombre_completo)) <> v_nombre_norm THEN
      RETURN jsonb_build_object(
        'resultado',    'colision',
        'familia_id',   v_perfil.familia_id,
        'nino_id',      NULL,
        'colision_info', jsonb_build_object(
          'motivo',           'nombre',
          'nombre_existente', v_perfil.nombre_completo
        )
      );
    END IF;
    v_familia_id := v_perfil.familia_id;

    SELECT (f.deleted_at IS NOT NULL) INTO v_familia_estaba_archivada
    FROM public.familias f
    WHERE f.id = v_familia_id;

    IF v_familia_estaba_archivada THEN
      -- D-5: reactiva la familia SOLO si la archivó una revocación de baja; limpia el motivo.
      UPDATE public.familias
         SET deleted_at = NULL, deleted_reason = NULL
       WHERE id = v_familia_id
         AND deleted_at IS NOT NULL
         AND deleted_reason = 'revocacion_familia';

      -- D-5: reactiva el rol tutor_legal SOLO de los revocados por baja; limpia el motivo.
      -- [INVITACIONES] Solo la última fila retirada de cada tutor, y solo si no tiene ya una viva:
      -- la unicidad cuenta solo las vivas, y puede haber varias retiradas.
      UPDATE public.roles_usuario ru
         SET deleted_at = NULL, deleted_reason = NULL
       WHERE ru.id IN (
           SELECT DISTINCT ON (r.usuario_id) r.id
             FROM public.roles_usuario r
            WHERE r.centro_id = p_centro_id
              AND r.rol = 'tutor_legal'
              AND r.deleted_at IS NOT NULL
              AND r.usuario_id IN (
                SELECT ft.usuario_id
                  FROM public.familia_tutores ft
                 WHERE ft.familia_id = v_familia_id
                   AND ft.usuario_id IS NOT NULL
                   AND ft.deleted_at IS NULL
              )
            ORDER BY r.usuario_id, r.deleted_at DESC, r.id DESC)
         AND ru.deleted_reason = 'revocacion_familia'
         AND NOT EXISTS (
           SELECT 1 FROM public.roles_usuario v
            WHERE v.usuario_id = ru.usuario_id AND v.centro_id = ru.centro_id
              AND v.rol = ru.rol AND v.deleted_at IS NULL);
    END IF;
  ELSE
    INSERT INTO public.familias (centro_id, etiqueta)
    VALUES (
      p_centro_id,
      left(NULLIF(trim(COALESCE(p_nombre_nino,'') || ' ' || COALESCE(p_primer_apellido_nino,'') || ' ' || COALESCE(p_segundo_apellido_nino,'')), ''), 200)
    )
    RETURNING id INTO v_familia_id;
    v_familia_nueva := true;

    INSERT INTO public.familia_tutores (familia_id, usuario_id, rol_familia, email, nombre_completo)
    VALUES (v_familia_id, p_usuario_id, 'titular', p_tutor_email, p_tutor_nombre_completo);
  END IF;

  -- 5a: los dos apellidos, tal como llegan; `apellidos` la deriva la base. Nadie los parte.
  -- 2026-12-03: «a priori es un tutor» (Jose): firma uno, y la directora lo cambia en la ficha del niño. Se escribe
  -- aquí, a la vista; la columna ya no tiene DEFAULT. El idioma no se manda: queda sin contestar (NULL) y el paso
  -- del menor propone el castellano. La familia nace sin método de pago (NULL): lo pone el mandato o Dirección.
  INSERT INTO public.ninos (centro_id, nombre, primer_apellido, segundo_apellido, fecha_nacimiento, familia_id,
                           requiere_ambos_firmantes)
  VALUES (p_centro_id, p_nombre_nino, NULLIF(btrim(p_primer_apellido_nino), ''),
          NULLIF(btrim(p_segundo_apellido_nino), ''), p_fecha_nacimiento, v_familia_id, false)
  RETURNING id INTO v_nino_id;

  INSERT INTO public.matriculas (nino_id, aula_id, curso_academico_id, estado)
  VALUES (v_nino_id, p_aula_id, v_curso_id, 'pendiente')
  RETURNING id INTO v_matricula_id;

  IF p_usuario_id IS NOT NULL THEN
    -- [INVITACIONES] El vínculo y el rol, por la tabla de motivos (`privado.dar_vinculo`,
    -- `privado.dar_rol`), la misma que una invitación: una cuenta que pidió el olvido no vuelve
    -- a entrar por un alta de hermano.
    PERFORM privado.dar_vinculo(
      v_nino_id, p_usuario_id,
      -- [ALTA-HERMANO C2] El tipo sale de su papel en la familia: el segundo_tutor queda
      -- secundario también con el hermano (antes se forzaba principal).
      CASE WHEN v_perfil.rol_familia = 'segundo_tutor'
           THEN 'tutor_legal_secundario'::public.tipo_vinculo
           ELSE 'tutor_legal_principal'::public.tipo_vinculo END,
      p_parentesco::public.parentesco, p_descripcion_parentesco, COALESCE(p_permisos, '{}'::jsonb));

    PERFORM privado.dar_rol(p_usuario_id, p_centro_id, 'tutor_legal');
  END IF;

  -- [ALTA-HERMANO C3] Hermano en una familia que YA existía: el niño nuevo queda vinculado
  -- también a los DEMÁS tutores legales de la familia que ya tienen cuenta, con su mismo papel
  -- (titular → principal, segundo_tutor → secundario) y copiando parentesco y permisos de su
  -- vínculo ACTIVO con otro hijo de la familia. Solo tutores con rol tutor_legal activo en el
  -- centro (no se devuelve acceso a quien se le quitó). Un tutor sin cuenta (usuario_id NULL)
  -- no se toca: se vincula al aceptar su invitación. Familia nueva (1.er hijo) → no aplica.
  IF NOT v_familia_nueva THEN
    FOR v_otro IN
    SELECT v_nino_id AS nino_id, ft.usuario_id,
           CASE WHEN ft.rol_familia = 'segundo_tutor'
                THEN 'tutor_legal_secundario'::public.tipo_vinculo
                ELSE 'tutor_legal_principal'::public.tipo_vinculo END AS tipo_vinculo,
           ref.parentesco, ref.descripcion_parentesco, ref.permisos
      FROM public.familia_tutores ft
      CROSS JOIN LATERAL (
        SELECT vf.parentesco, vf.descripcion_parentesco, vf.permisos
          FROM public.vinculos_familiares vf
          JOIN public.ninos n ON n.id = vf.nino_id
         WHERE vf.usuario_id = ft.usuario_id
           AND n.familia_id = v_familia_id
           AND vf.nino_id <> v_nino_id
           AND vf.deleted_at IS NULL
           AND vf.tipo_vinculo IN ('tutor_legal_principal', 'tutor_legal_secundario')
         ORDER BY vf.created_at DESC
         LIMIT 1
      ) ref
     WHERE ft.familia_id = v_familia_id
       AND ft.deleted_at IS NULL
       AND ft.usuario_id IS NOT NULL
       AND ft.usuario_id IS DISTINCT FROM p_usuario_id
       AND EXISTS (SELECT 1 FROM public.roles_usuario ru
                    WHERE ru.usuario_id = ft.usuario_id AND ru.centro_id = p_centro_id
                      AND ru.rol = 'tutor_legal' AND ru.deleted_at IS NULL)
    LOOP
      PERFORM privado.dar_vinculo(v_otro.nino_id, v_otro.usuario_id, v_otro.tipo_vinculo,
        v_otro.parentesco, v_otro.descripcion_parentesco, v_otro.permisos);
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'resultado',    CASE WHEN v_familia_nueva THEN 'familia_creada' ELSE 'nino_anadido' END,
    'familia_id',   v_familia_id,
    'nino_id',      v_nino_id,
    'matricula_id', v_matricula_id,
    'colision_info', NULL
  );
END;
$function$;

-- El mandato firmado domicilia a la familia sin método elegido.
CREATE OR REPLACE FUNCTION public.registrar_mandato_sepa(p_familia_id uuid, p_nino_id uuid, p_iban text, p_titular text, p_identificador_mandato text, p_documento_path text, p_firma_imagen text, p_nombre_tecleado text, p_texto_hash text, p_ip_address inet, p_user_agent text, p_fecha_firma timestamp with time zone, p_metodo firma_metodo DEFAULT 'digital'::firma_metodo, p_titular_documento text DEFAULT NULL::text, p_titular_direccion text DEFAULT NULL::text, p_acreedor_cid text DEFAULT NULL::text, p_acreedor_nombre text DEFAULT NULL::text, p_documento_sha256 text DEFAULT NULL::text, p_documento_idioma text DEFAULT NULL::text, p_plantilla_pdf_version smallint DEFAULT NULL::smallint, p_acreedor_direccion text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_clave       text := public._get_sepa_key();
  v_uid         uuid := auth.uid();
  v_id          uuid;
  v_iban_actual text;
  v_version     smallint;
  v_habia_activo boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  -- Gate por FAMILIA: admin del centro de la familia O tutor de la familia.
  -- El superusuario no registra el mandato en nombre de la familia (ADR-0061).
  IF NOT ((public.es_admin(privado.centro_de_familia(p_familia_id)) AND NOT public.is_superadmin())
          OR public.es_tutor_de_familia(p_familia_id)) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  -- 2026-11-20 (regla de Jose, opción A): con el alta de la familia validada, el mandato que firma
  -- un tutor es prueba y va a la cola (`proponer_mandato_sepa`); solo Dirección lo cambia directo.
  IF NOT (public.es_admin(privado.centro_de_familia(p_familia_id)) AND NOT public.is_superadmin())
     AND privado.familia_alta_validada(p_familia_id) THEN
    RAISE EXCEPTION 'alta validada: el mandato va a la cola de validacion'
      USING ERRCODE = '42501', HINT = 'cola_validacion';
  END IF;
  IF p_iban IS NULL OR char_length(p_iban) < 15 OR char_length(p_iban) > 34 THEN
    RAISE EXCEPTION 'IBAN inválido';
  END IF;
  -- Sin el identificador de acreedor del centro no se firma ningún mandato (20261229120000).
  -- El mandato es v2, con sus datos; sin ellos no se firma (v1_cerrado, 20261230120000).
  v_version := privado.version_y_sello_mandato(p_familia_id, p_iban, p_titular,
    p_identificador_mandato, p_documento_path, p_texto_hash, p_fecha_firma, p_metodo,
    p_titular_documento, p_titular_direccion, p_acreedor_cid, p_acreedor_nombre,
    p_documento_sha256, p_documento_idioma, p_plantilla_pdf_version, p_acreedor_direccion);

  -- Mandato ACTIVO de la familia (no por nino+usuario). Se descifra su IBAN para
  -- decidir: mismo IBAN = reintento del alta (UPDATE in-place, sin ensuciar histórico);
  -- IBAN distinto = cambio real de cuenta → NO se pisa aquí, se exige sustituir_mandato_sepa
  -- (revoca + inserta, con histórico). NO se compara `iban_cifrado` directamente:
  -- pgp_sym_encrypt no es determinista (mismo IBAN cifra distinto) → hay que descifrar.
  SELECT id, pgp_sym_decrypt(iban_cifrado, v_clave) INTO v_id, v_iban_actual
  FROM public.mandatos_sepa
  WHERE familia_id = p_familia_id AND estado = 'activo' AND deleted_at IS NULL
  LIMIT 1;
  v_habia_activo := v_id IS NOT NULL;

  IF v_id IS NOT NULL THEN
    -- Comparación en CLARO normalizada (sin espacios/tabuladores, mayúsculas) por si el
    -- tecleo trae espacios. Distinto → error claro; el cambio de cuenta va por sustituir.
    IF upper(regexp_replace(v_iban_actual, '\s', '', 'g'))
       <> upper(regexp_replace(p_iban, '\s', '', 'g')) THEN
      RAISE EXCEPTION 'mandato_activo_otro_iban'
        USING HINT = 'existe un mandato activo con otro IBAN; usa sustituir_mandato_sepa';
    END IF;
    -- 2026-11-22 (decisión 3, el criterio de la fase 3): una firma no se borra. Volver a firmar con el
    -- mismo IBAN ya no reescribe la fila: revoca la activa y crea un mandato nuevo, como sustituir.
    UPDATE public.mandatos_sepa SET estado = 'revocado' WHERE id = v_id;
  END IF;
  BEGIN
    INSERT INTO public.mandatos_sepa (
      centro_id, familia_id, nino_id, usuario_id, iban_cifrado, iban_ultimos4, titular,
      identificador_mandato, documento_path, estado, firma_imagen,
      nombre_tecleado, texto_hash, ip_address, user_agent, fecha_firma, metodo_firma,
      version_canonico, titular_documento, titular_direccion, acreedor_cid, acreedor_nombre,
      documento_sha256, documento_idioma, plantilla_pdf_version, acreedor_direccion
    ) VALUES (
      privado.centro_de_familia(p_familia_id), p_familia_id, p_nino_id, v_uid,
      pgp_sym_encrypt(p_iban, v_clave), right(regexp_replace(p_iban, '\s', '', 'g'), 4), p_titular,
      p_identificador_mandato, p_documento_path, 'activo', p_firma_imagen,
      p_nombre_tecleado, p_texto_hash, p_ip_address, p_user_agent, p_fecha_firma, p_metodo,
      v_version, p_titular_documento, p_titular_direccion, p_acreedor_cid, p_acreedor_nombre,
      p_documento_sha256, p_documento_idioma, p_plantilla_pdf_version,
      CASE WHEN p_documento_sha256 IS NULL THEN NULL ELSE p_acreedor_direccion END
    )
    RETURNING id INTO v_id;
    -- PR-7: el PRIMER mandato que la familia firma EN SU ALTA (firma digital del tutor, sin ningún
    -- hijo con la matrícula ya activada) la pasa a recibo por banco, salvo que la directora ya
    -- haya elegido la forma de pago a mano. Una familia ya dada de alta que activa un mandato (la
    -- domiciliación desde /family/recibos, o el presencial de Dirección), el reintento del alta
    -- (la rama de arriba) y el cambio de cuenta (sustituir_mandato_sepa) no tocan el método: lo
    -- pregunta la app.
    -- 2026-12-03 (Jose, «la A: automático»): una familia SIN método elegido (NULL) queda domiciliada al firmar
    -- el mandato, por cualquier camino (también el presencial y con la matrícula ya activada): no hay elección
    -- de nadie que pisar. Con un método elegido, la regla de antes.
    IF NOT v_habia_activo
       AND ((p_metodo = 'digital' AND public.es_tutor_de_familia(p_familia_id)
             AND NOT EXISTS (SELECT 1 FROM public.matriculas m JOIN public.ninos n ON n.id = m.nino_id
                              WHERE n.familia_id = p_familia_id AND m.activada_at IS NOT NULL))
            OR (SELECT f.metodo_pago IS NULL FROM public.familias f WHERE f.id = p_familia_id)) THEN
      UPDATE public.familias SET metodo_pago = 'sepa'
       WHERE id = p_familia_id AND NOT metodo_pago_manual AND metodo_pago IS DISTINCT FROM 'sepa';
    END IF;
  END;

  RETURN v_id;
END;
$function$;

-- El mandato que aprueba Dirección domicilia también a la familia sin método elegido.
CREATE OR REPLACE FUNCTION public.decidir_mandato_propuesto(p_mandato_id uuid, p_aprobar boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  m public.mandatos_sepa%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.mandatos_sepa WHERE id = p_mandato_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR p_aprobar IS NULL
     OR NOT (public.es_admin(m.centro_id) AND NOT public.is_superadmin()) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF m.estado IS DISTINCT FROM 'propuesto' OR m.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'ese mandato no está esperando a Dirección' USING ERRCODE = 'P0001', HINT = 'no_propuesto';
  END IF;
  IF p_aprobar THEN
    UPDATE public.mandatos_sepa SET estado = 'revocado'
     WHERE familia_id = m.familia_id AND estado = 'activo' AND deleted_at IS NULL;
    UPDATE public.mandatos_sepa SET estado = 'activo' WHERE id = m.id;
    -- 2026-12-03 (Jose, «la A: automático»): aprobado el mandato, la familia SIN método elegido queda domiciliada.
    -- Con un método elegido, se respeta (la ficha pregunta si se pasa a recibo por banco).
    UPDATE public.familias SET metodo_pago = 'sepa' WHERE id = m.familia_id AND metodo_pago IS NULL;
  ELSE
    UPDATE public.mandatos_sepa SET estado = 'rechazado' WHERE id = m.id;
  END IF;
  UPDATE public.cambios_pendientes
     SET estado = CASE WHEN p_aprobar THEN 'aprobado' ELSE 'rechazado' END::public.estado_cambio_pendiente,
         revisado_por = auth.uid(), decided_at = now()
   WHERE entidad = 'mandato_sepa' AND registro_id = m.id AND estado = 'pendiente';
  RETURN m.id;
END
$function$;

-- Las asignaciones propuestas, con su cantidad escrita (1: cobrarlo una vez; la cambia Dirección).
CREATE OR REPLACE FUNCTION public.proponer_asignaciones(p_centro_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r_concepto record;
  v_total integer := 0;
  v_n integer;
BEGIN
  IF NOT public.es_admin(p_centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;

  FOR r_concepto IN
    SELECT id, ambito, signo
    FROM public.conceptos_cobro
    WHERE centro_id = p_centro_id
      AND aplicacion = 'automatico'
      AND activo = true
      AND deleted_at IS NULL
  LOOP
    IF r_concepto.ambito = 'nino' THEN
      INSERT INTO public.asignacion_concepto (concepto_id, nino_id, origen, cantidad_default)
      SELECT r_concepto.id, n.id, 'automatico', 1
      FROM public.ninos n
      JOIN public.matriculas m ON m.nino_id = n.id
      WHERE n.centro_id = p_centro_id
        AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.asignacion_concepto a
          WHERE a.concepto_id = r_concepto.id AND a.nino_id = n.id
        );
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_total := v_total + v_n;

    ELSE  -- ambito = 'familia'
      INSERT INTO public.asignacion_concepto (concepto_id, familia_id, origen, cantidad_default)
      SELECT r_concepto.id, f.id, 'automatico', 1
      FROM public.familias f
      WHERE f.centro_id = p_centro_id
        AND (
          SELECT count(*) FROM public.ninos n
          JOIN public.matriculas m ON m.nino_id = n.id
          WHERE n.familia_id = f.id
            AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
        ) >= CASE WHEN r_concepto.signo = -1 THEN 2 ELSE 1 END
        AND NOT EXISTS (
          SELECT 1 FROM public.asignacion_concepto a
          WHERE a.concepto_id = r_concepto.id AND a.familia_id = f.id
        );
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_total := v_total + v_n;
    END IF;
  END LOOP;

  RETURN v_total;
END $function$;

-- Lo mismo al volver a proponer.
CREATE OR REPLACE FUNCTION public.reproponer_asignaciones(p_centro_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r_concepto  record;
  v_revividas integer := 0;
  v_sembradas integer := 0;
  v_n         integer;
BEGIN
  IF NOT public.es_admin(p_centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;

  FOR r_concepto IN
    SELECT id, ambito, signo
    FROM public.conceptos_cobro
    WHERE centro_id = p_centro_id
      AND aplicacion = 'automatico'
      AND activo = true
      AND deleted_at IS NULL
  LOOP
    IF r_concepto.ambito = 'nino' THEN
      -- A. REVIVE (≤1 por niño; solo si no hay fila viva del par).
      WITH candidatas AS (
        SELECT DISTINCT ON (a.nino_id) a.id
        FROM public.asignacion_concepto a
        JOIN public.ninos n      ON n.id = a.nino_id
        JOIN public.matriculas m ON m.nino_id = n.id
        WHERE a.concepto_id = r_concepto.id
          AND a.origen = 'automatico'
          AND a.deleted_at IS NOT NULL
          AND n.centro_id = p_centro_id
          AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.asignacion_concepto b
            WHERE b.concepto_id = r_concepto.id AND b.nino_id = a.nino_id
              AND b.deleted_at IS NULL
          )
        ORDER BY a.nino_id, a.created_at DESC
      )
      UPDATE public.asignacion_concepto ac
         SET deleted_at = NULL
       WHERE ac.id IN (SELECT id FROM candidatas);
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_revividas := v_revividas + v_n;

      -- B. SIEMBRA lo que falte (guard = NOT EXISTS fila VIVA).
      INSERT INTO public.asignacion_concepto (concepto_id, nino_id, origen, cantidad_default)
      SELECT r_concepto.id, n.id, 'automatico', 1
      FROM public.ninos n
      JOIN public.matriculas m ON m.nino_id = n.id
      WHERE n.centro_id = p_centro_id
        AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.asignacion_concepto a
          WHERE a.concepto_id = r_concepto.id AND a.nino_id = n.id
            AND a.deleted_at IS NULL
        );
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_sembradas := v_sembradas + v_n;

    ELSE  -- ambito = 'familia'
      -- A. REVIVE (≤1 por familia; umbral por signo; solo si no hay fila viva).
      WITH candidatas AS (
        SELECT DISTINCT ON (a.familia_id) a.id
        FROM public.asignacion_concepto a
        JOIN public.familias f ON f.id = a.familia_id
        WHERE a.concepto_id = r_concepto.id
          AND a.origen = 'automatico'
          AND a.deleted_at IS NOT NULL
          AND f.centro_id = p_centro_id
          AND (
            SELECT count(*) FROM public.ninos n
            JOIN public.matriculas m ON m.nino_id = n.id
            WHERE n.familia_id = f.id
              AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
          ) >= CASE WHEN r_concepto.signo = -1 THEN 2 ELSE 1 END
          AND NOT EXISTS (
            SELECT 1 FROM public.asignacion_concepto b
            WHERE b.concepto_id = r_concepto.id AND b.familia_id = a.familia_id
              AND b.deleted_at IS NULL
          )
        ORDER BY a.familia_id, a.created_at DESC
      )
      UPDATE public.asignacion_concepto ac
         SET deleted_at = NULL
       WHERE ac.id IN (SELECT id FROM candidatas);
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_revividas := v_revividas + v_n;

      -- B. SIEMBRA lo que falte (guard = NOT EXISTS fila VIVA).
      INSERT INTO public.asignacion_concepto (concepto_id, familia_id, origen, cantidad_default)
      SELECT r_concepto.id, f.id, 'automatico', 1
      FROM public.familias f
      WHERE f.centro_id = p_centro_id
        AND (
          SELECT count(*) FROM public.ninos n
          JOIN public.matriculas m ON m.nino_id = n.id
          WHERE n.familia_id = f.id
            AND m.estado = 'activa' AND m.fecha_baja IS NULL AND m.deleted_at IS NULL
        ) >= CASE WHEN r_concepto.signo = -1 THEN 2 ELSE 1 END
        AND NOT EXISTS (
          SELECT 1 FROM public.asignacion_concepto a
          WHERE a.concepto_id = r_concepto.id AND a.familia_id = f.id
            AND a.deleted_at IS NULL
        );
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_sembradas := v_sembradas + v_n;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('revividas', v_revividas, 'sembradas', v_sembradas);
END $function$;

-- Lo mismo al asignar un concepto a varios desde el concepto.
CREATE OR REPLACE FUNCTION public.fijar_asignaciones_concepto(p_concepto_id uuid, p_cambios jsonb)
 RETURNS TABLE(destinatario_id uuid, resultado text)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_centro uuid;
  v_ambito text;
  v_asignable boolean;
  v_n integer;
  r record;
BEGIN
  SELECT c.centro_id, c.ambito::text, (c.activo AND c.deleted_at IS NULL AND c.aplicacion = 'manual')
    INTO v_centro, v_ambito, v_asignable
    FROM public.conceptos_cobro c
   WHERE c.id = p_concepto_id;
  IF v_centro IS NULL OR NOT public.es_admin(v_centro) THEN
    RAISE EXCEPTION 'no autorizado: solo Dirección del centro del concepto' USING ERRCODE = '42501';
  END IF;
  IF NOT v_asignable THEN
    RAISE EXCEPTION 'asignaciones del concepto: no es un concepto activo y manual'
      USING ERRCODE = 'P0001', HINT = 'concepto_no_asignable';
  END IF;
  IF p_cambios IS NULL OR jsonb_typeof(p_cambios) <> 'array'
     OR jsonb_array_length(p_cambios) NOT BETWEEN 1 AND 3000 THEN
    RAISE EXCEPTION 'asignaciones del concepto: lista de cambios vacía o no válida' USING ERRCODE = '22023';
  END IF;
  -- Cada cambio, {id: uuid, asignada: boolean}.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_cambios) e
     WHERE jsonb_typeof(e) <> 'object'
        OR jsonb_typeof(e -> 'asignada') IS DISTINCT FROM 'boolean'
        OR (e ->> 'id') IS NULL
        OR (e ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) THEN
    RAISE EXCEPTION 'asignaciones del concepto: hay cambios mal formados' USING ERRCODE = '22023';
  END IF;
  -- Un cambio por destinatario.
  IF (SELECT count(DISTINCT (e ->> 'id')::uuid) FROM jsonb_array_elements(p_cambios) e)
     <> jsonb_array_length(p_cambios) THEN
    RAISE EXCEPTION 'asignaciones del concepto: destinatarios repetidos' USING ERRCODE = '22023';
  END IF;

  -- Todos son de este centro y están vivos. Uno solo de fuera tumba el guardado.
  IF v_ambito = 'familia' THEN
    SELECT count(*) INTO v_n
      FROM public.familias f
     WHERE f.id IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(p_cambios) e)
       AND f.centro_id = v_centro AND f.deleted_at IS NULL;
  ELSE
    SELECT count(*) INTO v_n
      FROM public.ninos n
     WHERE n.id IN (SELECT (e ->> 'id')::uuid FROM jsonb_array_elements(p_cambios) e)
       AND n.centro_id = v_centro AND n.deleted_at IS NULL;
  END IF;
  IF v_n <> jsonb_array_length(p_cambios) THEN
    RAISE EXCEPTION 'no autorizado: hay destinatarios que no son de este centro' USING ERRCODE = '42501';
  END IF;

  -- En orden de destinatario (los bloqueos siempre en el mismo orden).
  FOR r IN
    SELECT (e ->> 'id')::uuid AS id, (e ->> 'asignada')::boolean AS asignada
      FROM jsonb_array_elements(p_cambios) e
     ORDER BY 1
  LOOP
    destinatario_id := r.id;
    IF r.asignada THEN
      IF v_ambito = 'familia' THEN
        INSERT INTO public.asignacion_concepto (centro_id, familia_id, concepto_id, origen, cantidad_default)
          VALUES (v_centro, r.id, p_concepto_id, 'manual', 1)
          ON CONFLICT (concepto_id, COALESCE(nino_id, familia_id)) WHERE deleted_at IS NULL DO NOTHING;
      ELSE
        INSERT INTO public.asignacion_concepto (centro_id, nino_id, concepto_id, origen, cantidad_default)
          VALUES (v_centro, r.id, p_concepto_id, 'manual', 1)
          ON CONFLICT (concepto_id, COALESCE(nino_id, familia_id)) WHERE deleted_at IS NULL DO NOTHING;
      END IF;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      resultado := CASE WHEN v_n = 1 THEN 'asignada' ELSE 'sin_cambio' END;
    ELSE
      UPDATE public.asignacion_concepto a
         SET deleted_at = now()
       WHERE a.concepto_id = p_concepto_id
         AND COALESCE(a.nino_id, a.familia_id) = r.id
         AND a.deleted_at IS NULL;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      resultado := CASE WHEN v_n >= 1 THEN 'quitada' ELSE 'sin_cambio' END;
    END IF;
    RETURN NEXT;
  END LOOP;
END
$function$;

-- Lo mismo con el servicio que pide la familia en el alta.
CREATE OR REPLACE FUNCTION privado.poner_mensual(p_nino_id uuid, p_concepto_id uuid, p_desde date, p_al_validar boolean)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
BEGIN
  SELECT a.id, a.vigencia_desde, a.vigencia_hasta INTO r
    FROM public.asignacion_concepto a
   WHERE a.concepto_id = p_concepto_id AND a.nino_id = p_nino_id AND a.deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.asignacion_concepto (centro_id, nino_id, concepto_id, origen, vigencia_desde, cantidad_default)
      VALUES (privado.centro_de_nino(p_nino_id), p_nino_id, p_concepto_id, 'manual', p_desde, 1);
    RETURN 'puesta';
  END IF;
  IF r.vigencia_hasta IS NULL THEN
    IF p_al_validar AND (r.vigencia_desde IS NULL OR r.vigencia_desde < p_desde) THEN
      UPDATE public.asignacion_concepto SET vigencia_desde = p_desde WHERE id = r.id;
      RETURN 'movida';
    END IF;
    RETURN 'ya_estaba';
  END IF;
  IF r.vigencia_hasta >= p_desde - 1 THEN
    UPDATE public.asignacion_concepto SET vigencia_hasta = NULL WHERE id = r.id;
    RETURN 'reabierta';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.recibos rc
     WHERE rc.familia_id = (SELECT n.familia_id FROM public.ninos n WHERE n.id = p_nino_id)
       AND rc.estado = 'borrador' AND rc.deleted_at IS NULL
       AND make_date(rc.anio, rc.mes, 1) <= r.vigencia_hasta
       AND (r.vigencia_desde IS NULL OR make_date(rc.anio, rc.mes, 1) >= date_trunc('month', r.vigencia_desde)::date)) THEN
    RAISE EXCEPTION 'la mensual anterior de este concepto tiene un recibo en borrador: confírmalo antes'
      USING ERRCODE = 'P0001', HINT = 'mensual_anterior_en_borrador';
  END IF;
  UPDATE public.asignacion_concepto SET deleted_at = now() WHERE id = r.id;
  INSERT INTO public.asignacion_concepto (centro_id, nino_id, concepto_id, origen, vigencia_desde, cantidad_default)
    VALUES (privado.centro_de_nino(p_nino_id), p_nino_id, p_concepto_id, 'manual', p_desde, 1);
  RETURN 'puesta';
END $function$;

-- La firma de imagen pasa su método al consentimiento (antes lo ponía el DEFAULT).
CREATE OR REPLACE FUNCTION public.firma_imagen_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  a public.autorizaciones%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.autorizaciones WHERE id = NEW.autorizacion_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF a.es_plantilla OR a.tipo <> 'autorizacion_imagenes' THEN RETURN NEW; END IF;

  IF NEW.decision = 'firmado' THEN
    IF NOT EXISTS (SELECT 1 FROM public.vinculos_familiares vf
                    WHERE vf.usuario_id = NEW.firmante_id
                      AND vf.nino_id = NEW.nino_id
                      AND vf.deleted_at IS NULL
                      AND vf.tipo_vinculo IN ('tutor_legal_principal', 'tutor_legal_secundario')) THEN
      -- [10b-3, N2 por otra entrada] La firma presencial de Dirección no dice de qué tutor es: el «sí»
      -- quedaría a nombre de Dirección. Se rechaza por su TITULAR, no por quién la registra; el papel
      -- entra por `otorgar_consentimiento_imagen` a nombre del tutor (2026-11-19).
      IF NEW.metodo_firma = 'presencial'
         AND EXISTS (SELECT 1 FROM public.roles_usuario ru
                      WHERE ru.usuario_id = NEW.firmante_id
                        AND ru.rol::text IN ('admin', 'directora')
                        AND ru.deleted_at IS NULL
                        AND ru.centro_id = privado.centro_de_nino(NEW.nino_id)) THEN
        RAISE EXCEPTION 'la autorización de imagen en papel se anota a nombre del tutor legal que la firmó'
          USING ERRCODE = 'invalid_parameter_value', HINT = 'no_es_tutor_legal';
      END IF;
      RETURN NEW;
    END IF;
    UPDATE public.consentimientos
       SET revocado_en = now()
     WHERE tipo = 'imagen' AND usuario_id = NEW.firmante_id
       AND nino_id = NEW.nino_id AND revocado_en IS NULL;
    -- [10a-2] El «sí» firmado retira el propio «no» del firmante, nunca el de otro.
    PERFORM privado.retirar_no_imagen(NEW.nino_id, NEW.firmante_id);
    INSERT INTO public.consentimientos
      (usuario_id, tipo, version, nino_id, ip_address, user_agent, metodo_firma)
    VALUES
      (NEW.firmante_id, 'imagen'::public.consentimiento_tipo, a.texto_version,
       NEW.nino_id, NEW.ip_address, NEW.user_agent, NEW.metodo_firma);  -- 2026-12-03: el método, de la firma
  ELSE
    UPDATE public.consentimientos
       SET revocado_en = now()
     WHERE tipo = 'imagen' AND usuario_id = NEW.firmante_id
       AND nino_id = NEW.nino_id AND revocado_en IS NULL;
  END IF;

  RETURN NEW;
END $function$;

-- ============================================================================ guarda de salida
DO $salida$
DECLARE
  v_md5 text;
  v_n integer;
BEGIN
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND column_default IS NOT NULL
     AND (table_name, column_name) IN (
           ('biberones', 'tomado_completo'), ('profes_aulas', 'tipo_personal_aula'), ('lineas_recibo', 'cantidad'),
           ('conceptos_cobro', 'signo'), ('conceptos_cobro', 'ambito'), ('conceptos_cobro', 'aplicacion'),
           ('conceptos_cobro', 'tipo_valor'));
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'quedan % DEFAULT de la forma (d)', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND column_default IS NOT NULL
     AND (table_name, column_name) IN (
           ('ninos', 'requiere_ambos_firmantes'), ('ninos', 'idioma_principal'), ('familias', 'metodo_pago'),
           ('asignacion_concepto', 'cantidad_default'), ('profes_aulas', 'fecha_inicio'),
           ('firmas_autorizacion', 'metodo_firma'), ('consentimientos', 'metodo_firma'));
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'quedan % DEFAULT de la sección 7', v_n;
  END IF;
  -- Cada función reescrita lleva su cambio en el cuerpo (sin comentarios).
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE (p.oid = to_regprocedure('public.crear_o_anadir_a_familia(text,text,text,date,uuid,uuid,text,text,text,text,uuid,jsonb)')
          AND regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ 'requiere_ambos_firmantes\)')
      OR (p.proname = 'registrar_mandato_sepa'
          AND regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ 'f\.metodo_pago IS NULL')
      OR (p.proname = 'decidir_mandato_propuesto'
          AND regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ 'metodo_pago IS NULL')
      OR (p.proname IN ('proponer_asignaciones', 'reproponer_asignaciones', 'fijar_asignaciones_concepto', 'poner_mensual')
          AND (SELECT count(*) FROM regexp_matches(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), 'cantidad_default\)', 'g')) = 2)
      OR (p.proname = 'firma_imagen_sync'
          AND regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ 'NEW\.metodo_firma\)');
  IF v_n <> 8 THEN
    RAISE EXCEPTION 'las funciones de la sección 7 no son las del fichero (% de 8)', v_n;
  END IF;
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) INTO v_md5
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_info_medica_emergencia(uuid,text)');
  IF v_md5 IS NOT DISTINCT FROM '0b00f375d493666784a35991d1c99e7c' THEN
    RAISE EXCEPTION 'get_info_medica_emergencia no ha cambiado';
  END IF;
  -- Los dos códigos, en el cuerpo (sin comentarios).
  SELECT count(*) INTO v_n FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.get_info_medica_emergencia(uuid,text)')
     AND regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ 'No autorizado''\s+USING ERRCODE = ''insufficient_privilege'''
     AND regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ 'p_nino_id\s+USING ERRCODE = ''no_data_found''';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'get_info_medica_emergencia sin sus dos ERRCODE';
  END IF;
  IF to_regprocedure('public.resolver_desborde_beca(uuid,text,jsonb)') IS NULL
     OR has_function_privilege('anon', 'public.resolver_desborde_beca(uuid,text,jsonb)', 'execute')
     OR NOT has_function_privilege('authenticated', 'public.resolver_desborde_beca(uuid,text,jsonb)', 'execute') THEN
    RAISE EXCEPTION 'resolver_desborde_beca no es la del fichero';
  END IF;
  IF has_function_privilege('authenticated', 'public.avisar_plataforma(text,text,text)', 'execute')
     OR NOT has_function_privilege('service_role', 'public.avisar_plataforma(text,text,text)', 'execute')
     OR has_table_privilege('authenticated', 'public.avisos_plataforma', 'insert')
     OR has_table_privilege('authenticated', 'public.avisos_plataforma', 'update')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.avisos_plataforma'::regclass) THEN
    RAISE EXCEPTION 'los permisos de avisos_plataforma no son los del fichero';
  END IF;
  SELECT count(*) INTO v_n FROM pg_trigger
   WHERE NOT tgisinternal AND tgenabled = 'O'
     AND ((tgrelid = 'public.roles_usuario'::regclass
           AND tgname IN ('roles_usuario_sin_superusuario', 'roles_usuario_con_acuse'))
       OR (tgrelid = 'public.platform_admins'::regclass AND tgname = 'platform_admins_sin_roles'));
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'faltan triggers (% de 3)', v_n;
  END IF;
END
$salida$;
