# 2026-11-30 · Los centros no se cruzan en ningún momento

Decisión de Jose, literal:

> «Importante, los dos centros no deben de cruzarse en ningun momento. Un padre que tiene un niño en A y un niño en B
> tendra que salir y volver a entrar seleccionando el centro correcto. Por lo que cobrar queda en cada centro, etc.»

Y la orden del responsable, literal:

> «Eso convierte en una sola regla todo lo que hemos ido encontrando de uno en uno: la consulta de D11 que recorre los
> niños de todos los centros, el parte de servicio que cuenta días de otro centro, las cuotas que viajan con el niño.
> No son casos sueltos: son la misma violación.
>
> Orden:
>
> 1 · Termina el PR del niño movido, que Jose ya ha aplicado la migración.
>
> 2 · Después, el PR del cobro cruzado: generar_recibos_mes deja de contar el parte de servicio de otro centro. Y como
> esa función de 525 líneas vive en producción y no en el repo, ese PR la trae al repo con su guarda, no solo la
> parchea. Un centro cobrando la comida de otro es dinero.
>
> 3 · Y antes de prometer nada más, dos medidas para dimensionar el trabajo de la regla de Jose. No lo razones,
> cuéntalo:
>
> - De las 29 lecturas marcadas «entre-centros» en el guard, ¿cuántas cruzan de verdad datos de otro centro y
>   cuántas son legítimas (el superusuario, la plataforma)? Dame la lista con una línea por cada una.
> - ¿Cuántas funciones hay en producción que NO estén en el repo? Si generar_recibos_mes es una, puede haber más, y
>   el vigía no las ve: compara el repo contra producción, así que una función que solo existe en producción no la
>   vigila nadie. Mídelo y dime cuántas y cuáles.
>
> Con esas dos listas decidimos el alcance. Nada de estimaciones mientras no estén.»

## Qué se hace

1. Cerrar el PR del niño movido.
2. PR del cobro cruzado: `generar_recibos_mes` entra en el repo desde su definición viva, con guarda, y deja de contar
   el parte de servicio de otro centro.
3. Contar las dos listas (lecturas «entre-centros» del guard; funciones de producción que no están en el repo), sin
   estimar alcance hasta tenerlas.

## Hecho
