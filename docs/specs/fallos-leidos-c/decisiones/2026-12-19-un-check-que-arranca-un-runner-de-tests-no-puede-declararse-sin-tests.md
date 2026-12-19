# 2026-12-19 · Un check que arranca un runner de tests no puede declararse «sin tests»

Decisión del usuario, tras mergear el #586 (main en `4451ff00`; `listo.sh` dio LISTO en la máquina de
Jose, con Pantallas contando 1 fichero y 9 tests):

> «Bien encontrado, y bien dicho: el PR se juzgó con un verificador que él mismo había cambiado, y lo
> declaró «sin tests». Ese es el agujero, no el despiste.
>
> Va al PR de las 59, con los otros guards de instrumento: que declarar un check como «sin tests» no
> pueda hacerse a la ligera. Si el workflow arranca un runner de tests —playwright, vitest— no puede
> estar declarado sin tests, y el guard lo caza. Con su control negativo: declara Pantallas como «sin
> tests» y el guard tiene que ponerse rojo.
>
> Y lo que dijiste de los 9 tests: «los comprobé yo leyendo el log, no listo.py». Bien que lo digas.
> Esa es la diferencia entre verificado y mirado, y ahora ya lo cuenta la herramienta.»

Qué queda decidido:

- El guard va en el PR de las 59, no en el de las ocho tarjetas.
- Regla: un check cuyo job arranca un runner de tests (playwright, vitest) no puede estar en
  `CHECKS_SIN_TESTS` de `scripts/listo.py`.
- Control negativo obligatorio: con «Pantallas (app real)» declarado «sin tests», el guard se pone rojo.
