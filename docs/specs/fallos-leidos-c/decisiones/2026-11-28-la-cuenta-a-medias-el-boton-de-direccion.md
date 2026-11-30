# 2026-11-28 · La cuenta a medias: el botón de Dirección

Escrita el 2026-11-28 en la rama `fix/c-cuenta-bloqueada` (commit 26383290) y traída aquí sin cambios al
partir la spec: el encabezado original era «2026-11-28 · La cuenta a medias: el botón de Dirección (decisión de Jose, literal; PR siguiente al #553, antes de las purgas)».

«El botón de Dirección REINTENTA Y TERMINA: la app vuelve a darle el permiso de profe
y le quita el bloqueo, y la profe entra con el correo y la contraseña que ya puso, sin
repetir nada. Solo si ese reintento falla, Dirección recibe la segunda salida: borrar
esa cuenta a medias y dejar la invitación otra vez disponible para que la acepte de cero.
No hay un botón de "desbloquear" suelto: desbloquear sin haber dejado el permiso bien es
justo lo que el bloqueo estaba tapando.»

Lo que tiene que dejar de pasar (lo medido el mismo día, run 46163233145):

«1. El reintento de la profe responde "correcto" cuando no lo es: la invitación pasa a
«aceptada», ella aparece como personal activo y no puede entrar. Eso se acaba: si la
cuenta está bloqueada, se le dice que su cuenta se quedó a medias y que Dirección
puede arreglarlo, y la invitación NO pasa a aceptada. 2. La lista de personal muestra como activa una cuenta que no puede entrar. Una cuenta
que no puede entrar no sale como activa. 3. Hoy nadie quita ese bloqueo desde la app y Dirección no se entera. Lo ve en su lista
de pendientes, igual que ve los demás pendientes. Sentry no cuenta.»

El riesgo, literal:

«Hay DOS sitios del código que bloquean una cuenta en Auth: deshacerCuentaNueva y la
purga de retención. Mídelo antes de escribir nada: ¿puede el botón de reintentar
distinguir una cuenta bloqueada por el rollback de una bloqueada por la purga? Si hoy no
se distinguen, ese botón puede resucitar una cuenta que se bloqueó por una solicitud de
derecho al olvido, y eso es peor que el agujero que estamos cerrando. Afirma la premisa
antes de medir, y que la medición lo diga con un control negativo (una cuenta bloqueada
por la purga que el botón se niega a reintentar) y un control positivo (una bloqueada por
el rollback que sí se reintenta). Si el control positivo no pasa, la medición no vale.»

Método, literal: «Predicciones escritas ANTES de mutar, y solo pueden crecer. Una sonda, una mutación. Control negativo
por cada defensa nueva. La migración lleva guardas de entrada y de salida por md5 normalizado, y me das el ensayo en
producción que acaba en RAISE EXCEPTION, con su md5 del fichero commiteado. Jose la aplica a mano; tú no escribes en
producción. La premisa de cada test la monta una sesión real, no postgres ni un vínculo sin permiso. El repo es
público: en los mensajes del PR y en el código no detalles el agujero hasta que esté cerrado. Esto se cierra entero en
ese PR. No apuntes nada a follow-ups.»

## Hecho

Migración `20270212120000_feat_altas_de_profe_sin_terminar.sql` (md5 del fichero fc1f24dd9e59c3fb8dc7c770439aa80f), ensayada en producción (acaba en RAISE) y aplicada a mano por Jose el 2026-11-30; leída después en solo lectura: los cuerpos de `cuentas_a_medias`, `personal_bloqueado` y `es_superusuario_cuenta` con el md5 del ensayo, sus permisos y la migración registrada. PR #560.

El botón «terminar» de esta decisión quedó acotado el 2026-11-30 (`2026-11-30-la-cuenta-a-medias-el-consentimiento.md`):
solo termina si la aceptación de términos y privacidad de la profe ya está guardada; si no, la salida es borrar y que
acepte de cero. Tests en `src/test/rls/cuenta-a-medias.rls.test.ts`:

- El orden del botón (rol y aula antes, desbloqueo al final, invitación aceptada después): «R6: terminar SA (control
  positivo): rol, aula, sin bloqueo, aceptada, y entra con su contraseña» y «R15: con el desbloqueo fallando, SB sigue a
  medias; al repetir, termina con una sola aula».
- La segunda salida: «R8: borrar S1: la cuenta desaparece, la invitación sigue libre y ella acepta de cero».
- 1 · El reintento de la profe no dice «correcto» ni acepta la invitación: «R5: el reintento de la profe con el alta a
  medias se para sin aceptar la invitación».
- 2 · La lista de personal no da como activa una cuenta que no puede entrar: «R4: la lista de personal no da como
  activa a S3 (bloqueada); con la lectura caída, «sin comprobar»».
- 3 · Dirección lo ve en sus pendientes: «R2 y R3: la lista de pendientes las marca; con la lectura caída, «sin
  comprobar»».
- El riesgo (una cuenta bloqueada por la purga del olvido no se resucita): la regla excluye cualquier solicitud de
  olvido, «R9: S7 (con solicitud de olvido) no se termina ni se borra» y «R10: S6 (purgada) no se termina ni se
  borra»; control positivo, R6.
