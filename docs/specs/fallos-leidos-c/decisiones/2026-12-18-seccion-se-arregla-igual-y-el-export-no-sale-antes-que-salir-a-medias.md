# 2026-12-18 · `seccion()` se arregla igual que `filas()`, y el export no sale antes que salir a medias

Decisión del usuario, pasada el 18-12-2026 en el PR del export uno a uno, al saber que `seccion()` de `render-html.ts`
tenía el mismo patrón que `filas()` y que el arreglo de `filas()` lanzaba un error con lo que no es una fila (algo que
nadie había pedido). Literal:

> «Sí, arregla seccion() igual. El argumento es lo que acaba de pasar: la siesta tampoco «podía» llegar
> como objeto hasta que decidimos una siesta por día, y el patrón se activó solo con cambiar la
> cardinalidad de una tabla. seccion() está en la misma posición: el día que una clave de la base pase a
> ser un objeto, desaparece del datos.html y nadie se entera. Misma forma que filas(): lista tal cual,
> objeto como una fila, null como ninguna, y cualquier otra cosa para el export con un error.
>
> Y lo que añadiste sin que te lo pidiera —que el export no salga en vez de salir incompleto— está bien
> pensado y se queda. Un export que sale a medias sin avisar es justo la forma (3).
>
> El camino del tutor sin cuenta, el que no has medido: dilo en el PR como «sin medir», con la razón, y
> no lo des por bueno leyendo el código.»

Lo que obliga:

- `seccion()` con la regla de `filas()`: la lista, tal cual; el objeto, una fila; null, ninguna; lo demás, el export no
  sale;
- el error de `filas()` con lo que no es una fila se queda;
- `recolectarTutor` (el tutor sin cuenta) va en el PR como «sin medir», con la razón, sin darlo por bueno por el código.
