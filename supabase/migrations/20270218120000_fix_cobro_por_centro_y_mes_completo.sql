-- =============================================================================
-- El cobro de cada centro es suyo, y el niño que estuvo en el mes paga el mes
-- (docs/specs/fallos-leidos-c/decisiones/2026-11-30-los-centros-no-se-cruzan.md,
--  2026-11-30-la-baja-a-mitad-de-mes-paga-el-mes.md y 2026-12-01-el-cobro-cruzado-y-la-baja-en-un-pr.md).
-- -----------------------------------------------------------------------------
-- generar_recibos_mes se reescribe entera desde su definición viva (la de 20270121120000; guarda de entrada por el
-- md5 normalizado de su cuerpo) con dos cambios, y nada más:
--
--   1. El parte de servicio diario cuenta solo los días del centro que factura (p.centro_id = p_centro_id). Antes
--      contaba los del niño en cualquier centro: el que comió un día en A salía en el recibo de B, al precio de B.
--      Medido en producción (ensayo terminado en RAISE, 2026-12-01): «Comedor B (3 días)» con un día de A.
--   2. Quién entra en la tanda: privado.matricula_en_el_mes(niño, centro, primer día, último día), una sola regla en
--      los seis sitios que antes repetían «matrícula activa sin baja»: el niño incorporado a más tardar el último
--      día del mes con una matrícula de un curso DE ESTE CENTRO que estuvo activa en algún momento del mes (activa
--      sin baja, o dada de baja tras activarse con la baja dentro del mes o después). Mes completo: el prorrateo
--      sigue siendo solo el de la incorporación (20270121120000); a la baja no se prorratea nada, y la Dirección
--      corrige a mano lo que quiera cobrar de menos. Antes, el niño dado de baja antes de emitir la tanda no se
--      facturaba. Va por EXISTS, no por JOIN: con dos matrículas en el mes (un cambio de aula, el paso de curso)
--      el niño sale una vez, y la base del descuento de hermanos no se duplica.
--   3. Cada centro en el que el niño tuvo matrícula en el mes le factura el mes entero (Jose, 2026-12-01,
--      2026-12-01-el-mes-de-cada-centro-es-el-cien-por-cien.md): el que pasa de A a B a mitad de mes lo facturan A y
--      B. Al cambiar de centro el niño cambia de familia (las familias son de un centro) y el trigger de 20270214120000
--      cierra sus cuotas del centro viejo (deleted_at = now()). Por eso:
--        - privado.salidas_de_centro apunta, al cambiar de centro, el centro y la familia que deja y el instante
--          (trigger ninos_apunta_salida_de_centro, en la misma transacción que el cierre: el mismo now()).
--        - privado.ninos_del_centro(centro) da los niños del centro con su familia en él: los de hoy, y los que se
--          fueron, con la familia que tenían (la última salida). La tanda recorre esas familias y esos niños.
--        - Las cuotas y descuentos del niño son los del centro que factura (a.centro_id = p_centro_id): vivas, o las
--          que cerró su última salida de ese centro (deleted_at = privado.cerradas_al_salir(niño, centro)). Una
--          cuota que la Dirección borra a mano lleva otro instante y no vuelve. Lo mismo en la comprobación de «quien
--          tiene la mensual de un servicio no paga sus días» (PR-4), que lleva los filtros del PASE 1.
--      Medido en producción (2026-12-01, solo lectura): 0 niños con matrícula en otro centro, 0 cuotas de otro centro;
--      no hay salidas que reconstruir.
--   4. La línea de A puede nombrar al niño que se fue (decisión del responsable, 2026-12-01,
--      2026-12-01-la-linea-del-centro-viejo-nombra-al-nino-que-se-fue.md). La coherencia de centro de
--      lineas_recibo.nino_id lo admite solo con una salida registrada de ese centro y con la familia del recibo igual a
--      la que dejó allí; lo demás sigue prohibido (23514). Medido: sin esto, la tanda de A entera caía en 23514.
--      El nombre no se lee, se congela: salidas_de_centro guarda el nombre y apellidos al salir, y
--      lineas_recibo.nino_nombre lo copia (trigger lineas_recibo_zy_nombre_congelado) en la línea del niño que ya no
--      es del centro; en las demás queda NULL. La purga RGPD lo borra de salidas_de_centro y de recibos_no_generados
--      (no de las líneas ya emitidas: lo fiscal se conserva, retencion-plazos.md).
--   5. La tanda no se cae entera: cada familia en su bloque. Si una falla, se deshace solo esa, y queda en
--      public.recibos_no_generados un registro por niño del mes (nombre y apellidos, código SQLSTATE y motivo), que la
--      Dirección ve en el panel del mes. Cada tanda borra antes los del mismo centro y mes.
-- =============================================================================

