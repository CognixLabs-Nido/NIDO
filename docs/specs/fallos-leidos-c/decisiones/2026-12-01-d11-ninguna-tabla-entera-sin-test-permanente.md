# 2026-12-01 · D11: «ninguna tabla se recorre entera» queda medida y documentada, sin test permanente

Fecha: 2026-12-01. Decisión del usuario, literal (el punto 3: D4 no defiende el índice del curso a su escala):

> «Sobre el punto 3, mi respuesta por adelantado, para que no gastes en un test de volumen:
>
> No quiero un D4 que construya veinte mil filas en cada vuelta de CI, para siempre, para
> cazar una regresión que ya tiene otras dos barreras. Las dos patas del arreglo están
> cubiertas:
>
> - el índice, por D3, que se pone rojo si desaparece;
> - y la consulta, por la guarda de md5 de la migración y por el vigía, que compara el cuerpo
>   de la función con el repo. Nadie puede reescribirla en silencio.
>
> Así que D4 se queda afirmando lo que pueda con su volumen actual, y la propiedad «ninguna
> tabla se recorre entera» queda documentada con los números que has medido, diciendo
> expresamente que no tiene test permanente y por qué: su coste sería desproporcionado.
> Escríbelo en la decisión, no lo dejes implícito.
>
> Si los números de MI1g y MQ1g dicen otra cosa —por ejemplo que D4 sí lo caza barato—,
> dímelo y lo reconsidero.»

## Sustituida

Sustituida el 2026-12-02 por `2026-12-02-d11-d4-es-el-test-permanente-de-ninguna-tabla-entera.md`: la medición que
esta decisión dejaba abierta («si los números de MI1g y MQ1g dicen otra cosa») dijo que D4 sí lo caza, sin coste
extra.

## Hecho

Sustituida (arriba): lo que decía no se hace. Lo que la sustituye se hizo en el #562 (f7c07664, mergeado el
2026-12-02, migración `20270219120000`), y su detalle está en el `## Hecho` de
`2026-12-02-d11-d4-es-el-test-permanente-de-ninguna-tabla-entera.md`.
