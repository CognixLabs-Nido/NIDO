# 2026-11-30 · D11: el arreglo se acepta en el peor estado medido, no por «es más rápida»

Fecha: 2026-11-30. Decisión del usuario, literal:

> «Una condición sobre el criterio de aceptación, que no quiero que sea "es más rápida": con las estadísticas malas
> forzadas, dime los milisegundos exactos de la lectura nueva y cuántas filas recorre. Si en ese estado se acerca al
> límite de 8 segundos, el arreglo no sirve: solo habría movido el umbral y volvería en cuanto el centro crezca. Quiero
> ver que en el peor estado medido el tiempo queda en el orden de los cientos de milisegundos, no de los segundos, y
> que el plan ya no depende de las estadísticas. Si no sale así, dímelo y cambiamos de enfoque en vez de dar por
> cerrado algo que vuelve.»

## Qué significa para #562

- Se mide en la BD efímera del CI (rama de medida, no se mergea; nada de ANALYZE en el test del PR), con las
  estadísticas viejas forzadas: ANALYZE de `matriculas` y `ninos` justo antes de meter los 1001 niños.
- Se dan los milisegundos exactos y las filas recorridas (por nodo del plan) de la lectura nueva: la llamada real a
  `ninos_activos_del_curso` como Dirección, y su consulta con plan genérico y con plan a medida.
- «El plan no depende de las estadísticas» se mide, no se razona: la misma consulta con las estadísticas viejas, con
  las estadísticas al día, y con el peor plan forzado (sin hash, sin merge, sin índices: bucle anidado recorriendo
  `ninos` entera por cada matrícula). Si el peor plan forzado queda en cientos de ms, ningún plan que elija el
  planificador puede pasar de ahí con este volumen.
- Aceptación: en el peor estado medido, cientos de ms, no segundos. Si no sale así, se dice y se cambia de enfoque.

## Hecho

En el #562, migración `20270219120000` (sin aplicar a 2026-12-01; la aplica Jose). Ensayada en producción el 2026-12-01, terminada en RAISE: LF y CRLF iguales, aplicada dos veces salta la guarda de entrada. Medido con 50 000 niños alrededor de un centro de 150 (`mide/d11d`, `mide/d11e`): con el filtro y `idx_matriculas_curso`, 0,2–0,3 ms con el plan normal y con estadísticas viejas, 0,6–2,7 ms con el bucle anidado forzado; sin índices (el peor del 30-11, que apaga lo que añade el índice), 9–12 ms; la llamada real como Dirección, 2,2–5,2 ms. Sin el filtro, el peor forzado llegaba a 452–708 ms y crecía con la base.
