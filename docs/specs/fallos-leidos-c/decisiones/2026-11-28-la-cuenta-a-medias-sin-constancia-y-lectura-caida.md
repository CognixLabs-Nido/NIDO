# 2026-11-28 · La cuenta a medias: si no queda constancia, y si la lectura falla

Escrita el 2026-11-28 en la rama `fix/c-cuenta-bloqueada` (commit fbf12e75) y traída aquí sin cambios al
partir la spec: el encabezado original era «2026-11-28 · La cuenta a medias: si no queda constancia, y si la lectura falla (decisión del usuario, literal)».

Medido antes (run 46165262803): hoy los dos bloqueos de Auth (el del rollback y el de la purga del olvido) solo se
distinguen por coincidencia, no por una marca. Propuestas tres defensas en AND (una fila escrita antes de bloquear, sin
solicitud de olvido, el email de Auth igual al de la invitación). Respuesta, literal:

«Las tres defensas valen y la medición está bien montada. Una cosa antes de que escribas
el PR, porque es justo el patrón que llevamos cerrando y lo estás a punto de reabrir
desde el otro lado.

1 · La defensa 1 es una fila que escribes ANTES de bloquear. ¿Qué pasa si esa escritura
falla? Tal como lo has contado: la cuenta se bloquea, no hay fila, el botón "no existe
para esa cuenta" y Dirección no ve nada. Eso es exactamente el estado de hoy, pero ahora
con un arreglo encima que afirma cubrirlo. Mídelo, no lo razones. Y si sale lo que creo,
el orden tiene que ser: si no se puede dejar constancia de que la cuenta quedó a medias,
no se llega a un estado que nadie pueda ver. Dime tú cuál es la salida buena de las dos
—no bloquear y que el alta falle de forma visible, o bloquear y avisar a Dirección por
otra vía que no sea Sentry— con lo que midas, y la decido o se la paso a Jose.

2 · Las tres defensas van en AND, así que el botón solo aparece si las tres dan "sí".
¿Qué pasa cuando una de esas tres lecturas no da "no" sino que FALLA? Si un fallo de
lectura se lee como "no hay fila" o "hay una solicitud de olvido", el botón desaparece y
Dirección vuelve a no enterarse: la cuarta forma del censo, otra vez. Un fallo de lectura
no es un "no": Dirección tiene que ver "no he podido comprobarlo", no una lista limpia.
Control negativo por cada una de las tres.

Con esas dos medidas escribes el PR. Y el ensayo en producción y el md5 del fichero
commiteado, como siempre.»

## Hecho

Migración `20270212120000_feat_altas_de_profe_sin_terminar.sql` (md5 del fichero fc1f24dd9e59c3fb8dc7c770439aa80f), ensayada en producción (acaba en RAISE) y aplicada a mano por Jose el 2026-11-30; leída después en solo lectura: los cuerpos de `cuentas_a_medias`, `personal_bloqueado` y `es_superusuario_cuenta` con el md5 del ensayo, sus permisos y la migración registrada. PR #560.

1 · No hay fila que escribir antes de bloquear: la regla se deriva al leer
(`2026-11-28-la-cuenta-a-medias-la-regla-derivada-al-leer.md`), así que no existe la escritura que podría fallar.
2 · Una lectura que falla no es un «no»: en `src/test/rls/cuenta-a-medias.rls.test.ts`, «R2 y R3: la lista de pendientes las marca; con la lectura caída,
«sin comprobar»», «R4: … con la lectura caída, «sin comprobar»», «R14: con la regla cayendo, ni terminar ni borrar
tocan nada» y «R21: con la lectura de roles cayendo no borra; sin la caída, SD (nunca usada) se borra». Las tres
defensas en AND de entonces quedaron en la regla (solicitud de olvido de cualquier estado, email de la invitación,
cuenta creada a partir de ella): «R9», «R10», «R11: la cuenta de otra invitación no se termina ni se borra».
