-- =============================================================================
-- Los consentimientos no cruzan de centro; el de cuenta (sin niño) lo sigue viendo Dirección
-- (docs/specs/fallos-leidos-c/decisiones/2026-12-01-el-consentimiento-de-cuenta-lo-sigue-viendo-direccion.md,
--  que sustituye el criterio sobre el de cuenta de 2026-11-30-los-consentimientos-no-cruzan-y-el-de-cuenta-lo-ven-
--  la-persona-y-el-superusuario.md; y 2026-11-30-los-centros-no-se-cruzan.md).
-- -----------------------------------------------------------------------------
-- consentimientos_admin_select dejaba a la Dirección de un centro donde la persona tiene rol vivo leer TODOS sus
-- consentimientos, también los del niño de otro centro. Ahora, para quien no es superusuario: los de cuenta (sin
-- niño), que no son de ningún centro, como antes; y los del niño de un centro donde es Dirección y la persona
-- tiene rol vivo. El del niño de otro centro, solo el superusuario. La propia persona sigue por
-- consentimientos_self_select, que no se toca.
-- Es un subconjunto estricto de lo de antes: nadie gana una fila.
-- =============================================================================

-- Guarda de entrada: las funciones que usa y la policy, como se leyeron.
DO $guarda$
DECLARE
  v_md5 text;
  r     record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('public.es_admin(uuid)', 'da96f192cef9402cf0618ea2cbd82902'),
      ('public.is_superadmin()', 'e5b750968737756e992fc03aacc862d6'),
      ('privado.centro_de_nino(uuid)', '7b5b55363325e117e858ab793b227073')) AS t(f, esperado)
  LOOP
    SELECT md5(regexp_replace(regexp_replace(replace(p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'), '\s+', ' ', 'g'))
      INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.f);
    IF v_md5 IS DISTINCT FROM r.esperado THEN
      RAISE EXCEPTION 'consentimientos por centro: % no es la leída: %', r.f, v_md5;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.consentimientos'::regclass
                   AND polname = 'consentimientos_admin_select' AND polcmd = 'r' AND polpermissive
                   AND polroles = ARRAY['authenticated'::regrole]::oid[]
                   -- Comparado con los espacios normalizados: el fichero puede llegar con CRLF.
                   AND regexp_replace(pg_get_expr(polqual, polrelid), '\s+', ' ', 'g')
                       = '(EXISTS ( SELECT 1 FROM roles_usuario ru WHERE ((ru.usuario_id = consentimientos.usuario_id) AND (ru.deleted_at IS NULL) AND es_admin(ru.centro_id))))')
     OR (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.consentimientos'::regclass
           AND polcmd IN ('r', '*') AND polpermissive) <> 2 THEN
    RAISE EXCEPTION 'consentimientos por centro: las policies de lectura de consentimientos no son las leídas';
  END IF;
END
$guarda$;

ALTER POLICY consentimientos_admin_select ON public.consentimientos
  USING (EXISTS (
    SELECT 1
      FROM public.roles_usuario ru
     WHERE ru.usuario_id = consentimientos.usuario_id
       AND ru.deleted_at IS NULL
       AND public.es_admin(ru.centro_id)
       AND (consentimientos.nino_id IS NULL
            OR ru.centro_id = privado.centro_de_nino(consentimientos.nino_id)
            OR public.is_superadmin())
  ));

-- Guarda de salida: la policy es la de este fichero.
DO $guarda$
DECLARE
  v_q text;
BEGIN
  SELECT regexp_replace(pg_get_expr(polqual, polrelid), '\s+', ' ', 'g') INTO v_q FROM pg_policy
   WHERE polrelid = 'public.consentimientos'::regclass AND polname = 'consentimientos_admin_select';
  IF v_q IS DISTINCT FROM '(EXISTS ( SELECT 1 FROM roles_usuario ru WHERE ((ru.usuario_id = consentimientos.usuario_id) AND (ru.deleted_at IS NULL) AND es_admin(ru.centro_id) AND ((consentimientos.nino_id IS NULL) OR (ru.centro_id = privado.centro_de_nino(consentimientos.nino_id)) OR is_superadmin()))))' THEN
    RAISE EXCEPTION 'consentimientos por centro: la policy no quedó como este fichero: %', v_q;
  END IF;
  RAISE NOTICE 'guarda de salida: los consentimientos, por centro';
END
$guarda$;
