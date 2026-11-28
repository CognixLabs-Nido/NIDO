-- Censo C, grupo 1, #549 (decisiones de Jose del 2026-11-25 y del 2026-11-26, docs/specs/fallos-leidos-c.md):
-- el barrido de huérfanos de los 8 buckets de adjuntos.
--
-- Las subidas que sustituyen un fichero borran el anterior con `.catch(() => undefined)`: si ese borrado
-- falla, el anterior se queda en el bucket y ninguna fila lo nombra. «Ahí el fallo solo deja un fichero
-- viejo de más, que es lo que recoge el barrido.» Mismo patrón que el del mandato y el del blog.
--
--   · `adjuntos_huerfanos()`: por cada objeto de los 8 buckets, de más de un día (para no coger una subida
--     en curso), si NINGUNA fila lo nombra. Lo que nombra cada bucket:
--       ninos-fotos            ninos.foto_url y su miniatura
--       usuarios-fotos         usuarios.foto_url y su miniatura
--       libro-familia          ninos.libro_familia_path
--       sip-ninos              ninos.sip_documento_path
--       dni-tutores            familia_tutores.dni_documento_path (también las borradas en blando: las
--                              conserva la retención fiscal)
--       justificantes-gestion  gastos_gestion.justificante_path
--       documentos-centro      documentos_centro_versiones.ruta
--       recogida-adjuntos      firmas_autorizacion.datos->'adjuntos'[*] de ese bucket, y su miniatura
--     y, en los cuatro de documentos del alta, el `payload->>'path'` de un cambio pendiente sin decidir
--     (la cola de validación). Las filas se miran todas, sin filtro de centro ni de estado: ante la duda,
--     el fichero se queda. `catalogo-buckets` / `adjuntos-huerfanos.rls.test.ts` comprueban en la CI que
--     ninguna columna con forma de ruta de esos buckets se queda fuera.
--   · `retencion_pasadas` pasa de quince claves a dieciséis (`adjuntosHuerfanos`), NOT VALID como antes.
--
-- Quién avisa y quién cuenta lo decide la app (`adjuntos-huerfanos.ts`), no la base.

-- ---------------------------------------------------------------------------------------------
DO $previa$
DECLARE
  b text;
BEGIN
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conname = 'retencion_pasadas_recuentos_check'
         AND conrelid = 'public.retencion_pasadas'::regclass)
     IS DISTINCT FROM 'CHECK (((jsonb_typeof(recuentos) = ''object''::text) AND (recuentos ?& ARRAY[''olvido''::text, ''retencion''::text, ''lecturasFichaMedica''::text, ''auditLog''::text, ''exportLog''::text, ''listaEspera''::text, ''operativa''::text, ''expediente''::text, ''firmas''::text, ''cuentas''::text, ''fiscal''::text, ''cuentasOlvidadas''::text, ''ficherosRemesa''::text, ''mandatosHuerfanos''::text, ''fotosBlogHuerfanas''::text]))) NOT VALID' THEN
    RAISE EXCEPTION 'barrido de adjuntos: el CHECK de retencion_pasadas no es el de quince claves';
  END IF;
  IF to_regprocedure('public.adjuntos_huerfanos()') IS NOT NULL THEN
    RAISE EXCEPTION 'barrido de adjuntos: adjuntos_huerfanos ya existe';
  END IF;
  FOREACH b IN ARRAY ARRAY['ninos-fotos', 'usuarios-fotos', 'libro-familia', 'sip-ninos', 'dni-tutores',
                           'justificantes-gestion', 'documentos-centro', 'recogida-adjuntos'] LOOP
    IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = b) THEN
      RAISE EXCEPTION 'barrido de adjuntos: no existe el bucket %', b;
    END IF;
  END LOOP;
END
$previa$;

