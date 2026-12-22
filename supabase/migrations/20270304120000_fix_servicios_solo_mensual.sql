-- =============================================================================
-- Servicios del alta: solo «No» o «Todos los meses» (2026-12-22).
-- Decisión: docs/specs/fallos-leidos-c/decisiones/2026-12-22-servicios-solo-se-contratan-todos-los-meses.md
-- (la regla de Jose: un servicio se contrata o no; si un día el niño se queda, se pasa lista y se cobra
-- suelto. Vale para comedor, matinera y vespertina).
--
-- Medido (producción, solo lectura, 2026-12-22): «días sueltos» no contrataba nada. validar_alta y
-- aplicar_peticion_servicios solo ponen la mensual; el motor de recibos no lee la petición; el día
-- suelto lo cobra el parte a quien no tiene la mensual, conteste lo que conteste. 0 filas
-- `dias_sueltos` en peticion_servicio y 0 en cambios_pendientes.
--
-- Aquí:
--   1. La respuesta solo admite `no` y `mensual` (la tabla y privado.respuestas_servicio). Un servicio
--      se puede contestar si tiene un mensual ofrecido.
--   2. El cierre exige contestar solo los servicios con mensual (privado.servicios_sin_contestar).
--   3. NO se tocan: privado.servicios_ofrecidos ni public.servicios_alta (siguen dando el diario con
--      su precio: la pantalla lo enseña en el aviso), validar_alta, el parte ni el motor. El cobro del
--      día suelto sigue igual.
--
-- La guarda vuelve a contar las filas `dias_sueltos` y para si hay alguna: no hay nada que convertir.
-- ORDEN: aplicar DESPUÉS del despliegue de la app de este PR (la de antes aún ofrece «Días sueltos» y
-- la base se lo rechazaría a la familia). Sin COMMIT ni BEGIN: el SQL Editor la envuelve en su
-- transacción. Tras aplicar: registrar en supabase_migrations.schema_migrations.
-- =============================================================================

-- ─────────────────────────────────────────────────────────────── guarda previa
DO $guarda$
BEGIN
  IF to_regclass('public.peticion_servicio') IS NULL THEN
    RAISE EXCEPTION 'falta public.peticion_servicio (20270122120000)';
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid = 'public.peticion_servicio'::regclass AND conname = 'peticion_servicio_respuesta_check')
     IS DISTINCT FROM 'CHECK ((respuesta = ANY (ARRAY[''no''::text, ''mensual''::text, ''dias_sueltos''::text])))' THEN
    RAISE EXCEPTION 'peticion_servicio_respuesta_check no es la leída en producción el 2026-12-22';
  END IF;
  IF EXISTS (SELECT 1 FROM public.peticion_servicio WHERE respuesta NOT IN ('no', 'mensual')) THEN
    RAISE EXCEPTION 'hay % filas de peticion_servicio que no son no ni mensual: no se aplica',
      (SELECT count(*) FROM public.peticion_servicio WHERE respuesta NOT IN ('no', 'mensual'));
  END IF;
  IF EXISTS (SELECT 1 FROM public.cambios_pendientes WHERE payload::text LIKE '%dias_sueltos%') THEN
    RAISE EXCEPTION 'hay cambios en la cola con días sueltos: no se aplica';
  END IF;
  -- Las dos que se reescriben, con el cuerpo leído en producción (md5 de la lógica normalizada).
  IF md5(btrim(regexp_replace(regexp_replace(replace((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('privado.respuestas_servicio(uuid,jsonb)')), chr(13), ''), '--[^' || chr(10) || ']*', '', 'g'), '[[:space:]]+', ' ', 'g')))
     IS DISTINCT FROM '5466b5db1a355943d20a515519123b59' THEN
    RAISE EXCEPTION 'privado.respuestas_servicio(uuid,jsonb) no es la leída en producción el 2026-12-22';
  END IF;
  IF md5(btrim(regexp_replace(regexp_replace(replace((SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('privado.servicios_sin_contestar(uuid)')), chr(13), ''), '--[^' || chr(10) || ']*', '', 'g'), '[[:space:]]+', ' ', 'g')))
     IS DISTINCT FROM 'd5a7c13b8aec30bcfa8e2cf952716903' THEN
    RAISE EXCEPTION 'privado.servicios_sin_contestar(uuid) no es la leída en producción el 2026-12-22';
  END IF;
END
$guarda$;

-- ─────────────────────────────────────────────────────────────── 1. la tabla
ALTER TABLE public.peticion_servicio DROP CONSTRAINT peticion_servicio_respuesta_check;
ALTER TABLE public.peticion_servicio
  ADD CONSTRAINT peticion_servicio_respuesta_check CHECK (respuesta IN ('no', 'mensual'));

COMMENT ON TABLE public.peticion_servicio IS
  'Lo que la familia pide en el alta para cada servicio que el centro tiene en Cuotas con un concepto '
  'mensual (fase 8b, 20270122120000; solo no o todos los meses desde 20270304120000): no, o todos los '
  'meses (un concepto mensual). Es una PETICIÓN: no es una asignación y no cobra nada. Dirección la ve '
  'al validar, la puede corregir, y validar aplica las mensuales (desde el día 1 del mes siguiente al '
  'de la incorporación). Después del alta, los cambios van por la cola (cambios_pendientes, entidad '
  'peticion_servicios). Solo se escribe por funciones: guardar_peticion_servicios y '
  'aplicar_peticion_servicios.';
