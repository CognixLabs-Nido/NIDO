# 2026-12-02 · D11: D4 es el test permanente de «ninguna tabla se recorre entera», a su propio volumen

Fecha: 2026-12-02. Decisión del usuario, literal (tras MI1g y MQ1g: con las dos tablas analizadas, D4 cazó las dos
mutaciones con su volumen actual). Sustituye a `2026-12-01-d11-ninguna-tabla-entera-sin-test-permanente.md`:

> «Opción B, y gracias por traerme los números en vez de aplicar mi criterio a ciegas: si D4
> caza la propiedad sin coste extra, es mejor que documentarla sin test. Mi razón para la A
> era el coste, y resulta que no hay coste.
>
> Redáctala así:
>
> - D4 es el test permanente de «ninguna tabla se recorre entera», a su propio volumen, y los
>   dos controles —sin índice y con la consulta reescrita conservando el índice— son la prueba
>   de que lo caza. Deja dicho que MQ1g es el único rojo, porque eso es justo lo que D3 no
>   puede ver.
> - Y escribe el límite con la misma claridad: D4 no demuestra la planitud a 50.000. Demuestra
>   que a su volumen el planificador elige una entrada acotada y que sin índice o sin
>   condición usable no lo hace. La planitud queda respaldada por las mediciones, con sus
>   números.
>
> Una cosa más, barata: repite las dos mutaciones una segunda vez. No quiero que la defensa
> del arreglo se apoye en una sola corrida de cada una, justo en un test cuyo resultado lo
> decide el planificador.
>
> Con eso, listo.sh y cerramos.»

## D4 es el test permanente

D4 (`ninos-activos-del-curso.rls.test.ts`) es el test permanente de «ninguna tabla de la lectura de
`ninos_activos_del_curso` se recorre entera», **a su propio volumen**: 10 centros de 300 matrículas activas, las dos
tablas analizadas, el plan genérico y el a medida de la consulta viva. Cada entrada en `matriculas` y en `ninos` tiene
que ir por un índice con igualdad sobre su primera columna. No cuesta nada más de lo que ya costaba.

La prueba de que lo caza son sus dos controles negativos, cada uno en su rama con la suite RLS entera:

- **Sin el índice** (MI1g): rojos D3 (la relación no existe) y D4 por el plan: `matriculas: Seq Scan`.
- **Con la consulta reescrita conservando el índice** (MQ1g, `m.curso_academico_id::text = p_curso_id::text`):
  **el único rojo es D4**, por el plan: `matriculas: Seq Scan`. Es justo lo que D3 no puede ver: el índice sigue
  existiendo y nadie lo usa.

## El límite, con la misma claridad

**D4 no demuestra la planitud a 50 000.** Demuestra que, a su volumen, el planificador elige una entrada acotada en
las dos tablas, y que sin índice o sin una condición usable no lo hace. La planitud al crecer la base queda
respaldada por las mediciones (BD efímera, 2026-12-01; centro de 150, base de 0 / 5 000 / 20 000 / 50 000):

| Estadísticas                                          | V5b (el arreglo)                                                                                    |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| al día                                                | 0,2–0,3 ms, 150 / 200 filas, plano (2 repeticiones)                                                 |
| las dos tablas tomadas vacías                         | 2,2–2,4 ms, plano (2 repeticiones)                                                                  |
| de 20 000 con 50 000 dentro (el transitorio realista) | 0,2–0,4 ms, plano (6 muestras)                                                                      |
| `ninos` tomada vacía con la tabla llena (solo la CI)  | recorre `ninos_pkey` entera, 14–25 ms a 50 000: no se cubre (`2026-12-01-d11-v5b-es-el-arreglo.md`) |

Además de D4: el índice lo vigilan D3 y la guarda de salida de la migración; el cuerpo de la función, la guarda de md5
y el vigía (`scripts/vigia/huella.sql`, cada noche, producción contra la BD de `main`: un cambio por fuera del repo).

## Hecho

En el #562. Dos corridas de cada control, el mismo resultado y el mismo motivo las dos veces: sin el índice (MI1g,
MI1h), rojos D3 y D4 (`matriculas: Seq Scan`); con la consulta reescrita conservando el índice (MQ1g, MQ1h), solo D4
(`matriculas: Seq Scan`). El límite y el papel de D4, escritos también en el propio test y en
`docs/architecture/rls-policies.md`.
