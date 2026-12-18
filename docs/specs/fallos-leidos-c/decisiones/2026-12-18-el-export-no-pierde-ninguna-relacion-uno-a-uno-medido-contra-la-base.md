# 2026-12-18 · El export no pierde ninguna relación uno a uno: recuento medido contra la base y control negativo por cada una

Orden del usuario, pasada el 18-12-2026, tras saber que `filas()` del export convierte en lista vacía lo que
PostgREST entrega como objeto (la siesta, desde la `UNIQUE (agenda_id)` del #583). Literal:

> «Sí, ábrelo. Con el «Hecho» del #583 de primer commit.
>
> Pero el arreglo no es «la siesta»: es filas(). Si convierte la siesta en una lista vacía por ser una
> relación uno a uno, hará lo mismo con cualquier otra relación uno a uno del export, y eso es lo que te
> pregunté dos veces y sigue sin respuesta. Ahora ya no es hipotético.
>
> En ese PR, antes del arreglo:
> · Cuántas relaciones lee el export en total y cuántas de ellas son uno a uno. Recuento exacto.
> · De esas, cuáles desaparecen hoy del export y cuáles salen sin traducir. Las dos cosas por separado,
> son dos fallos distintos en el mismo sitio.
> · Mídelo contra la base, no leyendo el código: lo que PostgREST devuelve de verdad en cada una.
>
> Y arréglalas todas, no solo la siesta. Lo que está en juego es el derecho de acceso de una familia: si
> pide sus datos, recibe un fichero al que le faltan cosas y nadie se entera, ni ella ni nosotros. Esa
> es la forma (1) con consecuencia legal.
>
> Control negativo por cada una: con el filas() de hoy, el test tiene que ponerse rojo.»

Lo que obliga:

- el recuento (relaciones que lee el export, cuántas uno a uno) sale de una medición contra la base del CI, por
  PostgREST, no de leer el código;
- «desaparece del export» y «sale sin traducir» se miden y se cuentan por separado;
- el arreglo es `filas()` y vale para todas las relaciones uno a uno, no solo para la siesta;
- cada una lleva control negativo: con el `filas()` de hoy, su test se pone rojo.
