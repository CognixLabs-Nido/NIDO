# 2026-11-28 · B2: la cuenta bloqueada no se queda solo en Sentry

Escrita el 2026-11-28 en la rama `fix/c-cuenta-bloqueada` (commit 4fde362a) y traída aquí sin cambios al
partir la spec: el encabezado original era «2026-11-28 · B2: la cuenta bloqueada no se queda solo en Sentry (decisión del usuario, literal)».

Contexto: `deshacerCuentaNueva` (B2) bloquea en Auth la cuenta nueva que no pudo borrar y lo manda a Sentry. Decisión,
literal:

«Y lo de la cuenta bloqueada tiene el mismo problema que ya arreglamos con el email: dices que no puede reintentar
aceptar la invitación hasta que alguien levante el bloqueo, y que el id va a Sentry. Sentry lo mira quien lo mira, y
Jose no.
¿Quién levanta ese bloqueo y cómo se entera? Si la respuesta es «entrando en el panel de Supabase», entonces una profe
se queda sin poder entrar y nadie lo sabe hasta que lo diga ella. Mídelo y dime qué hay hoy, y si no hay nada, que
Dirección lo vea en su lista como ve los demás pendientes. Si eso no cabe en B2, dilo y va en el PR siguiente, pero no
se queda solo en Sentry.»

Medido el mismo día (`src/test/rls/cuenta-bloqueada-que-ve-direccion.rls.test.ts`, rama `mide/b2-bloqueo`, run
46163233145, 277/277 ficheros): hoy no hay nada. La lista de invitaciones de Dirección la enseña como una pendiente
más (las mismas claves que una sana); con `deleteUser` fallando, el reintento de la profe contesta éxito, la invitación
sale de pendientes, ella aparece en el personal como activa y no puede entrar; con los dos fallando, aparece en el
personal antes de reintentar y el reintento dice «email ya registrado». Nada en la app levanta un bloqueo.

## Hecho

Migración `20270212120000_feat_altas_de_profe_sin_terminar.sql` (md5 del fichero fc1f24dd9e59c3fb8dc7c770439aa80f), ensayada en producción (acaba en RAISE) y aplicada a mano por Jose el 2026-11-30; leída después en solo lectura: los cuerpos de `cuentas_a_medias`, `personal_bloqueado` y `es_superusuario_cuenta` con el md5 del ensayo, sus permisos y la migración registrada. PR #560.

Dirección lo ve en su lista de pendientes de personal, con el porqué en lenguaje de directora y el botón que toca. En
`src/test/rls/cuenta-a-medias.rls.test.ts`: «R2 y R3: la lista de pendientes las marca; con la lectura caída, «sin comprobar»» y, para quién lo ve y quién
puede arreglarlo (el mismo conjunto que puede invitar), «cada uno: o todo (entrar, ver, terminar, borrar, invitar) o
nada» y «R13: %s no puede terminar ni borrar un alta a medias» (la profe, un tutor legal, un autorizado y la Dirección
de otro centro, con sus sesiones).
