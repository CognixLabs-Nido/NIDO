# 2026-12-19 · Se cuentan los mocks que sustituyen lo que la página importa, y el control que no probó nada se dice en el PR

Decisión del responsable, literal:

> «Lo que sí quiero medido antes, porque es el tercero del día: «he quitado del mock del test de páginas el
> PESTANAS_PASE, ese mock es justo lo que hacía que la suite no viera el fallo». Van tres instrumentos que
> tapaban en vez de medir —el test del export con datos en una forma que la base no devuelve, la premisa
> que miraba la llamada y no el dato, y ahora un mock que tapaba un crash—. Mídeme cuántos mocks más de la
> suite sustituyen algo que la página importa de verdad, con el recuento exacto. No los arregles; quiero el
> número y de ahí sale lo que se hace.
>
> Y lo del #587 que no probó nada: «los dos de lectura caída caen por cómo está montado el test, no por la
> lectura vieja: rompen una función que la lectura vieja no llama». Escríbelo así en el PR. Un control
> negativo que se pone rojo por otra razón no es un control negativo, y conviene que quede dicho con esas
> palabras al lado de los que sí valieron.»

## Lo que obliga

- Un recuento exacto de los mocks de la suite que sustituyen un módulo que la página importa de verdad.
  Solo el número y la lista, sin arreglar ninguno.
- En el PR #586, junto a los controles que sí valieron, los dos de «lectura caída» del #587 con esas
  palabras: un control negativo que se pone rojo por otra razón no es un control negativo.
