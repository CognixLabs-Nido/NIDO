# 2026-12-18 · Los 8 sitios de `render-html.ts` se arreglan en este PR, y la premisa que medía la llamada

Decisión del usuario, pasada el 18-12-2026 en el PR #584 (export uno a uno), al saber que `render-html.ts` tenía otros 8
sitios con el patrón de `seccion()` (lo que no es lista, nada) y que el PR los dejaba sin tocar. Literal:

> «Los 8 sitios de render-html.ts con el mismo patrón se arreglan en este PR. Acabamos de decidir
> seccion() con el argumento de que el patrón se activa solo con cambiar una cardinalidad; dejar otros
> 8 iguales es dejar el mismo agujero multiplicado por 8. Es el mismo arreglo repetido, no trabajo
> nuevo. Con su control negativo, y si para los 8 basta un solo test que recorra los nueve sitios,
> mejor que nueve tests.
>
> Y dos cosas que quiero escritas en el PR, porque son del instrumento y no del código:
>
> · «La premisa solo comprobaba que se pidiera la agenda, no que volviera con filas, así que salió en
> verde un camino que no midió nada.» Esa frase, tal cual. Es el segundo instrumento mal calibrado
> de hoy —el otro era el test del export con datos en una forma que la base no devuelve— y los dos
> tienen la misma pinta: el test medía la llamada, no el dato. Si hay más premisas del mismo estilo
> en los tests de RLS, dime cuántas; no las arregles.
> · Bien visto lo del cast que se escondía al guard en vez de declararse. Que el motivo del 18 quede
> escrito con sus palabras.
>
> El tutor sin cuenta, como «sin medir» con su razón, de acuerdo.»

Lo que obliga:

- los 8 sitios de `render-html.ts` con la regla de `seccion()` (lista tal cual, objeto una fila, null ninguna, lo
  demás el export no sale), en este PR;
- su control negativo; mejor un solo test que recorra los nueve sitios que nueve tests;
- en el PR, literal: «La premisa solo comprobaba que se pidiera la agenda, no que volviera con filas, así que salió en
  verde un camino que no midió nada.»;
- contar las premisas del mismo estilo (miden la llamada, no el dato) en los tests de RLS y decir cuántas, sin
  arreglarlas;
- el motivo del recuento 18 del guard del doble cast, escrito: el cast que se escondía al guard en vez de declararse;
- el tutor sin cuenta sigue como «sin medir» con su razón.
