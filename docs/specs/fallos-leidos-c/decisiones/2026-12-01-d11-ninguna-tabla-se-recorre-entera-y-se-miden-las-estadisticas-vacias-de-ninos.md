# 2026-12-01 · D11: ninguna tabla de la lectura se recorre entera, y se miden las estadísticas vacías de ninos

Fecha: 2026-12-01. Decisión del usuario, literal (tras la ronda 2 de D4: el plan genérico recorría `ninos` entera
por `ninos_pkey` con las estadísticas de `ninos` tomadas vacía):

> «1 · Acepto tu criterio y sustituye al mío: ninguna tabla de la lectura se recorre entera, y
> todo acceso a matriculas y a ninos va por un índice con igualdad en su columna principal. Mi
> redacción rechazaba un plan que está bien —el que va por el centro— y la tuya describe la
> propiedad que de verdad queremos. Bien visto, y bien que lo digas en vez de forzar el
> criterio.
>
> 2 · Sí, mide el punto 1: el plan con las estadísticas de ninos tomadas con la tabla vacía, a
> 0 / 5.000 / 20.000 / 50.000, con milisegundos y filas. Eso es lo que decide si el arreglo
> aguanta o no, porque un transitorio de estadísticas vacías es exactamente lo que nos pasó la
> primera vez con D11, no un caso de laboratorio.
>
> Si crece, V4 con tu índice ninos (centro_id, id) WHERE deleted_at IS NULL, y que REEMPLACE
> idx_ninos_centro si lo cubre, no que se añada: no quiero dos índices donde uno sirve.
> Reescribir la consulta quitando el ORDER BY, solo si V4 no basta y con los números delante.
>
> De los puntos 3 y 4 hablamos después de esa medición, que puede cambiar el arreglo y con él
> los dos. Y apunta que lo del canario se queda con una sola repetición por orden: si D4 se
> queda con su ANALYZE, eso hay que repetirlo más veces antes de que yo lo dé por bueno.»

## Qué sustituye

- El criterio de D4 de `2026-12-01-d11-d4-analiza-matriculas-y-se-mide-que-no-tapa-el-canario.md` («condición de
  índice sobre curso_academico_id») queda sustituido por este: ninguna tabla de la lectura se recorre entera; todo
  acceso a `matriculas` y a `ninos` va por un índice con igualdad en su columna principal.

## Pendiente, apuntado

- El canario (D11 con el defecto, en el mismo shard que D4 con su ANALYZE, en los dos órdenes) tiene UNA repetición
  por orden, en el único shard donde el canario se puso rojo. Si D4 se queda con su ANALYZE, se repite más veces
  antes de darlo por bueno.
- Los puntos 3 (D4 no defiende el índice del curso a su escala) y 4 (el canario) se hablan después de la medición.

## Hecho

En el #562. D4 afirma ese criterio sobre el plan genérico y el a medida. Medido (d11h, 0 / 5 000 / 20 000 / 50 000,
dos repeticiones, tres estados de estadísticas): V3 con `ninos` analizada vacía recorre `ninos_pkey` entera (17–22 ms
a 50 000); V4 lo arregla hasta 20 000 y a 50 000 vuelve (14–17 ms): descartada. Siguió V5/V5b
(`2026-12-01-d11-se-quita-el-order-by-y-se-mide-i2-en-lugar-del-indice-del-curso.md`).
