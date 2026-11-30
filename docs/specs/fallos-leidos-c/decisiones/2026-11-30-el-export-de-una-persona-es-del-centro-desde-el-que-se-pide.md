# 2026-11-30 · El export de una persona es del centro desde el que se pide

Decisión del responsable, literal:

> «Cambio el orden: antes de la facturación, el export. Las 11 lecturas que cruzan son todas el mismo sitio
> —/export/usuario/[id] sin filtro de centro— y lo que sale por ahí son datos personales de un centro por la puerta de
> otro. Es la regla de Jose y además es el artículo 15, así que va primero y es corto.
>
> Lo quiero así:
>
> - El export de una persona devuelve solo lo del centro desde el que se pide. Quien dirija dos centros tendrá que
>   salir y entrar en el otro, que es literalmente lo que dijo Jose.
> - /export/me no cambia: son los datos propios de la persona y es legítimo.
> - Mídelo antes: con Dirección de A y B, qué sale hoy por cada una de las 11 lecturas y qué sale después. Control
>   positivo: con Dirección de un solo centro, el export sigue devolviendo exactamente lo mismo que hoy, sin perder
>   nada; si pierde algo, has roto el artículo 15 por el otro lado.
> - Control negativo por cada defensa.
> - Y que el guard de lecturas-entre-centros baje de 29 a 18, con el número exacto, para que nadie las reintroduzca
>   sin darse cuenta.
>
> Después, la facturación cruzada con la regla del mes completo.»

La regla de Jose que lo funda: `2026-11-30-los-centros-no-se-cruzan.md`.

## Qué se hace

1. Medir antes, en la base efímera del CI, con una persona con datos en A y en B y Dirección de los dos: qué devuelve
   hoy cada una de las 11 lecturas del export de esa persona pedido desde A. Y con Dirección de un solo centro, la
   foto de hoy, para compararla después.
2. El export de una persona por la ruta de Dirección se acota al centro desde el que se pide (el de la sesión, no uno
   que mande el navegador). `/export/me` no cambia.
3. Control negativo de cada defensa, y el guard de lecturas entre centros con el número exacto: 18.

## Hecho
