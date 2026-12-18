/**
 * El tope de los guards que recorren el árbol de ficheros del repo: 60 s, el mismo para todos.
 *
 * Por qué (decisión del 2026-12-18, `docs/specs/fallos-leidos-c/decisiones/2026-12-18-los-guards-que-recorren-el-arbol-con-un-tope-de-60-s.md`):
 * recorrer el árbol tarda segundos, y en una máquina de dos núcleos cargada pasa de los 15 s del proyecto
 * unit. Ese día, tres veces, un guard dio rojo por la carga y no por un aserto. Un guard que falla sin que
 * nada esté mal es un guard que se acaba saltando: con este tope, su rojo significa siempre lo mismo.
 *
 * Todo guard que recorre el árbol en un `it` o en un hook pasa este tope, no un número propio.
 *
 * Desde el 2026-12-19 lo pasan también los dos que leen las migraciones enteras dentro de un `it`
 * (`audit-log-eventos-directos` y `reserva-cola`): leer las 303 tarda por la misma razón
 * (`decisiones/2026-12-19-el-pr-siguiente-al-584-en-orden-y-los-dos-guards-de-las-migraciones-a-60-s.md`).
 */
export const TOPE_DEL_ARBOL = 60_000