-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION public.adjuntos_huerfanos()
RETURNS TABLE(bucket text, ruta text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH nombradas(bucket, ruta) AS (
    SELECT 'ninos-fotos', n.foto_url FROM public.ninos n
    UNION ALL SELECT 'ninos-fotos', regexp_replace(n.foto_url, '\.jpg$', '_thumb.jpg') FROM public.ninos n
    UNION ALL SELECT 'usuarios-fotos', u.foto_url FROM public.usuarios u
    UNION ALL SELECT 'usuarios-fotos', regexp_replace(u.foto_url, '\.jpg$', '_thumb.jpg') FROM public.usuarios u
    UNION ALL SELECT 'libro-familia', n.libro_familia_path FROM public.ninos n
    UNION ALL SELECT 'sip-ninos', n.sip_documento_path FROM public.ninos n
    UNION ALL SELECT 'dni-tutores', ft.dni_documento_path FROM public.familia_tutores ft
    UNION ALL SELECT 'justificantes-gestion', g.justificante_path FROM public.gastos_gestion g
    UNION ALL SELECT 'documentos-centro', v.ruta FROM public.documentos_centro_versiones v
    UNION ALL SELECT 'recogida-adjuntos', r.ruta
      FROM public.firmas_autorizacion f
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(f.datos->'adjuntos') = 'array' THEN f.datos->'adjuntos' ELSE '[]'::jsonb END) a
      CROSS JOIN LATERAL (VALUES (a->>'path'), (regexp_replace(a->>'path', '\.jpg$', '_thumb.jpg'))) r(ruta)
     WHERE a->>'bucket' = 'recogida-adjuntos'
    UNION ALL SELECT b.bucket, c.payload->>'path'
      FROM public.cambios_pendientes c
      CROSS JOIN (VALUES ('libro-familia'), ('sip-ninos'), ('dni-tutores'), ('justificantes-gestion')) b(bucket)
     WHERE c.estado = 'pendiente' AND jsonb_typeof(c.payload) = 'object'
  )
  SELECT o.bucket_id, o.name FROM storage.objects o
   WHERE o.bucket_id IN ('ninos-fotos', 'usuarios-fotos', 'libro-familia', 'sip-ninos', 'dni-tutores',
                         'justificantes-gestion', 'documentos-centro', 'recogida-adjuntos')
     AND o.created_at < now() - interval '1 day'
     AND NOT EXISTS (SELECT 1 FROM nombradas x WHERE x.bucket = o.bucket_id AND x.ruta = o.name);
$function$;
REVOKE ALL ON FUNCTION public.adjuntos_huerfanos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjuntos_huerfanos() TO service_role;
COMMENT ON FUNCTION public.adjuntos_huerfanos() IS
  'Los objetos de los 8 buckets de adjuntos que ninguna fila nombra, de más de un día: los cuenta, avisa '
  'y los borra el cron de retención (barrerAdjuntosHuerfanos). Censo C, decisiones del 2026-11-25 y 26.';

ALTER TABLE public.retencion_pasadas DROP CONSTRAINT retencion_pasadas_recuentos_check;
ALTER TABLE public.retencion_pasadas ADD CONSTRAINT retencion_pasadas_recuentos_check
  CHECK (jsonb_typeof(recuentos) = 'object'
         AND recuentos ?& ARRAY['olvido', 'retencion', 'lecturasFichaMedica',
                                'auditLog', 'exportLog', 'listaEspera', 'operativa',
                                'expediente', 'firmas', 'cuentas', 'fiscal',
                                'cuentasOlvidadas', 'ficherosRemesa', 'mandatosHuerfanos',
                                'fotosBlogHuerfanas', 'adjuntosHuerfanos'])
  NOT VALID;

-- ---------------------------------------------------------------------------------------------
DO $posterior$
BEGIN
  IF to_regprocedure('public.adjuntos_huerfanos()') IS NULL THEN
    RAISE EXCEPTION 'barrido de adjuntos: falta adjuntos_huerfanos';
  END IF;
  IF has_function_privilege('anon', 'public.adjuntos_huerfanos()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.adjuntos_huerfanos()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.adjuntos_huerfanos()', 'EXECUTE') THEN
    RAISE EXCEPTION 'barrido de adjuntos: adjuntos_huerfanos no es solo del servicio';
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conname = 'retencion_pasadas_recuentos_check'
         AND conrelid = 'public.retencion_pasadas'::regclass) NOT LIKE '%''adjuntosHuerfanos''::text]))) NOT VALID' THEN
    RAISE EXCEPTION 'barrido de adjuntos: el CHECK no lleva la decimosexta clave';
  END IF;
END
$posterior$;
