# 2026-12-18 · Las tres premisas van al PR siguiente, y el censo escribe lo que no cubre

Decisión del usuario, pasada el 18-12-2026 en el PR #584 (export uno a uno), al leer el censo de premisas de los tests
de RLS (2 del mismo estilo que la de la agenda y 1 vecina de otra forma) y que `doc.hijos` se quedaba sin
`filasDeSeccion()`. Literal:

> «Las 3 premisas malas no se tocan en este PR, de acuerdo, pero tampoco se quedan sin fecha: van en el
> PR siguiente, con las 59 decisiones de acceso del censo. Las dos cosas son higiene de instrumento y se
> revisan juntas.
>
> Y en ese censo escribe lo que NO cubre, con esas palabras: que las premisas sin la palabra «Premisa»
> están sin medir, y que de los 30 bloques sin un expect cerca los clasificaste por el fragmento sin
> leerlos enteros. Un censo con huecos vale, pero solo si los huecos están escritos; si no, dentro de
> tres meses alguien lee «8 de 195» y cree que están los 195 mirados.
>
> Bien el décimo Array.isArray que dejaste: si el tipo es una lista y un objeto no compila, no es el
> mismo caso. Que la razón quede escrita al lado.»

Lo que obliga:

- En este PR no se toca ninguna de las tres premisas: `pedagogicos-no-pisa.rls.test.ts:261`,
  `alta-no-pisa-lo-que-no-leyo.rls.test.ts:256-260` y `ficha-medica-familia-no-pisa.rls.test.ts:220`.
- El PR siguiente lleva las tres premisas junto a las 59 decisiones de acceso del censo.
- El censo de premisas del cuerpo del PR #584 lleva una sección «Lo que NO cubre» con las dos frases: las premisas sin
  la palabra «Premisa» están sin medir, y los 30 bloques sin un expect cerca se clasificaron por el fragmento sin
  leerlos enteros.
- Junto a `if (Array.isArray(doc.hijos))` en `render-html.ts` va escrito por qué no pasa por `filasDeSeccion()`: su
  tipo es una lista (`hijos?: Array<Record<string, unknown>>`, `types.ts:29`) y la construye el código, no la base;
  un objeto ahí no compila.
