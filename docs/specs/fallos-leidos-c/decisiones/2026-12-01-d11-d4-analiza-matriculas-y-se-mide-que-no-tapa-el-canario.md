# 2026-12-01 · D11: D4 analiza matriculas, y se mide que eso no tapa el canario

Fecha: 2026-12-01. Decisión del usuario, literal (respuesta a la pregunta de si D4 puede llevar
`ANALYZE`):

> «Opción 1, con dos condiciones, y te aclaro el sentido de mi regla: «nada de ANALYZE en el
> test» era para que no taparas el defecto que D11 caza, no una prohibición en abstracto. D4
> es otro test: su objeto ES el plan, y un plan solo es determinista si las estadísticas
> describen la tabla. Ahí el ANALYZE no tapa nada de D4.
>
> 1 · El ANALYZE solo sobre matriculas, con el motivo escrito en el propio test, para que
> dentro de seis meses nadie lo lea como «aquí se analiza por si acaso».
>
> 2 · Y demuéstrame que no tapa el canario, midiendo, no razonando: corre D11 con la mutación
> que reintroduce el defecto —sin el índice, o sin el filtro— en el MISMO shard que D4 con su
> ANALYZE, y en los dos órdenes. D11 tiene que ponerse rojo igual. Si en algún orden se queda
> verde, el ANALYZE lo está tapando y entonces hay que aislarlo de verdad, no por fichero.
>
> Y bien que me lo digas: tu hipótesis del plan genérico era que fallaría y salió lo
> contrario, y lo has dicho en vez de callarlo. El índice se queda como está.
>
> Cierra también lo de MQ1 —condición de índice sobre curso_academico_id, no solo un índice
> que empiece por esa columna— y me das listo.sh con el head verde dos veces seguidas.»

## Alcance de la regla del 30-11

«Nada de ANALYZE en el test» protege a D11 (`cerrar-curso-completo.rls.test.ts`): que un
`ANALYZE` no le dé estadísticas frescas y tape el defecto que caza. No cubre a D4, cuyo objeto es
el plan. Lo que sigue prohibido: un `ANALYZE` que pueda llegar a D11 sin haberse medido que no lo
tapa.

## Hecho

En el #562. D4 analiza las dos tablas de la lectura (`matriculas` y `ninos`, ver
`2026-12-01-d11-v5b-es-el-arreglo.md`), con el motivo escrito en el test. El canario: con el código de este PR, el
defecto que D11 cazaba (leer los niños activos con la sesión, la policy de `ninos` fila a fila) ya no está: la
lectura va por `ninos_activos_del_curso` (`get-estado-rollover.ts`), en `pasar-de-curso` ninguna lectura con la
sesión embebe `ninos`, y D11 se para en esa llamada (1001 filas contra el límite de 1000, «cortada»). No hay nada que
tapar: se cierra sin más repeticiones (decisión del 2026-12-01 en `2026-12-01-d11-v5b-es-el-arreglo.md`). Lo medido
antes de saberlo (una repetición por orden, solo en el shard donde el canario se puso rojo): D11 rojo igual en los dos
órdenes. El criterio «condición de índice sobre el curso» quedó sustituido (ver el fichero de «ninguna tabla»).
