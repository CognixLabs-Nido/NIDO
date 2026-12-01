# 2026-12-01 · D11: se quita el ORDER BY de la función, la app ordena, y se mide I2 en lugar del índice del curso

Fecha: 2026-12-01. Decisión del usuario, literal (tras d11h: V3 recorre ninos entera con las estadísticas de ninos
vacías, y V4 no basta a 50 000):

> «Adelante con V5 y V5b, y sin que lo cuentes como «reescribir la consulta»: ese ORDER BY no
> estaba antes, lo añadiste tú en este PR, y la propuesta asigna por aula de origen. Quitarlo
> es deshacer un añadido, no cambiar el comportamiento. Así que va primero y sin ceremonia.
>
> Dos condiciones.
>
> 1 · Si el orden sale de la consulta, la app ordena en memoria. No quiero que la directora
> vea la lista de niños bailando de orden cada vez que recarga la pantalla: eso es un defecto
> de uso aunque la consulta sea más rápida. Y que un test fije el orden que ve la pantalla.
>
> 2 · I2 REEMPLAZA a idx_matriculas_curso, como dices: un solo índice en matriculas y ninguno
> nuevo en ninos. Si al final hacen falta los dos, me lo justificas con los números, no por
> si acaso.
>
> Mídelo en los tres estados de estadísticas con las dos repeticiones, como has hecho hasta
> ahora, y con el mismo criterio: ninguna tabla recorrida entera y plano al crecer la base.
> V4 descartada.»

## Las variantes

- V5: la función de `20270219120000` sin `ORDER BY n.id` (los índices de V3).
- V5b: V5 con I2, `matriculas (curso_academico_id) WHERE fecha_baja IS NULL AND deleted_at IS NULL`, en lugar de
  `idx_matriculas_curso`.
- V4 (`ninos (centro_id, id)`) descartada.

## Hecho

En el #562. Medido (d11i, dos repeticiones, tres estados): V5 y V5b planos con las estadísticas al día (0,2–0,3 ms)
y con las de las dos tablas vacías (V5 3,0–3,5 ms; V5b 2,2–2,4 ms); con `ninos` analizada vacía, los dos siguen
recorriendo `ninos_pkey` entera (14–25 ms a 50 000): el ORDER BY no era la causa, sino que el planificador cree
`ninos` de 1 fila. Elegida V5b (`2026-12-01-d11-v5b-es-el-arreglo.md`). La app ordena en memoria
(`ordenDeLaPantalla` en `get-estado-rollover.ts`; test en `get-estado-rollover.test.ts`: dos órdenes de la base,
ninguno el de la pantalla, salen igual; sin la ordenación, los dos en rojo).
