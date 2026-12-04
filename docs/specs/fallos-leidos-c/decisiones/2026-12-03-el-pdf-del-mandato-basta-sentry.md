# 2026-12-03 · El PDF huérfano del mandato: basta Sentry, y el fallo del barrido va al PR 2

Decisión de Jose, literal:

«1 · Sí a la marca basta-sentry: en el sitio 185, con el motivo medido, y el fallo del barrido
al PR 2. El cron borra de verdad —33 pasadas en modo purgado— así que el PDF huérfano se
recoge; lo que no se ve es cuándo el barrido falla, y ésa es la pieza del PR 2.»

La medida en que se apoya (producción, solo lectura, control de escritura 25006, 2026-12-03): `retencion_pasadas`
tiene 33 filas, todas `purgado`, del 2026-11-01 al 2026-12-03; la última dice para los mandatos
`dryRun: false, huérfanos 0, borrados 0, fallidos 0`. La línea de `docs/follow-ups.md` que decía que la variable no
estaba en Vercel es una medida del 2026-10-30 y ya no vale (no se toca follow-ups, por orden de Jose).

## Hecho

`src/features/alta/lib/mandato-v3-servidor.ts`: la marca `// basta-sentry:` con el motivo y la medida, encima del
`if (errBorrar)`; `src/test/guards/marcas-de-sentry.test.ts` la cuenta (10 `aviso:` y 15 `basta-sentry:`). El fallo
del propio barrido (`barrerMandatosHuerfanos`) queda para el PR 2, con los avisos de plataforma.
