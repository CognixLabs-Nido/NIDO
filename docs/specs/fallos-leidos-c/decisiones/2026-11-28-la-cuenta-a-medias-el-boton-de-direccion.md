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
