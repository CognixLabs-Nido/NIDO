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

En el #562. El índice nombrado en los cuatro escalones: en el plan normal, `idx_matriculas_curso` en todos;
`idx_matricula_activa_unica` no salió en ninguna sonda con las estadísticas al día (d11f, d11g). Sí salió con las
estadísticas de las dos tablas tomadas vacías (d11h), recorrido entero por su 2.ª columna: por eso V3 se sustituyó
por V5b (`2026-12-01-d11-v5b-es-el-arreglo.md`), con el índice del curso con el predicado de la lectura, que en ese
estado gana (d11i). El test es D4 de `ninos-activos-del-curso.rls.test.ts`, con el criterio de
`2026-12-01-d11-ninguna-tabla-se-recorre-entera-y-se-miden-las-estadisticas-vacias-de-ninos.md`.