-- Guarda de entrada: la función es la que se leyó, y el nombre nuevo está libre.
DO $guarda$
DECLARE
  v_md5      text;
  v_f        text;
  v_esperado text;
BEGIN
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.generar_recibos_mes(uuid,integer,integer)');
  IF v_md5 IS DISTINCT FROM '0dc9882936688c5d8039450179a76188' THEN
    RAISE EXCEPTION 'generar_recibos_mes no es la que se reescribe: %', coalesce(v_md5, 'falta');
  END IF;
  IF to_regprocedure('privado.matricula_en_el_mes(uuid,uuid,date,date)') IS NOT NULL
     OR to_regprocedure('privado.ninos_del_centro(uuid)') IS NOT NULL
     OR to_regprocedure('privado.cerradas_al_salir(uuid,uuid)') IS NOT NULL
     OR to_regprocedure('privado.ninos_apunta_salida_de_centro()') IS NOT NULL
     OR to_regclass('privado.salidas_de_centro') IS NOT NULL
     OR to_regclass('public.recibos_no_generados') IS NOT NULL
     OR to_regprocedure('privado.lineas_recibo_nombre_congelado()') IS NOT NULL
     OR to_regprocedure('privado.ninos_borra_nombre_congelado()') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.lineas_recibo'::regclass AND attname = 'nino_nombre') THEN
    RAISE EXCEPTION 'algún nombre nuevo del cobro ya existe';
  END IF;
  -- Lo que se lee al facturar la salida: el cierre de las cuotas pone deleted_at = now(), desde un trigger AFTER
  -- UPDATE OF centro_id de ninos, en la misma transacción que el cambio.
  FOR v_md5, v_f, v_esperado IN SELECT
      md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g')), t.f, t.esperado
      FROM (VALUES ('privado.cerrar_asignaciones_de_otro_centro(uuid,uuid)', 'ad8e0b30627f24ebc2639d8f294d6c23'),
                   ('privado.ninos_cierra_asignaciones_de_otro_centro()', '74577ad1f2670337ee917d79bc05e29b'),
                   ('privado.lineas_recibo_centro_coherente()', '85c25bb847b68911490dee839580c636')) AS t(f, esperado)
      LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.f)
  LOOP
    IF v_md5 IS DISTINCT FROM v_esperado THEN
      RAISE EXCEPTION '% no es la leída: %', v_f, coalesce(v_md5, 'falta');
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.ninos'::regclass
                   AND tgname = 'ninos_cierra_asignaciones_de_otro_centro'
                   AND pg_get_triggerdef(oid) LIKE '%AFTER UPDATE OF centro_id ON public.ninos FOR EACH ROW EXECUTE FUNCTION privado.ninos_cierra_asignaciones_de_otro_centro()') THEN
    RAISE EXCEPTION 'el trigger que cierra las cuotas al cambiar de centro no es el leído';
  END IF;
  -- La purga del niño pone deleted_reason = 'purga_rgpd' y el nombre '[borrado]' en el mismo UPDATE: el trigger que
  -- borra el nombre congelado mira las dos.
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.ninos'::regclass AND attname = 'deleted_reason') THEN
    RAISE EXCEPTION 'ninos.deleted_reason no existe';
  END IF;
