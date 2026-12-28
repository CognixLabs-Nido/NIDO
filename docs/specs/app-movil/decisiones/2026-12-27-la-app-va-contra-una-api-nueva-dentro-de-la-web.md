# 2026-12-27 · La app móvil va contra una API nueva dentro de la web, no directa a Supabase

- **Fecha:** 2026-12-27
- **Quién decide:** el responsable.

Literal:

> «1 · La app va contra una API nueva dentro de la web, como recomiendas. El argumento es el que das: 81
> ficheros con la clave de servicio, 272 acciones y todos los guards mirando solo src/. Ir directo a Supabase
> sería escribir otra vez esa lógica fuera de toda vigilancia, y acabaríamos con dos verdades distintas sobre
> quién ve qué. Con la API, lo que ya está medido sigue siendo lo que corre.»

## Lo que obliga

- La app no lee ni escribe tablas ni llama RPC de Supabase: pide a `src/app/api/app/v1/…`, que llama a las
  mismas lecturas y acciones de `src/` que usa la web.
- La API identifica con el token de Supabase en la cabecera y el centro en otra cabecera; la RLS sigue
  autorizando cada fila.
- La clave de servicio no va nunca en la app.
