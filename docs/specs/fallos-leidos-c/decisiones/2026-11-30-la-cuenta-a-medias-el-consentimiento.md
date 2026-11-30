# 2026-11-30 · La cuenta a medias: sin la aceptación de la profe, el botón borra y ella acepta de cero

Decisión de Jose, elegida el 2026-11-30 entre tres opciones (a: terminar solo con la aceptación ya guardada; b: el
botón escribe la aceptación a partir de la casilla del formulario; c: terminar y una puerta al entrar). Eligió la a.

«Jose ha elegido la A. Literal: el botón solo termina la cuenta si el "acepto los términos
y la privacidad" de la profe ya está guardado. Si no está, no se ofrece reintentar: el
botón borra la cuenta a medias y deja la invitación libre para que ella la acepte de cero,
poniendo contraseña y aceptando ella misma. No se escribe nunca un consentimiento en su
nombre.»

Las consecuencias que tienen que quedar cuidadas, literal:

«1 · En la mayoría de los casos reales el botón será "borrar y que acepte de cero". Dirección
tiene que entender POR QUÉ, no ver un error genérico: que el texto diga que falta su
aceptación de términos y privacidad y que por eso tiene que volver a aceptar la invitación.
Escríbelo en lenguaje de directora, no de sistema.

2 · El caso en que sí se puede terminar es el fallo en el aula, con el consentimiento ya
guardado. Ahí el botón tiene que terminar TODOS los pasos que falten —el rol y el aula—, no
solo el rol, y entonces sí entra sin repetir nada. Ese es el control positivo de la vía de
reintentar: si no pasa, la vía no está medida.

3 · La defensa no puede vivir solo en el botón de la pantalla. Si alguien llama a la acción
de reintentar por detrás con una cuenta sin consentimiento, tampoco se le da el rol ni se
le quita el bloqueo. Control negativo con una sesión real.

4 · Un test que fije que no se escribe un consentimiento a nombre de la profe por ninguna
vía de este flujo. Es el mismo agujero que cerramos en el consentimiento de imagen y no lo
quiero reabierto por la puerta de atrás.»

Lo que queda como estaba, literal:

«El resto queda como ya acordamos: la regla derivada al leer, "no he podido comprobarlo"
cuando falla cualquiera de esas lecturas, la lista de personal que no muestra como activa
una cuenta que no puede entrar, el reintento de la profe que no dice "correcto" ni marca la
invitación como aceptada, y el orden del botón: rol y pasos pendientes primero, bloqueo
quitado al final, invitación aceptada solo después.»

Método, literal:

«Método, como siempre: predicciones escritas antes de mutar y una sonda por mutación;
control negativo por cada defensa; la premisa la monta una sesión real, no postgres;
migración con guardas de entrada y salida por md5 normalizado; ensayo en producción que
acaba en RAISE EXCEPTION y el md5 del fichero commiteado para Jose; tú no escribes en
producción; el repo es público, así que las cuatro decisiones y el detalle del agujero se
pushean después de que Jose aplique la migración; y se cierra entero en este PR.»

## Hecho

Migración `20270212120000_feat_altas_de_profe_sin_terminar.sql` (md5 del fichero fc1f24dd9e59c3fb8dc7c770439aa80f), ensayada en producción (acaba en RAISE) y aplicada a mano por Jose el 2026-11-30; leída después en solo lectura: los cuerpos de `cuentas_a_medias`, `personal_bloqueado` y `es_superusuario_cuenta` con el md5 del ensayo, sus permisos y la migración registrada. PR #560.

En `src/test/rls/cuenta-a-medias.rls.test.ts`:

- Termina solo con la aceptación guardada; sin ella, el texto lo dice y la salida es borrar: «R7: terminar S1 (sin su
  aceptación) por la acción directa no da el rol ni desbloquea» y «R8: borrar S1: …ella acepta de cero».
- 2 · El control positivo (fallo en el aula con la aceptación guardada: rol y aula): «R6: terminar SA (control
  positivo): rol, aula, sin bloqueo, aceptada, y entra con su contraseña».
- 3 · La defensa en el servidor, con sesiones reales: R7 por la acción directa, y «R13: %s no puede terminar ni borrar
  un alta a medias».
- 4 · Ningún consentimiento a su nombre: «R16: ningún paso de este flujo escribe un consentimiento a nombre de la
  profe», y el guard `src/test/guards/cuenta-a-medias-sin-consentimiento.test.ts` («%s no escribe consentimientos»,
  «la migración solo lee consentimientos, y sus tres funciones son STABLE»).
