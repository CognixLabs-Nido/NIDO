# 2026-12-01 · El cobro cruzado y la baja a mitad de mes, en un PR, con la función entera y su guarda

Orden del responsable, literal:

> «Mientras acaba el typecheck del #564, arranca el PR del cobro cruzado en rama aparte, sin
> tocar nada del #564.
>
> Lo acordado:
>
> - generar_recibos_mes deja de contar el parte de servicio diario de otro centro. Hoy un
>   niño que comió un día en A sale con «Comedor B (1 día)» en el recibo de B, al precio de
>   B. Es dinero mal cobrado y es la regla de Jose: nada cruza entre centros.
> - Y la regla de Jose sobre la baja: si el niño tuvo matrícula activa en algún momento del
>   mes, se le factura el mes completo, y la directora lo edita si quiere cobrarle menos.
>   Nada de prorrateo automático a la baja.
> - Esa función la traes al repo con su guarda por md5, no la parcheas suelta.
>
> Mide primero, con tu escenario: baja el día 10 y la tanda emitida el 15; qué pasa hoy y qué
> pasa después. Controles positivos: el niño que sigue y el que se incorpora el día 15 no
> cambian de importe. Y el cruce: un niño con un día de comedor en el otro centro.
>
> Predicciones antes de mutar, control negativo por defensa, ensayo en producción que acaba
> en RAISE y el md5 del fichero commiteado para Jose.»

Las dos reglas: `2026-11-30-los-centros-no-se-cruzan.md` y `2026-11-30-la-baja-a-mitad-de-mes-paga-el-mes.md`.

## Qué se hace

Una migración que reescribe `generar_recibos_mes` entera desde su definición viva, con guarda de entrada por md5
normalizado del cuerpo vivo y de salida por el del nuevo: el parte de servicio diario solo cuenta los días del centro
que factura, y el niño con matrícula activa en algún momento del mes entra en la tanda con el mes completo.

## Hecho

El #565 (d994dcfd, mergeado el 2026-12-01), con la migración `20270218120000_fix_cobro_por_centro_y_mes_completo.sql`,
aplicada (consta en producción, verificado en solo lectura el 2026-12-03). `generar_recibos_mes` se reescribió entera
desde su definición viva, con guarda de md5 de entrada y de salida. La reescritura posterior (`20270227120000`, #573)
partió también de su definición viva.
