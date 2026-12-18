# 2026-12-18 · La familia no abre la pantalla del aula; el punto 5 se mide y se propone antes del código

Decisión de Jose y orden del usuario, pasadas el 18-12-2026. Literal:

> «Jose confirma: sin rol de personal en el centro del aula, la pantalla no se sirve. Una tutora legal
> no la abre, aunque sea del aula de su hijo. Quita el PENDIENTE DE JOSE de la spec y escríbelo como
> decidido, con la razón medida al lado: nadie llega ahí por un enlace y /family le da lo mismo o más.
> Eso y el «Hecho» del #582, primer commit del PR siguiente.
>
> Ahora el punto 5, la agenda diaria. Es lo que Jose llamó chapuza con todas las letras, así que es lo
> que más mira. Sus palabras, para que las tengas delante:
>
> «es una chapuza, debes de verlo en una unica pantalla todo, que sea facil de rellenar. por ejemplo,
> comida: Nada, poco, medio, mucho, todo (con simbolos visibles y bonitos), sueño, etc igual. pero si
> quiero que tambien exista en el mismo sitio una opcion directa (en el acceso al aula) una opcion de
> comedor (para pasar lista a todos a la vez de forma rapida: columna con nombres y otras 5 columnas
> con las cinco opciones para solo hacer click y otra extra con comentarios), desayuno, merienda,
> siesta, etc.»
>
> Y lo ya decidido por él: el sueño pasa a ser CUÁNTO ha dormido, con estas cinco palabras exactas:
> nada · poco · media siesta · casi toda · toda.
>
> Antes de escribir una línea de código, mídeme y proponme, como hicimos con las tarjetas:
> · Qué guarda hoy la agenda diaria por niño: tablas, columnas y valores posibles de cada una.
> · Qué pestañas tiene hoy y qué hay dentro de cada una.
> · Qué momentos existen ya con pase rápido y cuáles no. Siesta sabemos que no.
> · Para el sueño: qué hay que cambiar en la base, en el código, en el export RGPD y en los textos de
> los tres idiomas. Incluido el defecto que apuntaste, que en datos.html la calidad sale como
> «profundo» en vez de la palabra traducida.
> · Y entonces tu propuesta: cómo queda la pantalla única por niño sin pestañas, y cómo queda el pase
> rápido por momento (nombres en una columna, cinco opciones de un clic, y la de comentarios).
>
> Dímelo en una lista y lo reviso antes de que empieces. Lo mismo que la otra vez: no quiero ver la
> pantalla hecha y descubrir ahí que falta la mitad.»

## Qué se hace

- En `docs/specs/aula-tarjetas.md`, la exclusión de la familia pasa de «PENDIENTE DE JOSE» a decidida, con la
  razón medida; y la spec lleva su «Hecho» del #582. Primer commit de `feat/agenda-diaria`.
- Punto 5: medición y propuesta en una lista, sin código, hasta que el usuario la revise.
