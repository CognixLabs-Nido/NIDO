# 2026-12-01 · D11: índices antes que reescribir la consulta, y la consulta antes que el planificador

Fecha: 2026-12-01. Decisión del usuario, literal:

> «Añade una cuarta variante antes de proponerme una CTE: V3 = V1 más los índices que faltan.
> Tú mismo has medido que matriculas no tiene índice en curso_academico_id, y esa consulta
> filtra justo por ahí. Sin índice se lee la tabla entera de matrículas, y eso explica el
> plan tanto como la forma del join.
>
> Mide V3 igual que las otras tres: plan normal, peor plan forzado y llamada real, con la
> base global creciendo y con estadísticas viejas. Y dime qué índices hacen falta exactamente
> —los de matriculas y los de ninos que use el join— no uno genérico.
>
> Mi criterio para elegir: prefiero índices a reescribir la consulta, y reescribir la consulta
> a tocar el planificador. Un índice es declarativo, lo usa todo el que consulte esa tabla, y
> no se degrada en silencio cuando alguien cambie la consulta dentro de seis meses. La CTE
> solo arregla esta consulta.
>
> Si V3 queda plano, eso es el arreglo y los índices van en la migración del #562 —no se ha
> aplicado nada, así que el md5 nuevo no cuesta nada. Si V3 no basta, entonces hablamos de la
> CTE con los números delante.»

## El orden de preferencia

1. Índices (declarativos, sirven a toda consulta sobre la tabla).
2. Reescribir la consulta (la CTE: solo arregla esta).
3. Tocar el planificador (`enable_nestloop = off` y parecidos): no.

## Hecho

En el #562, migración `20270219120000` (sin aplicar a 2026-12-01; la aplica Jose). Ensayada en producción el 2026-12-01, terminada en RAISE: LF y CRLF iguales, aplicada dos veces salta la guarda de entrada. Índices: en `matriculas`, `idx_matriculas_curso (curso_academico_id) WHERE deleted_at IS NULL` (nuevo); en `ninos`, ninguno nuevo (`ninos_pkey` para el join, `idx_ninos_centro` para el filtro). Sin CTE. Test D3 en `ninos-activos-del-curso.rls.test.ts` (mutación MI1, sin el índice: rojo solo D3).
