-- La agenda en una pantalla por niño y el pase rápido (spec docs/specs/agenda-una-pantalla.md; decisiones del
-- 2026-12-17 y del 2026-12-18 en docs/specs/fallos-leidos-c/decisiones/).
--
-- 1. El sueño pasa a ser CUÁNTO ha dormido: `suenos.cantidad` (nada · poco · media siesta · casi toda · toda) es lo
--    que se marca de un clic. Las horas se pueden seguir guardando si alguien las pone: `hora_inicio` deja de ser
--    obligatoria y `hora_fin` sigue como estaba, con su comprobación de «fin después de inicio». `calidad` y su enum
--    se quitan. Una siesta por día: UNIQUE (agenda_id).
-- 2. La comida: una sola fila por niño y momento, UNIQUE (agenda_id, momento). El mediodía es UNA escala para toda la
--    comida (decisión de Jose del 2026-12-18): se acaban el primero, el segundo y el postre, y con ellos
--    `comidas.tipo_plato`, su índice parcial y su enum. El pase y la pantalla por niño escriben la misma fila; lo
--    mismo ya no se puede apuntar dos veces.
--
-- Guarda: se quita `calidad` y `tipo_plato` solo si no hay ningún dato en ellas. En producción, el 2026-12-18 (solo
-- lectura): `suenos` 0 filas, `comidas` 0 filas. Si al aplicarla hay filas, para y lo dice.
--
-- Ninguna política, función ni GRANT cambia. La aplica el responsable por SQL Editor. Sin BEGIN ni COMMIT. Orden con
-- la app: ANTES del despliegue (la app de antes escribe `calidad` y `tipo_plato`; la nueva, `cantidad` del sueño).

-- ============================================================================ guarda previa
DO $guarda_previa$
BEGIN
  IF to_regtype('public.cantidad_sueno') IS NOT NULL THEN
    RAISE EXCEPTION 'ya aplicada: existe public.cantidad_sueno';
  END IF;
  IF EXISTS (SELECT 1 FROM public.suenos) THEN
    RAISE EXCEPTION 'guarda previa: suenos tiene % filas; no se quita calidad ni se pone cantidad NOT NULL con datos',
      (SELECT count(*) FROM public.suenos);
  END IF;
  IF EXISTS (SELECT 1 FROM public.comidas WHERE tipo_plato IS NOT NULL) THEN
    RAISE EXCEPTION 'guarda previa: comidas tiene % filas con tipo_plato; no se quita con datos',
      (SELECT count(*) FROM public.comidas WHERE tipo_plato IS NOT NULL);
  END IF;
  IF EXISTS (SELECT 1 FROM public.comidas GROUP BY agenda_id, momento HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'guarda previa: hay comidas repetidas por (agenda, momento)';
  END IF;
END
$guarda_previa$;

-- ============================================================================ 1. el sueño
CREATE TYPE public.cantidad_sueno AS ENUM ('nada', 'poco', 'media_siesta', 'casi_toda', 'toda');

-- Sin DEFAULT: lo marca la profesora (forma (d), ADR-0066).
ALTER TABLE public.suenos ADD COLUMN cantidad public.cantidad_sueno NOT NULL;
ALTER TABLE public.suenos ALTER COLUMN hora_inicio DROP NOT NULL;
ALTER TABLE public.suenos DROP COLUMN calidad;
DROP TYPE public.calidad_sueno;
ALTER TABLE public.suenos ADD CONSTRAINT suenos_una_por_dia UNIQUE (agenda_id);
-- El índice por agenda_id lo cubre ya el de la UNIQUE.
DROP INDEX public.suenos_agenda_idx;

-- ============================================================================ 2. la comida
DROP INDEX public.comidas_agenda_momento_tipo_plato_idx;
ALTER TABLE public.comidas DROP COLUMN tipo_plato;
DROP TYPE public.tipo_plato_comida;
ALTER TABLE public.comidas ADD CONSTRAINT comidas_una_por_momento UNIQUE (agenda_id, momento);
DROP INDEX public.comidas_agenda_idx;

-- ============================================================================ guarda final
DO $guarda_final$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'suenos' AND column_name IN ('calidad')) <> 0
     OR (SELECT count(*) FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'comidas' AND column_name IN ('tipo_plato')) <> 0 THEN
    RAISE EXCEPTION 'guarda final: sigue alguna columna quitada';
  END IF;
  IF (SELECT is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'suenos' AND column_name = 'hora_inicio') <> 'YES'
     OR (SELECT is_nullable FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'suenos' AND column_name = 'cantidad') <> 'NO' THEN
    RAISE EXCEPTION 'guarda final: hora_inicio o cantidad no han quedado como se esperaba';
  END IF;
  IF (SELECT count(*) FROM pg_constraint
       WHERE conname IN ('suenos_una_por_dia', 'comidas_una_por_momento') AND contype = 'u') <> 2 THEN
    RAISE EXCEPTION 'guarda final: falta alguna UNIQUE';
  END IF;
END
$guarda_final$;