END
$guarda$;

-- ---- La regla: quién se factura en un mes, en un centro ----
CREATE FUNCTION privado.matricula_en_el_mes(p_nino_id uuid, p_centro_id uuid, p_first date, p_last date)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.ninos n
      JOIN public.matriculas m ON m.nino_id = n.id
      JOIN public.cursos_academicos ca ON ca.id = m.curso_academico_id
     WHERE n.id = p_nino_id
       AND n.fecha_incorporacion <= p_last
       AND ca.centro_id = p_centro_id
       AND m.deleted_at IS NULL
       AND ((m.estado = 'activa' AND m.fecha_baja IS NULL)
            OR (m.estado = 'baja' AND m.activada_at IS NOT NULL AND m.fecha_baja >= p_first)));
$function$;
COMMENT ON FUNCTION privado.matricula_en_el_mes(uuid, uuid, date, date) IS
  'Se factura el mes en el centro: incorporado a más tardar el último día, con una matrícula de un curso de ese centro activa en algún momento del mes. Mes completo, sin prorrateo a la baja (Jose, 2026-11-30). La usa solo generar_recibos_mes.';
REVOKE ALL ON FUNCTION privado.matricula_en_el_mes(uuid, uuid, date, date) FROM PUBLIC, anon, authenticated, service_role;

