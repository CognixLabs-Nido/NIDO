# 2026-12-20 · El lock se regenera siempre con npm 11.21.3, el de la CI

Decisión del responsable, literal:

> «Sí al lock: cambia el package-lock.json del #590 por el que genera npm 11.21.3, la misma versión que corre la
> CI, y regenéralo siempre con esa. 44 entradas de diferencia por la versión de npm es ruido que tapa un cambio
> real el día que lo haya.»

## Lo que obliga

- En el #590, el `package-lock.json` subido es el que genera npm 11.21.3 desde el lock de main con la misma
  orden de la subida a 11.28.0.
- Toda regeneración del lock, a partir de hoy, con npm 11.21.3 (`npx npm@11.21.3 … --package-lock-only`), no
  con el npm local.

## Sustituida en parte

El #590 se mergeó (2026-12-20 20:02:40Z) con el lock de npm 10 antes de cambiarlo. El lock de npm 11.21.3 va en
el PR del simulacro: `2026-12-20-el-lock-de-79af496a-y-devengines-van-en-el-pr-del-simulacro.md`. Lo de
regenerar siempre con npm 11.21.3 sigue en vigor.
