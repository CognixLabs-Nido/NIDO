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

(pendiente)
