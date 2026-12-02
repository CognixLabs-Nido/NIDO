# 2026-12-01 · D11 va antes que la etiqueta de la familia, y el filtro por centro es obligatorio

Fecha: 2026-12-01. Decisión del usuario, literal (tras mergear el #565):

> «#565 mergeado. Cambio el orden: D11 antes de la etiqueta de la familia.
>
> Dos razones. Una, su test de volumen se ha caído cinco veces hoy y está contaminando todas
> las mediciones: cada vez hay que pararse a explicar si el rojo es real o es el timeout. Y
> dos, el arreglo ya no tiene discusión: con la regla de Jose, el filtro por centro de esa
> consulta es obligatorio, no una opción de rendimiento.
>
> Retoma el #562 con lo que ya acordamos: la función SECURITY DEFINER con el filtro por
> centro, y mides el peor plan forzado con un centro de tamaño realista y la base global
> grande alrededor. Si con el filtro queda plano en milisegundos, no quiero el
> enable_nestloop = off.»

## Qué cambia respecto a lo del 30-11

- El orden: D11 (#562) antes que el PR de la etiqueta de la familia.
- El filtro por centro deja de ser un arreglo de rendimiento que hubiera que justificar: es la regla
  de Jose (nada cruza entre centros). Va en la función sí o sí.
- Sigue en pie lo del 30-11 (`2026-11-30-d11-el-filtro-por-centro-es-el-arreglo.md` y
  `2026-11-30-d11-el-arreglo-se-acepta-en-el-peor-estado.md`): peor plan forzado, centro de 100–200
  niños, base global grande alrededor; sin `enable_nestloop = off` si con el filtro queda plano en ms.

## Hecho

En el #562, migración `20270219120000` (sin aplicar a 2026-12-01; la aplica Jose). Ensayada en producción el 2026-12-01, terminada en RAISE: LF y CRLF iguales, aplicada dos veces salta la guarda de entrada. La función devuelve solo los niños del centro del curso; test en `nino-cambia-de-centro.rls.test.ts` (mutación MF1, sin el filtro: rojo solo ese test).
