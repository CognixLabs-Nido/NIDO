# 2026-12-20 · El digest distinto por lectura se mide en el simulacro de Sentry

«Lo del digest por lectura lo tienes leído, no medido, y es la clase de detalle que decide si un error llega a
Sentry o no. Ahora tienes el simulacro para medirlo: una petición con dos LecturaFallida seguidas, y comprobar
que llegan las dos y no solo la primera. Control negativo con el digest fijo: tiene que llegar una.

No hace falta ahora mismo: que vaya con el PR del cartel, antes de darlo por listo.»

Lo que obliga:

- Una sonda del simulacro (`scripts/ci/sentry-sondas/`) con una petición que lanza dos `LecturaFallida`
  distintas, y una afirmación en el check «Sentry — …» de que al receptor llegan las DOS.
- Control negativo: con un `digest` fijo, llega una. Se corre en `mut/cartel-digest`.
- Va en el PR del cartel, antes de darlo por listo.
