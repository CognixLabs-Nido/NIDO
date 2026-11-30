# 2026-11-28 · La cuenta a medias: la regla derivada al leer es la salida

Escrita el 2026-11-28 en la rama `fix/c-cuenta-bloqueada` (commit 3609f515) y traída aquí sin cambios al
partir la spec: el encabezado original era «2026-11-28 · La cuenta a medias: la regla derivada al leer es la salida (decisión del usuario, literal)».

«1 · La regla derivada al leer: adelante, es la salida. Me convence precisamente por lo
que dices: no hay que escribir nada en el peor momento. Que caza S1, S2 y S3 y ninguno
de los otros cuatro es lo que necesitaba saber. Sigue en pie el punto 2 de antes: si la
lectura de la que sale esa regla falla, Dirección ve "no he podido comprobarlo", nunca una
lista limpia. Control negativo por cada defensa.»

Lo medido en que se apoya: `mide/b2-constancia`, run 46168434376 (S0 a S6 montados con
`invitarProfe` y la sesión de la directora); la regla marca exactamente S1, S2 y S3.

## Hecho

Migración `20270212120000_feat_altas_de_profe_sin_terminar.sql` (md5 del fichero fc1f24dd9e59c3fb8dc7c770439aa80f), ensayada en producción (acaba en RAISE) y aplicada a mano por Jose el 2026-11-30; leída después en solo lectura: los cuerpos de `cuentas_a_medias`, `personal_bloqueado` y `es_superusuario_cuenta` con el md5 del ensayo, sus permisos y la migración registrada. PR #560.

La regla es `public.cuentas_a_medias(centro)`: se deriva al leer, nada se escribe en el fallo. Tests en `src/test/rls/cuenta-a-medias.rls.test.ts`: «R1: la
regla marca exactamente S1, S2, S3, SA y SB, con la aceptación solo en SA y SB», «R12: lo que la regla no marca no se
termina» y, con la lectura cayendo, «R2 y R3…» y «R4…» («sin comprobar», nunca una lista limpia) y «R14: con la regla
cayendo, ni terminar ni borrar tocan nada». Quién puede leerla: «R1n: una profe recibe 42501 y anon no puede
ejecutarla». Afinada el 2026-11-30 para dejar fuera las cuentas que ha usado una persona
(`2026-11-30-la-cuenta-a-medias-la-regla-excluye-las-cuentas-usadas.md`).
