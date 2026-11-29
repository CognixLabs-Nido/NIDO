# 2026-11-29 · listo.sh exige que cada check verde haya corrido tests

## Decisión (literal)

«2 · Esto es un hueco de listo.sh y es nuestro propio censo: dices que el paso que falló va
ANTES de los tests, así que los tests del shard 1 no corrieron; están sin medir, no rojos.
Ya nos ha engañado dos veces un shard que murió antes de llegar a un test y lo leímos como
verde. listo.sh mira si los checks están verdes, pero NO comprueba que hayan ejecutado
nada. Un shard verde con cero tests ejecutados lo daría por bueno.

Quiero que no pueda: cada check que corre tests tiene que reportar cuántos ejecutó, y
listo.sh exige un número mayor que cero y coherente con lo que ese shard mide. Si no puede
leer el recuento, exit 2: no verificado, nunca LISTO. Control negativo: un shard que
termina en verde sin haber corrido ningún test tiene que dar NO LISTO.

Eso va antes que el #557. Si el rerun del shard pasa mientras lo haces, me lo dices y ya
está, pero el instrumento lo quiero.»

## Hecho

- `scripts/listo.py`, paso 7. Cada check de los workflows de pull_request está clasificado: corre tests (los 3
  shards, con `rls-shard-N`; «Typecheck, Lint, Test», con `unit-tests`) o no, con su motivo (los dos escáneres,
  el agregado de los shards, el vigía y el aviso). Uno sin clasificar: NO VERIFICADO.
- De cada check verde que corre tests se lee el informe de vitest de su misma ejecución y del intento que está en
  verde (creado entre su inicio y su fin: un artefacto de un intento anterior no cuenta). Se exige: más de cero
  tests; ninguno fallido y el recuento cuadrando; cada fichero con al menos un test pasado; solo ficheros de su
  proyecto. Y por proyecto: los shards juntos corren exactamente los ficheros de `rls` de la cabeza, sin repetir;
  el unit, exactamente los de `unit`.
- Sin informe, ilegible o sin la forma de vitest: «NO VERIFICADO», exit 2, nunca LISTO.
- `ci-pr.yml`: el paso de unit escribe `unit-tests.json` y lo sube (también si falla).
- `src/test/guards/listo-recuento.test.ts`: los globs de `listo.py` son los de `vitest.config.ts`, los
  workflows escriben y suben el informe con el nombre que busca, cada job está clasificado (`--censo`) y el
  autotest de `listo.py` está en verde, con su control.