-- ---- La salida de un centro: la familia que el niño deja allí, y cuándo ----
CREATE TABLE privado.salidas_de_centro (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nino_id    uuid NOT NULL REFERENCES public.ninos(id) ON DELETE CASCADE,
  centro_id  uuid NOT NULL REFERENCES public.centros(id) ON DELETE CASCADE,
  familia_id uuid NOT NULL REFERENCES public.familias(id) ON DELETE CASCADE,
  -- Nombre y apellidos al salir: lo que enseñan las líneas que el centro viejo le emita después.
  nino_nombre text NOT NULL,
  salida_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_salidas_de_centro_centro ON privado.salidas_de_centro (centro_id, nino_id, id);
CREATE INDEX idx_salidas_de_centro_nino ON privado.salidas_de_centro (nino_id);
CREATE INDEX idx_salidas_de_centro_familia ON privado.salidas_de_centro (familia_id);
COMMENT ON TABLE privado.salidas_de_centro IS
  'Al cambiar de centro: el centro y la familia que el niño deja, y el instante (el mismo now() con el que se cierran sus cuotas de allí). La lee solo generar_recibos_mes, para que el centro viejo facture el mes de la salida (Jose, 2026-12-01).';
REVOKE ALL ON TABLE privado.salidas_de_centro FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION privado.ninos_apunta_salida_de_centro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  IF NEW.centro_id IS DISTINCT FROM OLD.centro_id AND OLD.centro_id IS NOT NULL AND OLD.familia_id IS NOT NULL THEN
    INSERT INTO privado.salidas_de_centro (nino_id, centro_id, familia_id, nino_nombre)
      VALUES (OLD.id, OLD.centro_id, OLD.familia_id, btrim(OLD.nombre || ' ' || coalesce(OLD.apellidos, '')));
  END IF;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION privado.ninos_apunta_salida_de_centro() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER ninos_apunta_salida_de_centro
  AFTER UPDATE OF centro_id ON public.ninos
  FOR EACH ROW EXECUTE FUNCTION privado.ninos_apunta_salida_de_centro();

-- ---- Los niños de un centro con su familia en él: los de hoy y los que se fueron (con la familia que dejaron) ----
CREATE FUNCTION privado.ninos_del_centro(p_centro_id uuid)
 RETURNS TABLE(nino_id uuid, familia_id uuid, nombre text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT n.id, n.familia_id, btrim(n.nombre || ' ' || coalesce(n.apellidos, '')) FROM public.ninos n WHERE n.centro_id = p_centro_id
  UNION ALL
  SELECT s.nino_id, s.familia_id, s.nino_nombre
    FROM privado.salidas_de_centro s
    JOIN public.ninos n ON n.id = s.nino_id
   WHERE s.centro_id = p_centro_id
     AND n.centro_id IS DISTINCT FROM p_centro_id
     AND s.id = (SELECT max(s2.id) FROM privado.salidas_de_centro s2
                  WHERE s2.nino_id = s.nino_id AND s2.centro_id = p_centro_id);
$function$;
COMMENT ON FUNCTION privado.ninos_del_centro(uuid) IS
  'Los niños de un centro con su familia en él: los que están, y los que se fueron con la familia que dejaron (su última salida). Quién se factura de ellos lo dice privado.matricula_en_el_mes. La usa solo generar_recibos_mes.';
REVOKE ALL ON FUNCTION privado.ninos_del_centro(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ---- El instante en que el niño dejó el centro (NULL si está en él): sus cuotas de allí se cerraron con él ----
CREATE FUNCTION privado.cerradas_al_salir(p_nino_id uuid, p_centro_id uuid)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT s.salida_at
    FROM privado.salidas_de_centro s
    JOIN public.ninos n ON n.id = s.nino_id
   WHERE s.nino_id = p_nino_id AND s.centro_id = p_centro_id
     AND n.centro_id IS DISTINCT FROM p_centro_id
   ORDER BY s.id DESC
   LIMIT 1;
$function$;
COMMENT ON FUNCTION privado.cerradas_al_salir(uuid, uuid) IS
  'El instante de la última salida del niño de ese centro (NULL si está en él). Las cuotas que se cerraron al salir llevan ese deleted_at, y el centro viejo las factura el mes de la salida. La usa solo generar_recibos_mes.';
REVOKE ALL ON FUNCTION privado.cerradas_al_salir(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ---- La línea del centro viejo: el nombre congelado, la excepción de coherencia, la purga ----
ALTER TABLE public.lineas_recibo ADD COLUMN nino_nombre text;
COMMENT ON COLUMN public.lineas_recibo.nino_nombre IS
  'Nombre y apellidos del niño congelados al salir del centro, en la línea que el centro viejo le emite después (el niño ya es de otro centro y su ficha no se lee). NULL en las demás líneas: su nombre sale de la ficha. Lo escribe solo el trigger lineas_recibo_zy_nombre_congelado.';

CREATE FUNCTION privado.lineas_recibo_nombre_congelado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  -- Lo escribe solo este trigger: lo que traiga la fila se ignora, y una edición que no cambia el niño ni el recibo
  -- conserva el que había (un recibo es un documento histórico).
  IF TG_OP = 'UPDATE' AND NEW.nino_id IS NOT DISTINCT FROM OLD.nino_id AND NEW.recibo_id IS NOT DISTINCT FROM OLD.recibo_id
     AND NEW.centro_id IS NOT DISTINCT FROM OLD.centro_id THEN
    NEW.nino_nombre := OLD.nino_nombre;
    RETURN NEW;
  END IF;
  NEW.nino_nombre := NULL;
  IF NEW.nino_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.ninos n
       WHERE n.id = NEW.nino_id AND n.centro_id IS DISTINCT FROM NEW.centro_id) THEN
    SELECT s.nino_nombre INTO NEW.nino_nombre
      FROM privado.salidas_de_centro s
      JOIN public.recibos r ON r.id = NEW.recibo_id
     WHERE s.nino_id = NEW.nino_id AND s.centro_id = NEW.centro_id AND s.familia_id = r.familia_id
     ORDER BY s.id DESC
     LIMIT 1;
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION privado.lineas_recibo_nombre_congelado() FROM PUBLIC, anon, authenticated, service_role;

-- Después de lineas_recibo_set_centro_id (el centro de la fila ya está puesto) y antes de zz_centro_coherente.
CREATE TRIGGER lineas_recibo_zy_nombre_congelado
  BEFORE INSERT OR UPDATE ON public.lineas_recibo
  FOR EACH ROW EXECUTE FUNCTION privado.lineas_recibo_nombre_congelado();

-- La coherencia de centro de las líneas, reescrita desde su definición viva (guarda de entrada por su md5) con un
-- cambio: la rama de nino_id admite al niño de otro centro que salió de ESTE centro dejando aquí la familia del
-- recibo. Las otras cinco ramas, como estaban.
CREATE OR REPLACE FUNCTION privado.lineas_recibo_centro_coherente()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.arrastre_de_recibo_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.recibos r
     WHERE r.id = NEW.arrastre_de_recibo_id AND r.centro_id IS DISTINCT FROM NEW.centro_id) THEN
    RAISE EXCEPTION 'public.lineas_recibo.arrastre_de_recibo_id no es del centro de la fila' USING ERRCODE = '23514', HINT = 'centro_ajeno';
  END IF;
  IF NEW.beca_tramo_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.beca_comedor_tramo r
     WHERE r.id = NEW.beca_tramo_id AND r.centro_id IS DISTINCT FROM NEW.centro_id) THEN
    RAISE EXCEPTION 'public.lineas_recibo.beca_tramo_id no es del centro de la fila' USING ERRCODE = '23514', HINT = 'centro_ajeno';
  END IF;
  IF NEW.concepto_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.conceptos_cobro r
     WHERE r.id = NEW.concepto_id AND r.centro_id IS DISTINCT FROM NEW.centro_id) THEN
    RAISE EXCEPTION 'public.lineas_recibo.concepto_id no es del centro de la fila' USING ERRCODE = '23514', HINT = 'centro_ajeno';
  END IF;
  -- El niño de otro centro, solo si salió de este dejando aquí la familia del recibo (decisión del 2026-12-01).
  IF NEW.nino_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.ninos r
     WHERE r.id = NEW.nino_id AND r.centro_id IS DISTINCT FROM NEW.centro_id)
     AND NOT EXISTS (SELECT 1 FROM privado.salidas_de_centro s JOIN public.recibos rc ON rc.id = NEW.recibo_id
     WHERE s.nino_id = NEW.nino_id AND s.centro_id = NEW.centro_id AND s.familia_id = rc.familia_id) THEN
    RAISE EXCEPTION 'public.lineas_recibo.nino_id no es del centro de la fila' USING ERRCODE = '23514', HINT = 'centro_ajeno';
  END IF;
  IF NEW.recibo_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.recibos r
     WHERE r.id = NEW.recibo_id AND r.centro_id IS DISTINCT FROM NEW.centro_id) THEN
    RAISE EXCEPTION 'public.lineas_recibo.recibo_id no es del centro de la fila' USING ERRCODE = '23514', HINT = 'centro_ajeno';
  END IF;
  IF NEW.sobrante_de_desborde_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.beca_comedor_desborde r
     WHERE r.id = NEW.sobrante_de_desborde_id AND r.centro_id IS DISTINCT FROM NEW.centro_id) THEN
    RAISE EXCEPTION 'public.lineas_recibo.sobrante_de_desborde_id no es del centro de la fila' USING ERRCODE = '23514', HINT = 'centro_ajeno';
  END IF;
