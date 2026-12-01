# 2026-12-01 · D11: V5b es el arreglo

Fecha: 2026-12-01. Decisión del usuario, literal (tras d11i):

> «V5b es el arreglo. Opción 1.
>
> Razón, para que quede escrita: el estado de estadísticas vacías con la tabla llena solo lo
> produce la base del CI, en producción no dura más de un ciclo de autovacuum, y su coste
> medido es de 14 a 25 ms contra un límite de 8 segundos. Mi criterio de «plano» existía para
> que no volviéramos a un timeout, no para ganarle al planificador en un estado imposible.
> Documéntalo así, con los números y con el hecho de que la reescritura en dos pasos se
> enfrentaría al mismo empate.
>
> Antes de cerrar, las dos cosas que faltan:
>
> 1 · Mide V5b en el transitorio realista —estadísticas de 20.000 con 30.000 más dentro antes
> de que pase autovacuum—, que ése sí puede ocurrir en producción. Si ahí es plano, cerramos.
>
> 2 · Y contéstame una cosa antes de meter el ANALYZE de las dos tablas en D4: después de
> este arreglo, ¿sigue siendo posible el defecto que D11 cazaba? Su defecto era leer los
> niños activos con la sesión, y este PR cambia eso. Si ya no es posible, D11 deja de ser
> canario, no hay nada que tapar y el asunto del ANALYZE se cierra sin más repeticiones.
> Dímelo con el código delante, no de memoria.
>
> Y mete el orden en memoria con su test, que ya lo tienes.»

## Qué es V5b

- `ninos_activos_del_curso` sin `ORDER BY` (lo añadí en este PR; la lectura con la sesión de antes no ordenaba). La
  app ordena en memoria: apellidos, nombre, id (`ordenDeLaPantalla`).
- En `matriculas`, un solo índice nuevo, I2: `(curso_academico_id) WHERE fecha_baja IS NULL AND deleted_at IS NULL`,
  el predicado de la lectura. Sustituye al `idx_matriculas_curso` anterior (`WHERE deleted_at IS NULL`). En `ninos`,
  ninguno nuevo.

## El estado que no se cubre, y por qué

Con `ninos` analizada vacía y la tabla llena, el planificador cree que `ninos` tiene 1 fila (estima el recorrido
entero de `ninos_pkey` en «rows=1, cost=8.27») y desempata a capricho: V3, V4 (a 50 000), V5 y V5b caen en el mismo
recorrido entero, 14–25 ms a 50 000 con V5b. Una reescritura en dos pasos se enfrentaría al mismo empate. Ese
estado solo lo produce la base del CI; en producción (autovacuum on, 1 min, umbral 50 + 10 %, leído el 2026-12-01)
no dura más de un ciclo. El criterio de «plano» es para no volver a un timeout (8 s), no para ganarle al
planificador en un estado imposible.

## Hecho

En el #562, migración `20270219120000` (sin aplicar a 2026-12-01; la aplica Jose). Ensayada en producción el
2026-12-01, terminada en RAISE: LF y CRLF iguales, aplicada dos veces para en la guarda de entrada, producción limpia
después; md5 normalizado del cuerpo `929308f932eee71b2ab18dd4348f03a0`. El transitorio realista (d11j, estadísticas
de 20 200 con 50 200 dentro, 6 muestras): plano, 0,2–0,4 ms, 150 / 200 filas, igual que a 20 000. La pregunta 2,
con el código: el defecto de D11 ya no está (ver el «Hecho» de
`2026-12-01-d11-d4-analiza-matriculas-y-se-mide-que-no-tapa-el-canario.md`); D4 analiza las dos tablas.