COMMENT ON COLUMN public.peticion_servicio.respuesta IS
  'no | mensual. Un servicio no se contrata por días sueltos: si el niño se queda un día a un servicio '
  'que no tiene todos los meses, se pasa lista y se cobra ese día por el parte (Jose, 2026-12-22).';

-- ─────────────────────────────────────────────────────────────── 2. las respuestas
-- Reescrita desde su definición viva (2026-12-22), con dos cambios: la respuesta es `no` o `mensual`,
-- y el servicio contestado tiene que tener un mensual ofrecido.
CREATE OR REPLACE FUNCTION privado.respuestas_servicio(p_nino_id uuid, p_respuestas jsonb)
 RETURNS TABLE(servicio public.servicio_diario, respuesta text, concepto_id uuid)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  e jsonb;
BEGIN
  IF p_respuestas IS NULL OR jsonb_typeof(p_respuestas) <> 'array'
     OR jsonb_array_length(p_respuestas) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'petición de servicios: lista vacía o no válida' USING ERRCODE = '22023';
  END IF;
  FOR e IN SELECT x FROM jsonb_array_elements(p_respuestas) x LOOP
    IF jsonb_typeof(e) <> 'object'
       OR (e ->> 'servicio') IS NULL
       OR (e ->> 'servicio') NOT IN (SELECT unnest(enum_range(NULL::public.servicio_diario))::text)
       OR (e ->> 'respuesta') IS NULL OR (e ->> 'respuesta') NOT IN ('no', 'mensual')
       OR ((e ->> 'respuesta') = 'no') <> (jsonb_typeof(e -> 'concepto_id') IS DISTINCT FROM 'string')
       OR ((e ->> 'concepto_id') IS NOT NULL
           AND (e ->> 'concepto_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
      RAISE EXCEPTION 'petición de servicios: respuesta mal formada' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT x ->> 'servicio') FROM jsonb_array_elements(p_respuestas) x)
     <> jsonb_array_length(p_respuestas) THEN
    RAISE EXCEPTION 'petición de servicios: servicios repetidos' USING ERRCODE = '22023';
  END IF;

  -- El servicio tiene un mensual ofrecido, y el concepto pedido es uno de sus mensuales.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_respuestas) x
     WHERE NOT EXISTS (SELECT 1 FROM privado.servicios_ofrecidos(p_nino_id) o
                        WHERE o.servicio::text = x ->> 'servicio' AND o.tipo_concepto = 'mensual')
        OR ((x ->> 'respuesta') <> 'no' AND NOT EXISTS (
              SELECT 1 FROM privado.servicios_ofrecidos(p_nino_id) o
               WHERE o.servicio::text = x ->> 'servicio'
                 AND o.concepto_id = (x ->> 'concepto_id')::uuid
                 AND o.tipo_concepto = 'mensual'))) THEN
    RAISE EXCEPTION 'petición de servicios: una opción que el centro no ofrece'
      USING ERRCODE = '22023', HINT = 'opcion_no_ofrecida';
  END IF;

  RETURN QUERY
  SELECT (x ->> 'servicio')::public.servicio_diario, x ->> 'respuesta', (x ->> 'concepto_id')::uuid
    FROM jsonb_array_elements(p_respuestas) x;
END $function$;
REVOKE ALL ON FUNCTION privado.respuestas_servicio(uuid, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- ─────────────────────────────────────────────────────────────── 3. lo que exige el cierre
-- Reescrita desde su definición viva (2026-12-22), con un cambio: solo los servicios con mensual.
CREATE OR REPLACE FUNCTION privado.servicios_sin_contestar(p_nino_id uuid)
 RETURNS public.servicio_diario[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(array_agg(DISTINCT o.servicio ORDER BY o.servicio), '{}')
    FROM privado.servicios_ofrecidos(p_nino_id) o
   WHERE o.tipo_concepto = 'mensual'
     AND NOT EXISTS (SELECT 1 FROM public.peticion_servicio p
                      WHERE p.nino_id = p_nino_id AND p.servicio = o.servicio)
$function$;
REVOKE ALL ON FUNCTION privado.servicios_sin_contestar(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ─────────────────────────────────────────────────────────────── guarda posterior
DO $posterior$
BEGIN
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid = 'public.peticion_servicio'::regclass AND conname = 'peticion_servicio_respuesta_check')
     IS DISTINCT FROM 'CHECK ((respuesta = ANY (ARRAY[''no''::text, ''mensual''::text])))' THEN
    RAISE EXCEPTION 'la restricción de la respuesta no quedó en no | mensual';
  END IF;
  IF position('dias_sueltos' IN (SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('privado.respuestas_servicio(uuid,jsonb)'))) > 0 THEN
    RAISE EXCEPTION 'privado.respuestas_servicio sigue admitiendo días sueltos';
  END IF;
  IF position('tipo_concepto = ''mensual''' IN (SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('privado.servicios_sin_contestar(uuid)'))) = 0 THEN
    RAISE EXCEPTION 'privado.servicios_sin_contestar no se quedó en los mensuales';
  END IF;
END
$posterior$;
