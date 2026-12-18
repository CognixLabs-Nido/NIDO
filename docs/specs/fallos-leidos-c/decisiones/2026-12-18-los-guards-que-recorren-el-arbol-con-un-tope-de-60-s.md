# 2026-12-18 · Los guards que recorren el árbol, con un tope de 60 s

Decisión del usuario, pasada el 18-12-2026 en el PR #584 (export uno a uno), al saber que antes del push de `5977ed6e`
los guards enteros dieron dos veces exit 1 por timeouts de 15 s (`check-apellidos-null`, y en la segunda también
`check-lecturas-por-centro`) con la máquina cargada, sin ningún aserto en rojo. Literal:

> «Esto es la tercera vez hoy que un guard da rojo por la carga de la máquina y no por un aserto, y ya
> subimos el tope de check-doble-cast-lecturas por lo mismo. Arréglalo entero en este PR, no guard a
> guard según vayan cayendo: todos los guards que recorren el árbol de ficheros con el mismo tope
> holgado, 60 s, con el motivo escrito una vez.
>
> La razón es la de la otra vez y vale más que el tiempo que cuesta: un guard que falla sin que nada esté
> mal es un guard que acabas saltándote, y hoy ya subiste un commit con dos guards en rojo porque la
> cadena no miraba el resultado. Que el rojo signifique siempre lo mismo.
>
> Dime cuántos guards tienen hoy un tope por debajo de 60 s, con el número, y súbelos todos.»

Lo que obliga:

- En este PR, todos los guards de `src/test/guards` que recorren el árbol de ficheros tienen el mismo tope, 60 s.
- El motivo se escribe una vez, en un solo sitio, y cada tope lo toma de ahí.
- Se dice cuántos guards tenían el 18-12 un tope por debajo de 60 s, con el número medido y cómo se contó.
