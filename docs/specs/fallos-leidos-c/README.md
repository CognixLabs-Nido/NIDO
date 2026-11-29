# C · las decisiones, una por fichero

Desde el 2026-11-28, cada decisión del responsable de este censo vive en **su propio fichero**, en
`decisiones/`. Dos PRs que trabajan cosas distintas crean ficheros distintos y no chocan; un PR en
conflicto no tiene CI, y eso es lo que costó el #549 (tres días sin CI) y el #556.

## La regla

- **Una decisión, un fichero nuevo**, en el mismo turno en que llega:
  `decisiones/AAAA-MM-DD-<tema>.md`. Empieza por `# AAAA-MM-DD · <título>` (la misma fecha que el
  nombre), y debajo la decisión **literal**, entre «».
- **Lo que se hizo por esa decisión va en su mismo fichero**, en `## Hecho`, debajo. No hay lista de
  «Hecho» compartida: era el otro sitio donde chocábamos.
- **No hay índice commiteado**: sería el siguiente fichero que todos tocan. El índice es la carpeta, por
  fecha. Para leerlo como lista: `node scripts/decisiones.mjs`.
- **`orden.md`**, el orden de trabajo, solo cambia cuando el responsable reordena. Si dos PRs chocan
  ahí, de verdad tocan lo mismo.
- Dos PRs que trabajan **la misma** decisión seguirán chocando en su fichero. Ese choque es real: tocan
  lo mismo.

## El fichero congelado: `../fallos-leidos-c.md`

Guarda las decisiones hasta el 2026-11-28 y su «Hecho». No se ha partido: mover texto literal entre mil
líneas arriesga alterarlo, y lo citan código, tests, ADRs y docs.

Lo vigila `src/test/guards/spec-congelada.test.ts`, que fija su md5. En palabras del responsable
(2026-11-28): **el guard no es un «no se toca nunca»: es un «no se toca sin que se vea».** Si una
decisión del fichero congelado hay que tacharla o corregirla (la norma 12 de `CLAUDE.md`: revocar es
barrer en el mismo PR todo lo que la afirma), el PR cambia el texto **y el md5 fijado en el mismo
commit**, y el responsable lo ve en el diff. Lo que el guard impide es que crezca por abajo con
decisiones nuevas, que es lo que nos estaba costando los conflictos.
