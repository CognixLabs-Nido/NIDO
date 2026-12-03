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

1. El niño movido: #563 (c6e581e7, mergeado el 2026-11-30), migraciones `20270214120000` y `20270215120000`.
2. El cobro cruzado: #565 (d994dcfd, mergeado el 2026-12-01), migración `20270218120000`. `generar_recibos_mes` entró
   en el repo desde su definición viva, con guarda de md5, y el parte de servicio solo cuenta los días del centro que
   factura.
3. Las dos listas:
   - Las 29 lecturas «entre-centros»: contadas, 11 cruzaban de verdad. El guard quedó en 19 en el #564 (b944ba20,
     mergeado el 2026-12-01; migraciones `20270216120000` y `20270217120000`): 29 − 11 + la de los consentimientos de
     cuenta.
   - Las funciones que solo están en producción: el recuento de entonces no quedó escrito en ningún sitio que haya
     encontrado. Medido el 2026-12-03, en producción y en solo lectura: hay 530 funciones en `public` y `privado`,
     sin contar las de extensiones, y 0 sin una migración del repo que la cree. Las 47 `privado.*_centro_coherente`
     las genera `20270108120000` desde el catálogo, y las 47 son la función de un trigger `zz_centro_coherente`. Otras
     22 auxiliares pasaron de `public` a `privado` con `SET SCHEMA` en `20261028120000`.
