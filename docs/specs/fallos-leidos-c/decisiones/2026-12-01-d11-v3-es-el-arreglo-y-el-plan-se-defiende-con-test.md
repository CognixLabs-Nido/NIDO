# 2026-12-01 · D11: V3 es el arreglo, y que el plan use el índice se defiende con un test

Fecha: 2026-12-01. Decisión del usuario, literal:

> «V3 es el arreglo. Plano y en milisegundos, y la única diferencia con V1 es el índice, así
> que la medición demuestra que es el índice lo que lo aplana. V1 y V2 descartadas: crecen
> linealmente, y la CTE no aporta nada sobre V1. Nada de tocar el planificador.
>
> Dos cosas antes del merge.
>
> 1 · Espero la confirmación del índice nombrado en el plan en los cuatro escalones. Si en
> alguno sale idx_matricula_activa_unica en vez del nuevo, dímelo: entonces habría que ver si
> el índice nuevo sobra, y no quiero añadir a producción un índice que nadie usa.
>
> 2 · Falta una defensa sin test, y es la que de verdad aporta el arreglo. D3 solo comprueba
> que el índice EXISTE —de hecho MI1 murió en esa primera aserción—, no que el plan lo use.
> El día que alguien reescriba la consulta de forma que deje de usarlo, el test seguirá verde
> y volveremos al crecimiento lineal sin que nadie se entere.
>
> Añade un test que afirme la propiedad estructural: que el plan de esa lectura usa un index
> scan sobre matriculas y no un seq scan. Es estable —no mide tiempos, que sí serían
> frágiles— y es exactamente lo que se rompería. Control negativo: con el índice fuera, ese
> test se pone rojo por el motivo correcto, no porque falte la relación.»

## Hecho

(pendiente)
