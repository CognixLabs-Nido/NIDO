-- Lo apuntado fuera del censo C, cerrado (decisión del responsable del 2026-12-03, «Lo apuntado fuera del censo va en
-- un PR corto justo detrás del #572»; docs/specs/fallos-leidos-c/decisiones/).
--
-- 1. lineas_recibo.origen ('automatico'): la forma (d), y de dinero. crear_recibo_esporadico guardaba 'automatico' en
--    las líneas que teclea Dirección, y resolver_devolucion en las dos del re-giro (la salida «banco», que decide
--    Dirección). El motor no toca esos recibos (excluye esporádicos y re-giros), pero la pantalla solo deja tocar las
--    líneas 'manual' (EditarReciboDialog). Sin DEFAULT: el motor escribe 'automatico' en sus 11 líneas, y las demás
--    'manual', como ya hacían el arrastre, el sobrante y el cargo puntual. Medido el 2026-12-03: 0 líneas de
--    esporádicos o re-giros en producción (la guarda previa lo exige: no hay datos que corregir).
-- 2. matriculas.estado ('activa'): una matrícula nacía 'activa', la que se cobra, sin que nadie lo dijera, y no es el
--    primer estado del ciclo (el alta usa 'pendiente'). Las dos funciones y proponer-matriculas lo mandan; la app que
--    no (cambiar-aula) lo manda desde este PR.
-- 3. usuarios.idioma_preferido ('es'): el DEFAULT no lo usaba nadie (handle_new_user siempre manda la columna), pero
--    handle_new_user ponía 'es' a la cuenta que nacía sin idioma en los metadatos. Los tres caminos que crean cuentas
--    lo mandan (la invitación, con el idioma a la vista y el castellano propuesto; aceptarla, que lo elige la persona; y
--    el tutor que da de alta Dirección); sin él, la cuenta no nace (23502, HINT sin_idioma). También desde el panel de
--    Supabase: una cuenta creada a mano lleva el idioma en los metadatos.
-- 4. acuses_alta.metodo ('checkbox'): sin ningún escritor desde 20270109120000. Si alguno vuelve, lo manda.
-- 5. avisos_plataforma: el tipo `cuenta_auth_sin_borrar`. Si al borrar una cuenta de Auth fallan a la vez el borrado y
--    la anonimización (el email de la purga), cuentas_auth_huerfanas ya no la encuentra: queda una cuenta perdida sin
--    que nadie lo vea. La app avisa al superusuario (borrarCuentasDeAuth).
--
-- Las funciones, reescritas desde su definición VIVA (guarda de md5 normalizado), sin tocar nada más.

-- ============================================================================ guarda previa
DO $guarda_previa$
DECLARE v_n integer;
BEGIN
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.crear_recibo_esporadico(uuid,uuid,uuid,integer,integer,text,text,jsonb)')) IS DISTINCT FROM 'd5275459d1a70e44e21a2daa7a72845a' THEN
    RAISE EXCEPTION 'crear_recibo_esporadico no es la leída: %', (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.crear_recibo_esporadico(uuid,uuid,uuid,integer,integer,text,text,jsonb)'));
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.resolver_devolucion(uuid,text,date,text)')) IS DISTINCT FROM '9525d2274cf5ef22a57be44399cac567' THEN
    RAISE EXCEPTION 'resolver_devolucion no es la leída: %', (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.resolver_devolucion(uuid,text,date,text)'));
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.generar_recibos_mes(uuid,integer,integer)')) IS DISTINCT FROM '9d564bc660bb25255caa5e94405221b1' THEN
    RAISE EXCEPTION 'generar_recibos_mes no es la leída: %', (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.generar_recibos_mes(uuid,integer,integer)'));
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.handle_new_user()')) IS DISTINCT FROM '939f2b6cd4cc6fddc5cf8a2621af927e' THEN
    RAISE EXCEPTION 'handle_new_user no es la leída: %', (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.handle_new_user()'));
  END IF;
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND (table_name, column_name) IN (('lineas_recibo','origen'),('matriculas','estado'),('usuarios','idioma_preferido'),('acuses_alta','metodo'))
     AND column_default IN ('''automatico''::text', '''activa''::matricula_estado', '''es''::text', '''checkbox''::text')
     AND is_nullable = 'NO';
  IF v_n <> 4 THEN
    RAISE EXCEPTION 'guarda previa: los 4 DEFAULT no son los leídos (%)', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public.lineas_recibo l JOIN public.recibos r ON r.id = l.recibo_id
   WHERE (r.es_esporadico OR r.devuelto_de_recibo_id IS NOT NULL) AND l.origen = 'automatico';
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'guarda previa: % líneas de esporádicos o re-giros marcadas automatico; esta migración no las corrige', v_n;
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid = 'public.avisos_plataforma'::regclass AND conname = 'avisos_plataforma_tipo_check')
     IS DISTINCT FROM 'CHECK ((tipo = ANY (ARRAY[''intento_de_entrada_sin_apuntar''::text, ''avatar_de_cuenta_borrada''::text, ''export_sin_registrar''::text, ''retencion_con_fallos''::text])))' THEN
    RAISE EXCEPTION 'guarda previa: el CHECK de avisos_plataforma.tipo no es el leído';
  END IF;
END
$guarda_previa$;

-- ============================================================================ 1 · lineas_recibo.origen
ALTER TABLE public.lineas_recibo ALTER COLUMN origen DROP DEFAULT;
COMMENT ON COLUMN public.lineas_recibo.origen IS
  'automatico = la escribió el motor (generar_recibos_mes), que la puede rehacer; manual = cualquier otra (Dirección, el esporádico, el re-giro, el arrastre, el sobrante, el cargo puntual), que el motor no toca. Sin DEFAULT: quien escribe una línea dice cuál es (2026-12-03).';

-- ============================================================================ 2 · matriculas.estado
ALTER TABLE public.matriculas ALTER COLUMN estado DROP DEFAULT;

-- ============================================================================ 3 · usuarios.idioma_preferido
ALTER TABLE public.usuarios ALTER COLUMN idioma_preferido DROP DEFAULT;

-- ============================================================================ 4 · acuses_alta.metodo
ALTER TABLE public.acuses_alta ALTER COLUMN metodo DROP DEFAULT;

-- ============================================================================ 5 · el aviso de la cuenta de Auth
ALTER TABLE public.avisos_plataforma DROP CONSTRAINT avisos_plataforma_tipo_check;
ALTER TABLE public.avisos_plataforma ADD CONSTRAINT avisos_plataforma_tipo_check CHECK (tipo IN (
  'intento_de_entrada_sin_apuntar',
  'avatar_de_cuenta_borrada',
  'export_sin_registrar',
  'retencion_con_fallos',
  'cuenta_auth_sin_borrar'));

-- ============================================================================ las funciones (desde su definición viva)
CREATE OR REPLACE FUNCTION public.crear_recibo_esporadico(p_centro_id uuid, p_familia_id uuid, p_nino_id uuid, p_anio integer, p_mes integer, p_concepto text, p_metodo text, p_lineas jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_recibo_id uuid;
  v_metodo public.metodo_pago;
  r_linea jsonb;
  v_desc text;
  v_cant integer;
  v_unit integer;
  v_linea_nino uuid;
  v_total integer := 0;
BEGIN
  IF NOT public.es_admin(p_centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_anio < 2024 OR p_anio > 2100 OR p_mes < 1 OR p_mes > 12 THEN
    RAISE EXCEPTION 'periodo invalido' USING ERRCODE = '22023';
  END IF;
  IF privado.centro_de_familia(p_familia_id) IS DISTINCT FROM p_centro_id THEN
    RAISE EXCEPTION 'familia fuera del centro' USING ERRCODE = '42501';
  END IF;
  IF p_nino_id IS NOT NULL AND public.familia_de_nino(p_nino_id) IS DISTINCT FROM p_familia_id THEN
    RAISE EXCEPTION 'nino fuera de la familia' USING ERRCODE = '42501';
  END IF;
  IF p_concepto IS NULL OR char_length(p_concepto) < 1 OR char_length(p_concepto) > 200 THEN
    RAISE EXCEPTION 'concepto invalido' USING ERRCODE = '22023';
  END IF;
  IF p_lineas IS NULL OR jsonb_typeof(p_lineas) <> 'array' OR jsonb_array_length(p_lineas) < 1 THEN
    RAISE EXCEPTION 'sin lineas' USING ERRCODE = '22023';
  END IF;

  v_metodo := CASE WHEN p_metodo IS NULL OR p_metodo = '' THEN NULL ELSE p_metodo::public.metodo_pago END;

  -- El único sitio que crea un recibo ya en pendiente, con el re-giro de resolver_devolucion
  -- (recibos_dinero_solo_por_funcion, 20261223120000): el id antes, para el marcador.
  v_recibo_id := gen_random_uuid();
  PERFORM set_config('app.crear_recibo_esporadico', v_recibo_id::text, true);
  INSERT INTO public.recibos
    (id, centro_id, familia_id, nino_id, anio, mes, metodo, estado, total_centimos, es_esporadico, concepto_esporadico)
    VALUES (v_recibo_id, p_centro_id, p_familia_id, p_nino_id, p_anio, p_mes, v_metodo,
            'pendiente_procesar', 0, true, p_concepto);
  PERFORM set_config('app.crear_recibo_esporadico', '', true);

  FOR r_linea IN SELECT * FROM jsonb_array_elements(p_lineas)
  LOOP
    v_desc := COALESCE(r_linea->>'descripcion', '');
    v_cant := COALESCE((r_linea->>'cantidad')::integer, 0);
    v_unit := COALESCE((r_linea->>'precio_unitario_centimos')::integer, 0);
    v_linea_nino := COALESCE((r_linea->>'nino_id')::uuid, p_nino_id);
    IF v_linea_nino IS NOT NULL AND public.familia_de_nino(v_linea_nino) IS DISTINCT FROM p_familia_id THEN
      RAISE EXCEPTION 'linea con nino fuera de la familia' USING ERRCODE = '42501';
    END IF;
    IF char_length(v_desc) < 1 OR char_length(v_desc) > 200 THEN
      RAISE EXCEPTION 'descripcion de linea invalida' USING ERRCODE = '22023';
    END IF;
    IF v_cant < 1 THEN
      RAISE EXCEPTION 'cantidad de linea invalida' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.lineas_recibo
      (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
      VALUES ('manual', v_recibo_id, NULL, v_linea_nino, v_desc, v_cant, v_unit, v_cant * v_unit);
    v_total := v_total + v_cant * v_unit;
  END LOOP;

  UPDATE public.recibos SET total_centimos = v_total WHERE id = v_recibo_id;
  RETURN v_recibo_id;
END $function$;

CREATE OR REPLACE FUNCTION public.resolver_devolucion(p_recibo_id uuid, p_salida text, p_fecha date, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_r public.recibos%ROWTYPE;
  v_nuevo uuid;
  v_filas integer;
  v_anio integer;
  v_mes integer;
  v_estado public.estado_recibo;
  v_metodo public.metodo_pago;
BEGIN
  SELECT * INTO v_r FROM public.recibos
   WHERE id = p_recibo_id AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'recibo no encontrado' USING ERRCODE = 'P0002', HINT = 'no_encontrado';
  END IF;
  IF NOT public.es_admin(v_r.centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  -- Primero la salida: un devuelto cobrado en efectivo ya no está `devuelto`, y lo que hay que
  -- decir es que ya se resolvió.
  IF v_r.devolucion_salida IS NOT NULL THEN
    RAISE EXCEPTION 'esta devolución ya está resuelta (%)', v_r.devolucion_salida
      USING ERRCODE = 'P0001', HINT = 'devolucion_ya_resuelta';
  END IF;
  IF v_r.estado <> 'devuelto' THEN
    RAISE EXCEPTION 'solo se resuelve un recibo devuelto (este está en %)', v_r.estado
      USING ERRCODE = 'P0001', HINT = 'no_devuelto';
  END IF;
  IF p_salida IS NULL OR p_salida NOT IN ('banco', 'efectivo', 'transferencia', 'siguiente_recibo') THEN
    RAISE EXCEPTION 'salida no válida' USING ERRCODE = '22023', HINT = 'salida_invalida';
  END IF;
  IF p_salida = 'banco' THEN
    IF NOT EXISTS (
         SELECT 1 FROM public.mandatos_sepa m
          WHERE m.familia_id = v_r.familia_id AND m.estado = 'activo' AND m.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'la familia no tiene mandato SEPA activo' USING ERRCODE = 'P0001', HINT = 'sin_mandato';
    END IF;
  ELSIF p_salida = 'siguiente_recibo' THEN
    -- El mes siguiente al del devuelto, sin saltos. Su recibo regular, si lo tiene, solo si está en
    -- borrador; si no lo tiene, se crea, salvo con el mes ya cerrado.
    v_anio := v_r.anio + v_r.mes / 12;
    v_mes := v_r.mes % 12 + 1;
    SELECT r.id, r.estado INTO v_nuevo, v_estado FROM public.recibos r
     WHERE r.familia_id = v_r.familia_id AND r.anio = v_anio AND r.mes = v_mes
       AND NOT r.es_esporadico AND r.devuelto_de_recibo_id IS NULL AND r.deleted_at IS NULL
     FOR UPDATE;
    IF v_nuevo IS NOT NULL AND v_estado <> 'borrador' THEN
      RAISE EXCEPTION 'el recibo de la familia del mes siguiente ya está validado (%)', v_estado
        USING ERRCODE = 'P0001', HINT = 'recibo_siguiente_cerrado';
    END IF;
    IF v_nuevo IS NULL AND public.mes_cerrado(v_r.centro_id, v_anio, v_mes) THEN
      RAISE EXCEPTION 'el mes siguiente ya está cerrado y la familia no tiene recibo en él'
        USING ERRCODE = 'P0001', HINT = 'mes_siguiente_cerrado';
    END IF;
  ELSIF p_fecha IS NULL OR p_fecha > public.hoy_madrid() OR p_fecha < v_r.fecha_devolucion THEN
    RAISE EXCEPTION 'fecha de cobro inválida' USING ERRCODE = '22023', HINT = 'fecha_cobro_invalida';
  END IF;

  PERFORM set_config('app.resolver_devolucion', p_recibo_id::text, true);
  IF p_salida = 'banco' THEN
    INSERT INTO public.recibos
      (centro_id, familia_id, nino_id, anio, mes, metodo, estado, total_centimos, es_esporadico,
       devuelto_de_recibo_id)
      VALUES (v_r.centro_id, v_r.familia_id, v_r.nino_id, v_r.anio, v_r.mes, 'sepa',
              'pendiente_procesar', v_r.total_centimos + v_r.devolucion_gastos_centimos, false,
              v_r.id)
      RETURNING id INTO v_nuevo;
    INSERT INTO public.lineas_recibo
      (origen, centro_id, recibo_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
      VALUES ('manual', v_r.centro_id, v_nuevo, 'Re-giro de recibo devuelto', 1, v_r.total_centimos,
              v_r.total_centimos);
    IF v_r.devolucion_gastos_centimos > 0 THEN
      INSERT INTO public.lineas_recibo
        (origen, centro_id, recibo_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
        VALUES ('manual', v_r.centro_id, v_nuevo, 'Gastos de devolución', 1, v_r.devolucion_gastos_centimos,
                v_r.devolucion_gastos_centimos);
    END IF;
    UPDATE public.recibos
       SET devolucion_salida = 'banco'
     WHERE id = p_recibo_id AND estado = 'devuelto' AND devolucion_salida IS NULL;
  ELSIF p_salida = 'siguiente_recibo' THEN
    IF v_nuevo IS NULL THEN
      -- La carcasa, como la crea el motor: método congelado, la excepción del mes si la hay; si
      -- no, el de la ficha de la familia (PR-7).
      SELECT mp.metodo INTO v_metodo FROM public.metodo_pago_familia mp
       WHERE mp.familia_id = v_r.familia_id AND mp.anio = v_anio AND mp.mes = v_mes
         AND mp.deleted_at IS NULL
       LIMIT 1;
      IF v_metodo IS NULL THEN
        SELECT f.metodo_pago INTO v_metodo FROM public.familias f WHERE f.id = v_r.familia_id;
      END IF;
      INSERT INTO public.recibos
        (centro_id, familia_id, nino_id, anio, mes, metodo, estado, total_centimos, es_esporadico)
        VALUES (v_r.centro_id, v_r.familia_id, NULL, v_anio, v_mes, v_metodo, 'borrador', 0, false)
        RETURNING id INTO v_nuevo;
    END IF;
    -- Una línea familiar y manual (el motor la respeta) por total + gastos, con su origen.
    INSERT INTO public.lineas_recibo
      (centro_id, recibo_id, nino_id, concepto_id, descripcion, cantidad, precio_unitario_centimos,
       importe_centimos, origen, arrastre_de_recibo_id)
      VALUES (v_r.centro_id, v_nuevo, NULL, NULL,
              'Recibo devuelto de '
                || (ARRAY['enero','febrero','marzo','abril','mayo','junio','julio','agosto',
                          'septiembre','octubre','noviembre','diciembre'])[v_r.mes]
                || ' de ' || v_r.anio
                || CASE WHEN v_r.devolucion_gastos_centimos > 0
                        THEN ' (con los gastos de la devolución)' ELSE '' END,
              1, v_r.total_centimos + v_r.devolucion_gastos_centimos,
              v_r.total_centimos + v_r.devolucion_gastos_centimos, 'manual', v_r.id);
    UPDATE public.recibos
       SET total_centimos = (SELECT COALESCE(SUM(l.importe_centimos), 0)
                               FROM public.lineas_recibo l WHERE l.recibo_id = v_nuevo)
     WHERE id = v_nuevo;
    UPDATE public.recibos
       SET devolucion_salida = 'siguiente_recibo'
     WHERE id = p_recibo_id AND estado = 'devuelto' AND devolucion_salida IS NULL;
  ELSE
    UPDATE public.recibos
       SET estado = 'cobrado_manual',
           cobro_forma = p_salida::public.metodo_pago,
           cobro_fecha = p_fecha,
           cobro_nota = NULLIF(btrim(p_nota), ''),
           devolucion_salida = p_salida
     WHERE id = p_recibo_id AND estado = 'devuelto' AND devolucion_salida IS NULL;
  END IF;
  -- Antes de quitar el marcador: PERFORM también pone FOUND.
  GET DIAGNOSTICS v_filas = ROW_COUNT;
  PERFORM set_config('app.resolver_devolucion', '', true);
  IF v_filas = 0 THEN
    RAISE EXCEPTION 'esta devolución ya está resuelta' USING ERRCODE = 'P0001', HINT = 'devolucion_ya_resuelta';
  END IF;
  RETURN v_nuevo;
END $function$;

CREATE OR REPLACE FUNCTION public.generar_recibos_mes(p_centro_id uuid, p_anio integer, p_mes integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_first date;
  v_last  date;
  v_prev_anio integer;
  v_prev_mes  integer;
  r_fam  record;
  r_nino record;
  r_asig record;
  r_desc record;
  v_recibo uuid;
  v_metodo public.metodo_pago;
  v_unit integer;
  v_cant integer;
  v_dias integer;
  v_base integer;
  v_imp  integer;
  v_saldo integer;
  v_n integer;
  v_count integer := 0;
  r_tramo record;
  v_base_total integer;
  v_beca_total integer;
  v_exceso integer;
  v_via_resuelta public.beca_desborde_via;
  v_err_estado text;
  v_err_texto  text;
BEGIN
  IF NOT public.es_admin(p_centro_id) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_anio < 2024 OR p_anio > 2100 OR p_mes < 1 OR p_mes > 12 THEN
    RAISE EXCEPTION 'periodo invalido' USING ERRCODE = '22023';
  END IF;
  -- Un mes CERRADO (todos confirmados) no se regenera; las altas tardías van por esporádico.
  IF public.mes_cerrado(p_centro_id, p_anio, p_mes) THEN
    RAISE EXCEPTION 'mes cerrado: no se regenera' USING ERRCODE = 'P0001';
  END IF;

  -- R13: serializa la (re)generación concurrente del mismo (centro, mes).
  PERFORM pg_advisory_xact_lock(
    hashtext('recibos:' || p_centro_id::text || ':' || p_anio::text || ':' || p_mes::text)::bigint);

  IF p_mes = 1 THEN v_prev_anio := p_anio - 1; v_prev_mes := 12;
  ELSE v_prev_anio := p_anio; v_prev_mes := p_mes - 1; END IF;
  v_first := make_date(p_anio, p_mes, 1);
  -- Fase 8a: en todo el motor, «hijo activo» es además «incorporado en este mes o antes»
  -- (la fecha, como mucho el último día del mes, en los seis sitios que lo miran). De un mes anterior al de
  -- la incorporación no se cobra nada: ni escolaridad, ni servicios, ni descuentos, ni becas. Una
  -- familia sin ningún hijo incorporado ese mes no tiene recibo (el barrido final borra su borrador
  -- si se queda sin líneas).
  -- Prorrateo (decisión de Jose, 2026-11-14): el mes de la incorporación, si no entra el día 1, se cobra
  -- por días naturales desde ese día (que cuenta) entre los días del mes, en las mensuales sin servicio
  -- y en los descuentos fijos del niño, con la misma fracción. Los de porcentaje ya salen de una base
  -- prorrateada; las mensuales de servicio, los diarios y la beca comedor no se tocan. El cálculo sale
  -- de la fecha y del mes, nunca de hoy: el recibo se genera por adelantado.
  v_last  := (v_first + interval '1 month - 1 day')::date;

  -- RESET idempotente (R-2). Antes se borraba el BORRADOR ENTERO y se recreaba con id
  -- nuevo; eso mataba por CASCADE cualquier línea escrita a mano. Ahora se vacían SOLO
  -- las líneas origen='automatico' y la CARCASA del recibo se conserva (mismo id), asi
  -- que las líneas origen='manual' sobreviven POR CONSTRUCCIÓN: el motor no las toca en
  -- ningún punto. Respeta confirmados igual que antes (R8): el filtro sigue siendo
  -- estado='borrador'.
  DELETE FROM public.lineas_recibo l
    USING public.recibos r
    WHERE l.recibo_id = r.id
      AND r.centro_id = p_centro_id AND r.anio = p_anio AND r.mes = p_mes
      AND NOT r.es_esporadico AND r.devuelto_de_recibo_id IS NULL
      AND r.deleted_at IS NULL AND r.estado = 'borrador'
      AND l.origen = 'automatico';

  -- COLATERAL (a), OBLIGATORIO: el desborde de beca comedor se limpiaba solo porque
  -- colgaba del recibo con ON DELETE CASCADE. Al dejar de borrarse el recibo hay que
  -- borrarlo a mano, y no es higiene: beca_comedor_desborde tiene UNIQUE(recibo_id), asi
  -- que sin esto la SEGUNDA regeneración falla con 23505 y aborta la generación entera.
  -- B2-3: ...pero SOLO los PENDIENTES. Un desborde RESUELTO (transferencia hecha, o exceso
  -- diferido al mes siguiente) esta CERRADO: el dinero ya se movio. Borrarlo y recrearlo
  -- pendiente -lo que se hacia hasta aqui- destruia el registro de la resolucion mientras
  -- su efecto (la transferencia, los tramos 'resto') seguia vivo, e invitaba a resolverlo
  -- por segunda vez. Cerrado es cerrado: no se recalcula nunca mas.
  DELETE FROM public.beca_comedor_desborde d
    USING public.recibos r
    WHERE d.recibo_id = r.id
      AND r.centro_id = p_centro_id AND r.anio = p_anio AND r.mes = p_mes
      AND NOT r.es_esporadico AND r.devuelto_de_recibo_id IS NULL
      AND r.deleted_at IS NULL AND r.estado = 'borrador'
      AND d.estado = 'pendiente';

  -- Lo que la tanda anterior del mismo mes no pudo facturar se rehace ahora.
  DELETE FROM public.recibos_no_generados WHERE centro_id = p_centro_id AND anio = p_anio AND mes = p_mes;

  FOR r_fam IN
    SELECT DISTINCT x.familia_id
    FROM privado.ninos_del_centro(p_centro_id) x
    WHERE privado.matricula_en_el_mes(x.nino_id, p_centro_id, v_first, v_last)
  LOOP
   -- Cada familia en su bloque (decisión del 2026-12-01): si falla, se deshace solo la suya, queda escrito por niño
   -- con su nombre y el motivo, y la tanda sigue con las demás.
   BEGIN
    -- NUNCA se regenera un CONFIRMADO (R8). Antes bastaba con "existe un recibo regular",
    -- porque los borradores se acababan de borrar; ahora el borrador SOBREVIVE al reset,
    -- así que hay que acotar el guard a estado<>'borrador' o el CONTINUE se dispararía
    -- para toda familia ya generada y no se recalcularía nada.
    IF EXISTS (
      SELECT 1 FROM public.recibos
      WHERE familia_id = r_fam.familia_id AND anio = p_anio AND mes = p_mes
        AND NOT es_esporadico AND devuelto_de_recibo_id IS NULL AND deleted_at IS NULL
        AND estado <> 'borrador'
    ) THEN
      CONTINUE;
    END IF;

    -- PR-7: el método es el de la FICHA de la familia (familias.metodo_pago, que nunca es NULL),
    -- salvo que ese mes tenga una EXCEPCIÓN (metodo_pago_familia: el selector de la lista de
    -- recibos). Se congela en el recibo al generar, como antes.
    v_metodo := NULL;
    SELECT metodo INTO v_metodo FROM public.metodo_pago_familia
      WHERE familia_id = r_fam.familia_id AND anio = p_anio AND mes = p_mes AND deleted_at IS NULL
      LIMIT 1;
    IF v_metodo IS NULL THEN
      SELECT f.metodo_pago INTO v_metodo FROM public.familias f WHERE f.id = r_fam.familia_id;
    END IF;

    -- R-2: REUTILIZA la carcasa del borrador si ya existe (mismo id), y solo la crea la
    -- primera vez. Conservar el id es lo que permite que las líneas manuales sigan
    -- colgando del mismo recibo entre regeneraciones. Hay UNIQUE(familia_id, anio, mes)
    -- para regulares, así que "el borrador de esta familia" es inequívoco.
    v_recibo := NULL;
    SELECT id INTO v_recibo FROM public.recibos
      WHERE familia_id = r_fam.familia_id AND anio = p_anio AND mes = p_mes
        AND NOT es_esporadico AND devuelto_de_recibo_id IS NULL AND deleted_at IS NULL
        AND estado = 'borrador'
      LIMIT 1;

    IF v_recibo IS NULL THEN
      INSERT INTO public.recibos
        (centro_id, familia_id, nino_id, anio, mes, metodo, estado, total_centimos, es_esporadico)
        VALUES (p_centro_id, r_fam.familia_id, NULL, p_anio, p_mes, v_metodo, 'borrador', 0, false)
        RETURNING id INTO v_recibo;
    ELSE
      -- El método pudo cambiar desde la generación anterior. Antes se recogía solo porque
      -- el recibo nacía de cero en cada pasada; al reutilizar hay que refrescarlo.
      UPDATE public.recibos SET metodo = v_metodo WHERE id = v_recibo;
    END IF;

    -- PASE 1 (cargos positivos) por cada hijo activo. (El PASE 2, las becas de la tabla
    -- `becas`, se retiró en el PR-9: una beca que no es de comedor es un descuento del niño
    -- con su importe propio, y la aplica el PASE 3.)
    FOR r_nino IN
      SELECT n.id, n.nombre, EXTRACT(YEAR FROM n.fecha_nacimiento)::int AS anio_nac, n.fecha_incorporacion
      FROM public.ninos n
      WHERE n.id IN (SELECT x.nino_id FROM privado.ninos_del_centro(p_centro_id) x WHERE x.familia_id = r_fam.familia_id)
        AND privado.matricula_en_el_mes(n.id, p_centro_id, v_first, v_last)
    LOOP
      -- PASE 1: asignaciones niño, signo=+1, fijo, vigentes en el mes (§4).
      FOR r_asig IN
        SELECT a.cantidad_default, a.importe_override_centimos,
               c.id AS concepto_id, c.nombre, c.tipo_concepto, c.importe_centimos, c.servicio,
               c.tarifa_por_anio_nacimiento
        FROM public.asignacion_concepto a
        JOIN public.conceptos_cobro c ON c.id = a.concepto_id
        WHERE a.nino_id = r_nino.id AND a.centro_id = p_centro_id
          AND (a.deleted_at IS NULL OR a.deleted_at = privado.cerradas_al_salir(a.nino_id, p_centro_id))
          AND c.deleted_at IS NULL AND c.activo = true
          AND c.signo = 1 AND c.tipo_valor = 'fijo'
          AND (a.vigencia_desde IS NULL OR a.vigencia_desde <= v_last)
          AND (a.vigencia_hasta IS NULL OR a.vigencia_hasta >= v_first)
      LOOP
        -- Precedencia: override manual del niño > tarifa por año (si flag) > base.
        v_unit := COALESCE(
          r_asig.importe_override_centimos,
          CASE WHEN r_asig.tarifa_por_anio_nacimiento AND r_nino.anio_nac IS NOT NULL
               THEN (SELECT t.importe_centimos FROM public.tarifa_concepto_anio t
                       WHERE t.concepto_id = r_asig.concepto_id
                         AND t.anio_nacimiento = r_nino.anio_nac)
               ELSE NULL END,
          r_asig.importe_centimos);
        IF v_unit IS NULL THEN CONTINUE; END IF;

        IF r_asig.tipo_concepto = 'mensual' THEN
          v_cant := GREATEST(r_asig.cantidad_default, 1);          -- cantidad_default multiplica
          IF r_asig.servicio IS NULL AND r_nino.fecha_incorporacion > v_first THEN
            -- Prorrateo: una línea de 1 × lo prorrateado, con los días en la descripción.
            v_imp := privado.prorrateo_incorporacion(v_unit * v_cant, r_nino.fecha_incorporacion, v_first, v_last);
            INSERT INTO public.lineas_recibo
              (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
              VALUES ('automatico', v_recibo, r_asig.concepto_id, r_nino.id,
                left(r_asig.nombre || privado.prorrateo_texto(r_nino.fecha_incorporacion, v_first, v_last), 200),
                1, v_imp, v_imp);
          ELSE
          INSERT INTO public.lineas_recibo
            (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
            VALUES ('automatico', v_recibo, r_asig.concepto_id, r_nino.id,
              left(r_asig.nombre, 200), v_cant, v_unit, v_unit * v_cant);
          END IF;

        ELSIF r_asig.tipo_concepto = 'diario' THEN
          IF r_asig.servicio IS NULL THEN CONTINUE; END IF;
          -- PR-4: quien tiene la cuota MENSUAL de este servicio no paga sus días, aunque tenga
          -- también el diario asignado por error. Los filtros son los del PASE 1, para que
          -- excluya justo cuando el mensual se cobra.
          IF EXISTS (
            SELECT 1
            FROM public.asignacion_concepto a2
            JOIN public.conceptos_cobro c2 ON c2.id = a2.concepto_id
            WHERE a2.nino_id = r_nino.id AND a2.centro_id = p_centro_id
              AND (a2.deleted_at IS NULL OR a2.deleted_at = privado.cerradas_al_salir(a2.nino_id, p_centro_id))
              AND c2.deleted_at IS NULL AND c2.activo = true
              AND c2.signo = 1 AND c2.tipo_valor = 'fijo'
              AND c2.tipo_concepto = 'mensual' AND c2.servicio = r_asig.servicio
              AND (a2.vigencia_desde IS NULL OR a2.vigencia_desde <= v_last)
              AND (a2.vigencia_hasta IS NULL OR a2.vigencia_hasta >= v_first)
          ) THEN
            CONTINUE;
          END IF;
          SELECT count(*) INTO v_dias FROM public.parte_servicio_diario p
            WHERE p.nino_id = r_nino.id AND p.centro_id = p_centro_id AND p.servicio = r_asig.servicio
              AND p.presente = true AND p.fecha BETWEEN v_first AND v_last;
          IF v_dias >= 1 THEN
            -- cantidad_default IGNORADO en diario (R4): la cantidad son los días del parte.
            INSERT INTO public.lineas_recibo
              (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
              VALUES ('automatico', v_recibo, r_asig.concepto_id, r_nino.id,
                left(r_asig.nombre || ' (' || v_dias || ' días)', 200),
                v_dias, v_unit, v_unit * v_dias);
          END IF;
        END IF;
        -- tipo_concepto='esporadico': fuera del motor recurrente.
      END LOOP;

    END LOOP;

    -- PASE 1b: cargos POSITIVOS de ámbito FAMILIA (signo=+1, fijo), asignados a la familia
    -- (a.familia_id, NO a un hijo). Genera línea FAMILIAR (nino_id=NULL): es un cargo de la
    -- familia, no de un hijo, y su descripción NO lleva "· hijo". Cierra el hueco por el que
    -- proponer_asignaciones (F-4-2) siembra estos conceptos pero el motor no los facturaba.
    FOR r_asig IN
      SELECT a.cantidad_default, a.importe_override_centimos,
             c.id AS concepto_id, c.nombre, c.tipo_concepto, c.importe_centimos
      FROM public.asignacion_concepto a
      JOIN public.conceptos_cobro c ON c.id = a.concepto_id
      WHERE a.familia_id = r_fam.familia_id AND a.deleted_at IS NULL
        AND c.deleted_at IS NULL AND c.activo = true
        AND c.signo = 1 AND c.tipo_valor = 'fijo'
        AND (a.vigencia_desde IS NULL OR a.vigencia_desde <= v_last)
        AND (a.vigencia_hasta IS NULL OR a.vigencia_hasta >= v_first)
    LOOP
      v_unit := COALESCE(r_asig.importe_override_centimos, r_asig.importe_centimos);
      IF v_unit IS NULL THEN CONTINUE; END IF;

      IF r_asig.tipo_concepto = 'mensual' THEN
        v_cant := GREATEST(r_asig.cantidad_default, 1);          -- cantidad_default multiplica (= PASE 1)
        INSERT INTO public.lineas_recibo
          (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
          VALUES ('automatico', v_recibo, r_asig.concepto_id, NULL,
            left(r_asig.nombre, 200), v_cant, v_unit, v_unit * v_cant);   -- línea familiar (sin "· hijo")
      END IF;
      -- tipo_concepto='diario': SKIP. El parte de servicio (parte_servicio_diario) es POR NIÑO;
      --   un cargo diario a nivel familia no tiene contador de días bien definido (¿la unión de
      --   los partes de todos los hijos? ¿el máximo? no hay semántica clara) → no se inventa.
      -- tipo_concepto='esporadico': SKIP (fuera del motor recurrente, igual que en PASE 1).
    END LOOP;

    -- PASE 3: DESCUENTOS (signo=-1), 2ª pasada sobre las líneas ya persistidas (§2, R1/R2/R3/R12).
    FOR r_desc IN
      -- PR-8: el tipo y el valor del descuento se eligen en la ASIGNACIÓN (por familia o por
      -- niño). Un porcentaje propio lo hace porcentual sobre la base del concepto; un importe
      -- propio, fijo; sin ninguno de los dos (nunca van juntos, CHECK), manda el catálogo.
      SELECT a.nino_id AS asig_nino, a.importe_override_centimos,
             c.id AS concepto_id, c.nombre, c.ambito,
             CASE WHEN a.porcentaje_override_bp IS NOT NULL THEN 'porcentaje'
                  WHEN a.importe_override_centimos IS NOT NULL THEN 'fijo'
                  ELSE c.tipo_valor END AS tipo_valor,
             COALESCE(a.porcentaje_override_bp, c.porcentaje_bp) AS porcentaje_bp,
             c.importe_centimos, c.concepto_base_id
      FROM public.asignacion_concepto a
      JOIN public.conceptos_cobro c ON c.id = a.concepto_id
      WHERE c.signo = -1 AND c.activo = true AND c.deleted_at IS NULL AND a.centro_id = p_centro_id
        AND (a.deleted_at IS NULL OR a.deleted_at = privado.cerradas_al_salir(a.nino_id, p_centro_id))
        AND (a.vigencia_desde IS NULL OR a.vigencia_desde <= v_last)
        AND (a.vigencia_hasta IS NULL OR a.vigencia_hasta >= v_first)
        AND (
          (c.ambito = 'familia' AND a.familia_id = r_fam.familia_id)
          OR (c.ambito = 'nino' AND a.nino_id IN (
                SELECT n.id FROM public.ninos n
                WHERE n.id IN (SELECT x.nino_id FROM privado.ninos_del_centro(p_centro_id) x WHERE x.familia_id = r_fam.familia_id)
                  AND privado.matricula_en_el_mes(n.id, p_centro_id, v_first, v_last)))
        )
    LOOP
      IF r_desc.ambito = 'nino' THEN
        -- R12: descuento individual del hijo asig_nino.
        IF r_desc.tipo_valor = 'fijo' THEN
          v_imp := -privado.prorrateo_incorporacion(COALESCE(r_desc.importe_override_centimos, r_desc.importe_centimos),
            (SELECT n.fecha_incorporacion FROM public.ninos n WHERE n.id = r_desc.asig_nino), v_first, v_last);
          IF v_imp IS NOT NULL AND v_imp <> 0 THEN
            INSERT INTO public.lineas_recibo
              (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
              VALUES ('automatico', v_recibo, r_desc.concepto_id, r_desc.asig_nino,
                left(r_desc.nombre || privado.prorrateo_texto(
                  (SELECT n.fecha_incorporacion FROM public.ninos n WHERE n.id = r_desc.asig_nino), v_first, v_last), 200),
                1, v_imp, v_imp);
          END IF;
        ELSE  -- porcentaje sobre la base de ESE hijo
          -- R-2 (decisión A): la base que DERIVA el descuento se calcula sobre el CATÁLOGO,
          -- es decir solo líneas automáticas. Un cargo escrito a mano no debe inflar un
          -- descuento porcentual. (El TOPE de la beca comedor sí mide sobre el total real,
          -- manuales incluidas: es otra base, ver PASE 2-bis.)
          SELECT COALESCE(SUM(importe_centimos), 0) INTO v_base FROM public.lineas_recibo
            WHERE recibo_id = v_recibo AND nino_id = r_desc.asig_nino
              AND concepto_id = r_desc.concepto_base_id
              AND origen = 'automatico';
          IF v_base > 0 THEN
            v_imp := (-ROUND(v_base * r_desc.porcentaje_bp / 10000.0))::integer;   -- R11 half-up
            IF v_imp <> 0 THEN
              INSERT INTO public.lineas_recibo
                (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
                VALUES ('automatico', v_recibo, r_desc.concepto_id, r_desc.asig_nino,
                  left(r_desc.nombre, 200),
                  1, v_imp, v_imp);
            END IF;
          END IF;
        END IF;

      ELSE
        -- ambito='familia': DESCUENTO HERMANOS. "El que MÁS PAGA es el 1º (rk=1, sin
        -- descuento); los hermanos de cuota menor lo reciben." Empate → determinista por
        -- nino_id ASC (el total familiar es idéntico se elija a quién). R2: ranking por la
        -- base del concepto_base_id (porcentual) o por la suma de cargos positivos (fijo).
        IF r_desc.tipo_valor = 'porcentaje' THEN
          INSERT INTO public.lineas_recibo
            (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
          SELECT 'automatico', v_recibo, r_desc.concepto_id, x.nino_id,
                 left(r_desc.nombre, 200), 1,
                 (-ROUND(x.base * r_desc.porcentaje_bp / 10000.0))::integer,
                 (-ROUND(x.base * r_desc.porcentaje_bp / 10000.0))::integer
          FROM (
            SELECT n.id AS nino_id, n.nombre,
                   COALESCE(SUM(l.importe_centimos) FILTER (WHERE l.concepto_id = r_desc.concepto_base_id), 0) AS base,
                   ROW_NUMBER() OVER (
                     ORDER BY COALESCE(SUM(l.importe_centimos) FILTER (WHERE l.concepto_id = r_desc.concepto_base_id), 0) DESC,
                              n.id ASC) AS rk
            FROM public.ninos n
            -- R-2 (decisión A): el ranking de hermanos se ordena por lo que dice el
            -- catálogo. Sin este filtro, un cargo manual a un hijo podría cambiar QUIÉN
            -- queda primero y mover el descuento a otro hermano sin que nadie lo pida.
            LEFT JOIN public.lineas_recibo l ON l.recibo_id = v_recibo AND l.nino_id = n.id
                 AND l.origen = 'automatico'
            WHERE n.id IN (SELECT x.nino_id FROM privado.ninos_del_centro(p_centro_id) x WHERE x.familia_id = r_fam.familia_id)
              AND privado.matricula_en_el_mes(n.id, p_centro_id, v_first, v_last)
            GROUP BY n.id, n.nombre
          ) x
          WHERE x.rk > 1 AND x.base > 0
            AND (-ROUND(x.base * r_desc.porcentaje_bp / 10000.0))::integer <> 0;

        ELSE  -- fijo: R3 = por HERMANO ADICIONAL (una línea -importe por cada no-primero).
          v_unit := COALESCE(r_desc.importe_override_centimos, r_desc.importe_centimos);
          IF v_unit IS NOT NULL AND v_unit > 0 THEN
            INSERT INTO public.lineas_recibo
              (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
            SELECT 'automatico', v_recibo, r_desc.concepto_id, x.nino_id,
                   left(r_desc.nombre || privado.prorrateo_texto(x.fecha_incorporacion, v_first, v_last), 200), 1,
                   -privado.prorrateo_incorporacion(v_unit, x.fecha_incorporacion, v_first, v_last),
                   -privado.prorrateo_incorporacion(v_unit, x.fecha_incorporacion, v_first, v_last)
            FROM (
              SELECT n.id AS nino_id, n.nombre, n.fecha_incorporacion,
                     ROW_NUMBER() OVER (
                       ORDER BY COALESCE(SUM(l.importe_centimos) FILTER (WHERE l.importe_centimos > 0), 0) DESC,
                                n.id ASC) AS rk
              FROM public.ninos n
              -- R-2 (decisión A): mismo criterio que el ranking porcentual.
              LEFT JOIN public.lineas_recibo l ON l.recibo_id = v_recibo AND l.nino_id = n.id
                   AND l.origen = 'automatico'
              WHERE n.id IN (SELECT x.nino_id FROM privado.ninos_del_centro(p_centro_id) x WHERE x.familia_id = r_fam.familia_id)
                AND privado.matricula_en_el_mes(n.id, p_centro_id, v_first, v_last)
              GROUP BY n.id, n.nombre, n.fecha_incorporacion
            ) x
            WHERE x.rk > 1
              AND privado.prorrateo_incorporacion(v_unit, x.fecha_incorporacion, v_first, v_last) <> 0;
          END IF;
        END IF;
      END IF;
    END LOOP;

    -- La corrección a mano manda (decisión del responsable, 2026-11-14): una línea manual con concepto
    -- sustituye a la automática del mismo niño (o de la familia) y concepto, y el motor no la vuelve a
    -- poner. Va DESPUÉS del PASE 3 a propósito: los descuentos se siguen derivando del catálogo
    -- (decisión A), y el tope de la beca comedor (C1, abajo) ya mide el recibo sin la duplicada.
    DELETE FROM public.lineas_recibo a
     WHERE a.recibo_id = v_recibo AND a.origen = 'automatico' AND a.concepto_id IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM public.lineas_recibo h
          WHERE h.recibo_id = v_recibo AND h.origen = 'manual'
            AND h.concepto_id = a.concepto_id AND h.nino_id IS NOT DISTINCT FROM a.nino_id);

    -- PASE 4: saldo a favor arrastrado del recibo FAMILIAR regular del mes anterior.
    v_saldo := NULL;
    SELECT total_centimos INTO v_saldo FROM public.recibos
      WHERE familia_id = r_fam.familia_id AND anio = v_prev_anio AND mes = v_prev_mes
        AND es_esporadico = false AND devuelto_de_recibo_id IS NULL AND deleted_at IS NULL
      LIMIT 1;
    IF v_saldo IS NOT NULL AND v_saldo < 0 THEN
      INSERT INTO public.lineas_recibo
        (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
        VALUES ('automatico', v_recibo, NULL, NULL, 'Saldo mes anterior', 1, v_saldo, v_saldo);  -- línea familiar
    END IF;

    -- PASE 2-bis (v2, B2-1): BECA COMEDOR por MES DE APLICACIÓN, a NIVEL FAMILIA, con
    -- capado a >=0 (PRESERVANDO saldo a favor) y registro de desborde. Reubicado tras
    -- PASE 4 porque el capado se mide contra el TOTAL del recibo FAMILIAR (D-P4/D-P5).
    -- Sustituye al PASE 2-bis viejo (leia beca_comedor_mes del mismo mes por nino).
    -- base_total = total del recibo antes de beca comedor (PASE 1/1b/3/4); PUEDE ser
    -- negativo (saldo a favor arrastrado por PASE 4). El motor NO muta los tramos
    -- (idempotencia: al regenerar siguen 'pendiente' y se reaplican; cada tramo solo
    -- matchea su mes de aplicacion).
    -- COLATERAL (c) / decisión C1: esta base mide el TOPE de lo descontable, y suma el
    -- recibo ENTERO — líneas manuales incluidas, deliberadamente y sin filtro por origen.
    -- Un cargo escrito a mano es cuota que la beca puede descontar. Contrasta con las
    -- bases del PASE 3 (decisión A), que sí se acotan a origen='automatico'.
    SELECT COALESCE(SUM(importe_centimos), 0) INTO v_base_total
      FROM public.lineas_recibo WHERE recibo_id = v_recibo;

    v_beca_total := 0;
    FOR r_tramo IN
      SELECT t.id, t.nino_id, t.importe_centimos, t.mes_correspondiente
      FROM public.beca_comedor_tramo t
      WHERE t.centro_id = p_centro_id
        AND t.anio_aplicacion = p_anio AND t.mes_aplicacion = p_mes
        AND t.estado = 'pendiente'
        -- D-P3: se aplica por EXISTENCIA del tramo + hijo con matricula activa; NO se
        -- consulta beca_comedor_elegibilidad (un tramo previo a una baja SE aplica).
        AND EXISTS (
          SELECT 1 FROM public.ninos n
          WHERE n.id = t.nino_id AND n.id IN (SELECT x.nino_id FROM privado.ninos_del_centro(p_centro_id) x WHERE x.familia_id = r_fam.familia_id)
            AND privado.matricula_en_el_mes(n.id, p_centro_id, v_first, v_last))
      ORDER BY t.anio_correspondiente, t.mes_correspondiente, t.nino_id
    LOOP
      -- Linea NEGATIVA colgada del nino; descripcion por el MES CORRESPONDIENTE (no el de
      -- aplicacion), sin nombre embebido (coherente con B3).
      -- PR-5: la linea guarda QUÉ tramo descuenta (beca_tramo_id). Al validar el recibo, esos
      -- tramos, y solo esos, pasan a 'aplicada' (trigger recibos_aplicar_becas).
      INSERT INTO public.lineas_recibo
        (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos,
         beca_tramo_id)
        VALUES ('automatico', v_recibo, NULL, r_tramo.nino_id,
          left('Beca comedor ' || (ARRAY['enero','febrero','marzo','abril','mayo','junio',
            'julio','agosto','septiembre','octubre','noviembre','diciembre'])[r_tramo.mes_correspondiente], 200),
          1, -r_tramo.importe_centimos, -r_tramo.importe_centimos,
          r_tramo.id);
      v_beca_total := v_beca_total + r_tramo.importe_centimos;
    END LOOP;

    -- Capado con PRESERVACION DE SALDO: la beca solo descuenta CUOTA POSITIVA. La
    -- capacidad de descuento es GREATEST(base_total, 0): si hay saldo a favor
    -- (base_total<0) la beca no descuenta nada y todo es exceso; el saldo queda intacto.
    IF v_beca_total > GREATEST(v_base_total, 0) THEN
      v_exceso := v_beca_total - GREATEST(v_base_total, 0);
      -- Linea FAMILIAR de ajuste (+exceso): deja el total en MIN(base_total,0) -> 0 si
      -- habia cuota, o el saldo a favor intacto si base_total<0. La beca NUNCA anade
      -- negatividad al recibo ni destruye saldo a favor.
      -- B2-3: ¿este recibo ya tiene el desborde RESUELTO? Sobrevivio al reset de arriba, asi
      -- que aqui se lee su via: decide la etiqueta de la linea y si hay que registrar algo.
      -- Sin fila, SELECT INTO deja NULL -> el caso normal (pendiente) sigue igual que antes.
      SELECT d.via INTO v_via_resuelta
        FROM public.beca_comedor_desborde d
        WHERE d.recibo_id = v_recibo AND d.estado = 'resuelto';
      -- La etiqueta dice la VERDAD: poner "(pendiente)" sobre un exceso ya transferido a la
      -- familia es mentirle a quien lee el recibo. El importe no cambia -la linea sigue
      -- dejando el total en 0-; lo que cambia es lo que la linea declara.
      INSERT INTO public.lineas_recibo
        (origen, recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
        VALUES ('automatico', v_recibo, NULL, NULL,
          CASE v_via_resuelta
            WHEN 'transferencia' THEN 'Ajuste beca comedor (resuelto por transferencia)'
            WHEN 'reducir'       THEN 'Ajuste beca comedor (resuelto: diferido al mes siguiente)'
            WHEN 'resto'         THEN 'Ajuste beca comedor (resuelto)'
            ELSE 'Ajuste beca comedor (pendiente)'
          END,
          1, v_exceso, v_exceso);
      -- Registrar el desborde PENDIENTE (su resolucion -las 3 vias- es V2-4). Solo si NO hay
      -- uno resuelto: con el reset ya sin tocarlos, insertar aqui reventaria contra
      -- UNIQUE(recibo_id) con 23505 (el mismo 23505 que R-2 cerro). Este guard es lo que
      -- mantiene la invariante "como mucho UNA fila por recibo" sin volver a borrar nada.
      IF v_via_resuelta IS NULL THEN
        INSERT INTO public.beca_comedor_desborde
          (centro_id, recibo_id, familia_id, anio, mes, cuota_total_centimos, beca_total_centimos, exceso_centimos)
          VALUES (p_centro_id, v_recibo, r_fam.familia_id, p_anio, p_mes,
            GREATEST(v_base_total, 0), v_beca_total, v_exceso);
      END IF;
    END IF;
    -- COLATERAL (b): descarte si 0 líneas. El conteo no filtra por origen, así que un
    -- recibo cuyas únicas líneas sean MANUALES sobrevive: al no borrarse ya las manuales
    -- en el reset, aquí sigue habiendo >=1 y no se autodestruye.
    SELECT count(*) INTO v_n FROM public.lineas_recibo WHERE recibo_id = v_recibo;
    IF v_n = 0 THEN
      DELETE FROM public.recibos WHERE id = v_recibo;
    ELSE
      UPDATE public.recibos
        SET total_centimos = (SELECT COALESCE(SUM(importe_centimos), 0) FROM public.lineas_recibo WHERE recibo_id = v_recibo)
        WHERE id = v_recibo;
      v_count := v_count + 1;
    END IF;
   EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err_estado = RETURNED_SQLSTATE, v_err_texto = MESSAGE_TEXT;
    INSERT INTO public.recibos_no_generados (centro_id, anio, mes, familia_id, nino_id, nino_nombre, codigo, motivo)
      SELECT p_centro_id, p_anio, p_mes, r_fam.familia_id, x.nino_id, x.nombre, v_err_estado, v_err_texto
        FROM privado.ninos_del_centro(p_centro_id) x
       WHERE x.familia_id = r_fam.familia_id
         AND privado.matricula_en_el_mes(x.nino_id, p_centro_id, v_first, v_last);
   END;
  END LOOP;

  -- R-2 · BARRIDO FINAL. El bucle solo visita familias CON hijos activos. Antes, el
  -- borrador de una familia que se quedaba sin ninguno desaparecía en el DELETE del
  -- reset; ahora sobrevive, así que hay que (1) refrescar su total, que quedó obsoleto
  -- al vaciarle las líneas automáticas, y (2) borrarlo si se quedó SIN NINGUNA línea.
  -- Si conserva líneas manuales se respeta y se queda, con su total recalculado.
  UPDATE public.recibos r
     SET total_centimos = COALESCE(
           (SELECT SUM(l.importe_centimos) FROM public.lineas_recibo l WHERE l.recibo_id = r.id), 0)
   WHERE r.centro_id = p_centro_id AND r.anio = p_anio AND r.mes = p_mes
     AND NOT r.es_esporadico AND r.devuelto_de_recibo_id IS NULL
     AND r.deleted_at IS NULL AND r.estado = 'borrador';

  DELETE FROM public.recibos r
   WHERE r.centro_id = p_centro_id AND r.anio = p_anio AND r.mes = p_mes
     AND NOT r.es_esporadico AND r.devuelto_de_recibo_id IS NULL
     AND r.deleted_at IS NULL AND r.estado = 'borrador'
     AND NOT EXISTS (SELECT 1 FROM public.lineas_recibo l WHERE l.recibo_id = r.id);

  RETURN v_count;
END $function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NULLIF(NEW.raw_user_meta_data->>'idioma_preferido', '') IS NULL THEN
    RAISE EXCEPTION 'la cuenta nace sin idioma: quien la crea lo manda en los metadatos (idioma_preferido)'
      USING ERRCODE = 'not_null_violation', HINT = 'sin_idioma';
  END IF;
  INSERT INTO public.usuarios (id, nombre_completo, idioma_preferido)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nombre_completo', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'idioma_preferido'
  );
  RETURN NEW;
END;
$function$;

-- ============================================================================ guarda posterior
DO $guarda_posterior$
DECLARE v_n integer;
BEGIN
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.crear_recibo_esporadico(uuid,uuid,uuid,integer,integer,text,text,jsonb)')) IS DISTINCT FROM '73060bb00a1835af674d4e3860470590' THEN
    RAISE EXCEPTION 'crear_recibo_esporadico no es la escrita: %', (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.crear_recibo_esporadico(uuid,uuid,uuid,integer,integer,text,text,jsonb)'));
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.resolver_devolucion(uuid,text,date,text)')) IS DISTINCT FROM 'fe93b93a8b0b021386bb96b7d73dc663' THEN
    RAISE EXCEPTION 'resolver_devolucion no es la escrita: %', (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.resolver_devolucion(uuid,text,date,text)'));
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.generar_recibos_mes(uuid,integer,integer)')) IS DISTINCT FROM '0f7b4899a5c5b97304723dcbd5212a59' THEN
    RAISE EXCEPTION 'generar_recibos_mes no es la escrita: %', (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.generar_recibos_mes(uuid,integer,integer)'));
  END IF;
  IF (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.handle_new_user()')) IS DISTINCT FROM '1d5df50b7a162a65c4b335eb7b10ace8' THEN
    RAISE EXCEPTION 'handle_new_user no es la escrita: %', (SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')) FROM pg_proc p WHERE p.oid = to_regprocedure('public.handle_new_user()'));
  END IF;
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND (table_name, column_name) IN (('lineas_recibo','origen'),('matriculas','estado'),('usuarios','idioma_preferido'),('acuses_alta','metodo')) AND column_default IS NOT NULL;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'guarda posterior: quedan % de los 4 DEFAULT', v_n;
  END IF;
  SELECT count(*) INTO v_n
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace,
         LATERAL regexp_matches(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'),
                                'insert\s+into\s+(public\.)?lineas_recibo\s*\(([^)]*)\)', 'gi') m
   WHERE n.nspname IN ('public', 'privado') AND m[2] !~ 'origen';
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'guarda posterior: % inserts en lineas_recibo sin origen en las funciones', v_n;
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid = 'public.avisos_plataforma'::regclass AND conname = 'avisos_plataforma_tipo_check')
     !~ 'cuenta_auth_sin_borrar' THEN
    RAISE EXCEPTION 'guarda posterior: el CHECK de avisos_plataforma.tipo no tiene cuenta_auth_sin_borrar';
  END IF;
END
$guarda_posterior$;