RETURN NEW;
END
$function$;

-- ---- Lo que la tanda no pudo facturar: por niño, con su nombre y el motivo, para la Dirección ----
CREATE TABLE public.recibos_no_generados (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  centro_id   uuid NOT NULL REFERENCES public.centros(id) ON DELETE CASCADE,
  anio        integer NOT NULL,
  mes         integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  -- Sin clave ajena a propósito: el niño puede ser ya de otro centro (el que se fue), y la fila es un aviso que la
  -- tanda siguiente del mismo centro y mes borra y rehace.
  familia_id  uuid NOT NULL,
  nino_id     uuid,
  nino_nombre text NOT NULL,
  codigo      text NOT NULL,
  motivo      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_recibos_no_generados_mes ON public.recibos_no_generados (centro_id, anio, mes);
COMMENT ON TABLE public.recibos_no_generados IS
  'Lo que generar_recibos_mes no pudo facturar: un registro por niño de la familia que falló, con su nombre y apellidos, el código (SQLSTATE) y el motivo. La tanda no se cae entera (decisión del 2026-12-01); la Dirección lo ve en el panel del mes. Cada tanda borra antes los de su centro y mes. Solo la escribe generar_recibos_mes.';
ALTER TABLE public.recibos_no_generados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.recibos_no_generados FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.recibos_no_generados TO authenticated;
CREATE POLICY recibos_no_generados_admin_select ON public.recibos_no_generados
  FOR SELECT TO authenticated USING (public.es_admin(centro_id));

-- La purga RGPD del niño borra su nombre congelado de lo que no es fiscal (las líneas ya emitidas lo conservan).
CREATE FUNCTION privado.ninos_borra_nombre_congelado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  UPDATE privado.salidas_de_centro SET nino_nombre = NEW.nombre WHERE nino_id = NEW.id;
  UPDATE public.recibos_no_generados SET nino_nombre = NEW.nombre WHERE nino_id = NEW.id;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION privado.ninos_borra_nombre_congelado() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER ninos_borra_nombre_congelado
  AFTER UPDATE OF nombre ON public.ninos
  FOR EACH ROW WHEN (NEW.deleted_reason = 'purga_rgpd' AND NEW.nombre IS DISTINCT FROM OLD.nombre)
  EXECUTE FUNCTION privado.ninos_borra_nombre_congelado();

-- ---- El motor ----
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
              (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
              VALUES (v_recibo, r_asig.concepto_id, r_nino.id,
                left(r_asig.nombre || privado.prorrateo_texto(r_nino.fecha_incorporacion, v_first, v_last), 200),
                1, v_imp, v_imp);
          ELSE
          INSERT INTO public.lineas_recibo
            (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
            VALUES (v_recibo, r_asig.concepto_id, r_nino.id,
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
              (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
              VALUES (v_recibo, r_asig.concepto_id, r_nino.id,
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
          (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
          VALUES (v_recibo, r_asig.concepto_id, NULL,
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
              (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
              VALUES (v_recibo, r_desc.concepto_id, r_desc.asig_nino,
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
                (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
                VALUES (v_recibo, r_desc.concepto_id, r_desc.asig_nino,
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
            (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
          SELECT v_recibo, r_desc.concepto_id, x.nino_id,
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
              (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
            SELECT v_recibo, r_desc.concepto_id, x.nino_id,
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
        (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
        VALUES (v_recibo, NULL, NULL, 'Saldo mes anterior', 1, v_saldo, v_saldo);  -- línea familiar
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
        (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos,
         beca_tramo_id)
        VALUES (v_recibo, NULL, r_tramo.nino_id,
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
        (recibo_id, concepto_id, nino_id, descripcion, cantidad, precio_unitario_centimos, importe_centimos)
        VALUES (v_recibo, NULL, NULL,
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

-- Guarda de salida: el cuerpo es el del fichero, la regla está en los seis sitios y la de antes en ninguno, el parte
-- por centro, lo de 20270121120000 sigue (cinco prorrateos, la corrección a mano manda), y la regla cerrada a todos.
DO $post$
DECLARE
  v_src text;
  v_md5 text;
  v_n   int;
  v_f   text;
BEGIN
  SELECT p.prosrc INTO v_src FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.generar_recibos_mes(uuid,integer,integer)');
  v_md5 := md5(regexp_replace(regexp_replace(replace(v_src, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'));
  IF v_md5 IS DISTINCT FROM '9d564bc660bb25255caa5e94405221b1' THEN
    RAISE EXCEPTION 'generar_recibos_mes no es la del fichero: %', v_md5;
  END IF;
  -- Las comprobaciones de texto, sobre el código sin comentarios: un comentario no cuenta como la expresión.
  v_src := regexp_replace(replace(v_src, E'\r', ''), '--[^\n]*', '', 'g');
  v_n := (length(v_src) - length(replace(v_src, 'privado.matricula_en_el_mes(n.id, p_centro_id, v_first, v_last)', '')))
         / length('privado.matricula_en_el_mes(n.id, p_centro_id, v_first, v_last)');
  IF v_n <> 5 OR position('privado.matricula_en_el_mes(x.nino_id, p_centro_id, v_first, v_last)' IN v_src) = 0 THEN
    RAISE EXCEPTION 'la regla del mes no está en los seis sitios (% con n.id)', v_n;
  END IF;
  v_n := (length(v_src) - length(replace(v_src, 'privado.ninos_del_centro(p_centro_id) x WHERE x.familia_id = r_fam.familia_id', '')))
         / length('privado.ninos_del_centro(p_centro_id) x WHERE x.familia_id = r_fam.familia_id');
  IF v_n <> 5 OR position('FROM privado.ninos_del_centro(p_centro_id) x' || E'\n' || '    WHERE privado.matricula_en_el_mes(x.nino_id' IN replace(v_src, E'\r', '')) = 0
     OR position('n.familia_id = r_fam.familia_id' IN v_src) > 0 OR position('n.centro_id = p_centro_id' IN v_src) > 0 THEN
    RAISE EXCEPTION 'la familia del niño en el centro no está en los seis sitios (% de cinco)', v_n;
  END IF;
  IF (length(replace(v_src, E'\r', '')) - length(replace(replace(v_src, E'\r', ''), 'AND (a.deleted_at IS NULL OR a.deleted_at = privado.cerradas_al_salir(a.nino_id, p_centro_id))', '')))
       / length('AND (a.deleted_at IS NULL OR a.deleted_at = privado.cerradas_al_salir(a.nino_id, p_centro_id))') <> 2
     OR position('a.nino_id = r_nino.id AND a.centro_id = p_centro_id' IN v_src) = 0
     OR position('c.deleted_at IS NULL AND a.centro_id = p_centro_id' IN v_src) = 0
     OR position('a2.nino_id = r_nino.id AND a2.centro_id = p_centro_id' || E'\n' || '              AND (a2.deleted_at IS NULL OR a2.deleted_at = privado.cerradas_al_salir(a2.nino_id, p_centro_id))' IN v_src) = 0
     OR position('a2.deleted_at IS NULL AND' IN v_src) > 0 THEN
    RAISE EXCEPTION 'las cuotas y descuentos del niño no se acotan al centro que factura';
  END IF;
  IF position('JOIN public.matriculas' IN v_src) > 0 OR position('m.fecha_baja IS NULL' IN v_src) > 0 THEN
    RAISE EXCEPTION 'queda la regla de antes (matrícula activa sin baja) en el motor';
  END IF;
  IF position('p.centro_id = p_centro_id' IN v_src) = 0 THEN
    RAISE EXCEPTION 'el parte de servicio no se acota al centro';
  END IF;
  v_n := (length(v_src) - length(replace(v_src, 'privado.prorrateo_incorporacion(', ''))) / length('privado.prorrateo_incorporacion(');
  IF v_n <> 5 OR position('h.nino_id IS NOT DISTINCT FROM a.nino_id' IN v_src) = 0 THEN
    RAISE EXCEPTION 'se ha perdido lo de 20270121120000 (prorrateos: %)', v_n;
  END IF;
  FOR v_f IN SELECT unnest(ARRAY['privado.matricula_en_el_mes(uuid,uuid,date,date)', 'privado.ninos_del_centro(uuid)',
                                  'privado.cerradas_al_salir(uuid,uuid)', 'privado.ninos_apunta_salida_de_centro()',
                                  'privado.lineas_recibo_nombre_congelado()', 'privado.ninos_borra_nombre_congelado()',
                                  'privado.lineas_recibo_centro_coherente()'])
  LOOP
    IF has_function_privilege('authenticated', v_f, 'EXECUTE') OR has_function_privilege('anon', v_f, 'EXECUTE')
       OR has_function_privilege('service_role', v_f, 'EXECUTE') THEN
      RAISE EXCEPTION '% está abierta', v_f;
    END IF;
  END LOOP;
  IF has_table_privilege('authenticated', 'privado.salidas_de_centro', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon', 'privado.salidas_de_centro', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('service_role', 'privado.salidas_de_centro', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'privado.salidas_de_centro está abierta';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.ninos'::regclass AND tgname = 'ninos_apunta_salida_de_centro'
                   AND pg_get_triggerdef(oid) LIKE '%AFTER UPDATE OF centro_id ON public.ninos FOR EACH ROW EXECUTE FUNCTION privado.ninos_apunta_salida_de_centro()') THEN
    RAISE EXCEPTION 'falta el trigger que apunta la salida de centro';
  END IF;
  -- La tanda no se cae entera: el bloque por familia y su registro.
  IF position('EXCEPTION WHEN OTHERS THEN' IN v_src) = 0
     OR position('INSERT INTO public.recibos_no_generados' IN v_src) = 0
     OR position('DELETE FROM public.recibos_no_generados WHERE centro_id = p_centro_id AND anio = p_anio AND mes = p_mes' IN v_src) = 0 THEN
    RAISE EXCEPTION 'la tanda no aísla el fallo de cada familia';
  END IF;
  -- La coherencia de las líneas: el cuerpo del fichero, con la excepción de la salida y las seis ramas.
  SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
    INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('privado.lineas_recibo_centro_coherente()');
  IF v_md5 IS DISTINCT FROM '9c254073b480de8569948acd4a3a044e' THEN
    RAISE EXCEPTION 'privado.lineas_recibo_centro_coherente no es la del fichero: %', v_md5;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.lineas_recibo'::regclass AND tgname = 'lineas_recibo_zy_nombre_congelado'
                   AND pg_get_triggerdef(oid) LIKE '%BEFORE INSERT OR UPDATE ON public.lineas_recibo FOR EACH ROW EXECUTE FUNCTION privado.lineas_recibo_nombre_congelado()')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.ninos'::regclass AND tgname = 'ninos_borra_nombre_congelado')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.lineas_recibo'::regclass AND tgname = 'zz_centro_coherente'
                      AND tgfoid = 'privado.lineas_recibo_centro_coherente()'::regprocedure) THEN
    RAISE EXCEPTION 'faltan los triggers del nombre congelado o la coherencia de las líneas no es la de zz_centro_coherente';
  END IF;
  -- El orden de los BEFORE es el alfabético: el nombre se congela después de poner el centro y antes de la coherencia.
  IF NOT ('lineas_recibo_set_centro_id' < 'lineas_recibo_zy_nombre_congelado' AND 'lineas_recibo_zy_nombre_congelado' < 'zz_centro_coherente') THEN
    RAISE EXCEPTION 'el orden de los triggers de lineas_recibo no es el esperado';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.recibos_no_generados'::regclass)
     OR has_table_privilege('authenticated', 'public.recibos_no_generados', 'INSERT,UPDATE,DELETE')
     OR has_table_privilege('anon', 'public.recibos_no_generados', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'public.recibos_no_generados no está cerrada: RLS y solo lectura para la Dirección';
  END IF;
  RAISE NOTICE 'guarda posterior: el cuerpo del fichero, la regla y la familia en el centro en 6 sitios, el parte y las cuotas por centro, la tanda por familia, la línea del niño que se fue, cerradas';
END
$post$;
