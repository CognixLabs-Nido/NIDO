# 2026-12-18 · La agenda en una pantalla por niño y el pase rápido: las diez decisiones

Decisiones de Jose (1 y 2) y del usuario (3 a 10), pasadas el 18-12-2026. Literal:

> «Las diez decisiones, todas cerradas. Empieza con el código.
>
> De Jose:
> 1 · El mediodía es UNA escala para toda la comida: nada · poco · medio · mucho · todo, un clic por
> niño. Se acabó el primero, segundo y postre en el pase. ADR-0022 queda sustituido y se barre en
> este PR.
> 2 · La profesora puede pasar lista de comedor aunque no haya menú publicado ese día. El menú se
> enseña arriba si lo hay, y si no lo hay no bloquea nada.
>
> Las ocho mías:
> 3 · Comida: las palabras de Jose en las etiquetas —nada, poco, medio, mucho, todo— y los valores de la
> base intactos.
> 4 · Siesta: una por día.
> 5 · El pase guarda en cada clic, igual que la pantalla por niño. Una sola forma de guardar en toda la
> agenda, sin botón al final.
> 6 · Biberón y pañal sin pase rápido.
> 7 · La tarjeta «Comida» pasa a ser «Pase rápido», con los cuatro momentos y la siesta dentro. Siguen
> siendo seis tarjetas.
> 8 · Sueño: inglés None · A little · Half the nap · Most of it · All of it; valenciano Gens · Poc ·
> Mitja migdiada · Quasi tota · Tota. Y «Somnis» pasa a «Migdiada»: «Somnis» son los sueños de
> soñar, es un error de traducción.
> 9 · El defecto del export: todos los valores de la agenda que salen hoy en castellano en los tres
> idiomas, no solo el sueño. Mismo datos.html, se cierra entero.
> 10 · Los ausentes SÍ salen en el pase, al final y atenuados. Si la profe pasa el comedor antes que la
> asistencia, un niño que no aparece se lee como «no hay niño»: esa es la forma (1).
>
> Tu propuesta de las dos pantallas va por buena tal cual, con esos diez cambios. Y lo que mediste del
> pase de comida de hoy se cierra también: la columna de comentarios, que existe en la base como
> descripcion y la pantalla no usa; y que lo mismo se pueda apuntar dos veces —el pase escribiendo por
> plato y el formulario escribiendo sin plato— deja de poder pasar, porque hay una sola fila por niño y
> momento.
>
> La migración del sueño con el procedimiento de siempre: ensayo en producción que acaba en RAISE
> EXCEPTION, y vuelve a medir allí que siguen siendo 0 filas antes de quitar calidad. Jose la aplica
> antes del merge.
>
> Y la pantalla por niño sin pestañas es lo que más mira Jose, así que cuando tengas esa parte lista
> dímelo aunque el resto no esté.»
