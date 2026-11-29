# 2026-11-29 · las imágenes de Supabase de la CI, sin el pull anónimo de public.ecr.aws

## Decisión (literal)

«1 · Ese "Data limit exceeded" bajando postgres-meta de public.ecr.aws ya nos ha costado
vueltas varias veces. Deja de depender de un pull anónimo con límite: cachea la imagen,
tírala del registro de GitHub, o lo que funcione. Mídelo —que el job pase con la caché en
frío y en caliente— y que vaya en su propio PR corto.»

## Hecho

- Del registro de GitHub: `SUPABASE_INTERNAL_IMAGE_REGISTRY: ghcr.io` arriba en `rls-local.yml` y en
  `nocturna.yml` (el `env` del que llama no pasa a un workflow reutilizado: cada uno lleva el suyo). La CLI
  lee el registro de ahí, también `npx supabase gen types`, que es quien baja `postgres-meta`.
- Antes de cambiarlo, medido que las 8 imágenes que baja la CI existen en `ghcr.io/supabase` con la misma
  etiqueta (`gotrue:v2.197.0`, `kong:2.8.1`, `mailpit:v1.31.3`, `postgres:17.11.0.002`,
  `postgres-meta:v0.96.4`, `postgrest:v16.4`, `realtime:v2.140.3`, `storage-api:v1.79.28`): 200 en las ocho, y
  404 con una etiqueta que no existe (control).
- Sin login: las imágenes son públicas, y `nocturna.yml` da solo `contents: read`, que hereda la suite llamada.
- No hay caché que medir en frío y en caliente: cada runner empieza vacío y baja de ghcr.io. Lo que se mide es
  que el job pasa y que nada sale de ECR: el paso «Ninguna imagen de public.ecr.aws» de cada shard (con su
  premisa: la base sí salió de ghcr.io), en dos ejecuciones seguidas.
- `src/test/guards/imagenes-ghcr.test.ts`: todo workflow que levanta la base efímera o genera los tipos declara
  el registro arriba.
