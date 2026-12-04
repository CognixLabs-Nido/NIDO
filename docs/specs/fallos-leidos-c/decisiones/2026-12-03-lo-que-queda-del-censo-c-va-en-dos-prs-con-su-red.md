# 2026-12-03 · Lo que queda del censo C va en dos PRs, cada uno con la red que impide que vuelva

Tras el re-censo de niño y dinero sobre el main de hoy (`~/nido-logs/20/censo70/`). Literal:

«Plan: dos PRs, y en cada uno la red que impida que vuelva. Nada de ir sitio por sitio.»

«PR 1 — todo lo que es solo código (28 sitios), sin migración, sin que Jose aplique nada»

«PR 2 — los 6 que llevan migración, en una sola»

«Método igual que siempre en los dos: predicciones antes de mutar, control negativo por
defensa y mutación por cada una. El PR 1 no necesita ensayo contra producción; el PR 2 sí,
con su md5.»

«Empieza por el 1, que no te bloquea en nada, y en paralelo cierra la correspondencia.»

## Hecho

PR 1: rama `fix/c-lo-que-queda-codigo` (sin migración). PR 2: pendiente (los seis con migración, los cuatro que solo resuelve Jose y la forma 7 de la regla encendida).
