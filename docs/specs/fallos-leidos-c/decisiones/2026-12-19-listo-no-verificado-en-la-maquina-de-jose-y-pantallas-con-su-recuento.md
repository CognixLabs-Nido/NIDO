# 2026-12-19 · listo.sh 586 da NO VERIFICADO en la máquina de Jose, y «Pantallas (app real)» se declara con su recuento

Literal del responsable:

> listo.sh 586 da NO VERIFICADO, no LISTO: «Pantallas (app real): check sin clasificar (¿corre tests?
> declaralo en scripts/listo.py)». El merge no se ha hecho. Mira esto antes de nada:
>
> 1 · Me dijiste dos veces que listo.sh 586 decía LISTO (c=0) sobre 9fa08162, y en la máquina de Jose, sobre
> ese mismo commit, dice NO VERIFICADO. Averigua por qué y dímelo: si corriste una versión de listo.py
> que no está commiteada, eso es afirmar sobre lo que no corre, que es lo que llevamos tres días
> cazando. Quiero saber qué pasó, no que lo arregles y ya.
>
> 2 · Declara «Pantallas (app real)» en scripts/listo.py con su recuento de tests, como los demás checks que
> sí corren tests. Nueve hoy, y crecerá. Súbelo al #586.
>
> 3 · Y cierra el agujero: añadiste un workflow nuevo y listo.py no se enteró. El día que añadas otro pasará
> igual. Que listo.sh avise de un workflow sin declarar como lo que es —un check que no sabe verificar—
> en vez de que lo descubramos al intentar mergear. Si eso ya es lo que hace, dilo y no toques nada.

## Lo medido (punto 1)

- El `listo.py` que corrí estaba commiteado: el de `9fa08162` (blob `53137d4d`), el de la rama del PR. La
  declaración de «Pantallas (app real)» entró en la rama con `0ffce425`, como **«sin tests»** («corre Playwright, no
  vitest: su recuento lo hace el propio job… y su verde lo incluye»). El de `main` (blob `3488311d`) no la tiene.
- Con el `listo.py` de `main` sobre la misma cabeza, aquí: c=2, «NO VERIFICADO: Pantallas (app real): check sin
  clasificar», lo mismo que en la máquina de Jose (`~/nido-logs/21/las-59/listo-586-con-el-de-main.log`).
- Lo que pasó: el PR se juzgó con el `listo.py` que él mismo había cambiado, y ese cambio sacaba su check nuevo del
  recuento. El LISTO era verdad para esa copia y no lo dije: ni que dependía de un cambio del propio PR en el
  verificador, ni que los 9 de Pantallas no los verificaba `listo.py` sino yo, leyendo el log.

## Punto 3

Ya lo hace, por dos caminos: `listo.sh` da NO VERIFICADO (exit 2) a un check verde sin clasificar, y el guard
`src/test/guards/listo-recuento.test.ts` corre `listo.py --censo` en la CI y pone rojo el PR que añade un job sin
clasificar. Aquí no saltó porque el mismo PR lo declaró, y lo declaró como «sin tests». No se toca.
