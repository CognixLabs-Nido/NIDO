# 2026-11-30 · La cuenta a medias: el superusuario, con dos defensas

Decisión del 2026-11-30, tras ver que el cinturón de borrar solo reconocía al superusuario cuando la cuenta no
tenía ninguna fila de rol (por `cuenta_ha_operado`), y dejaba a la regla como única defensa en el resto. Literal:

«Cierra el hueco del superusuario, aunque cambie la migración. Jose no ha aplicado nada
todavía, así que un md5 nuevo no me cuesta nada: una vuelta de ensayo. Lo que no acepto es
que la única defensa contra borrar la cuenta de un superusuario sea la regla. Esa cuenta es
la de Jose; si la regla falla un día, el daño no tiene vuelta. Dos defensas, como en todo
lo demás, y el control negativo correspondiente.

Si para eso hace falta una función SQL nueva, hazla y me das el md5 nuevo con su ensayo.

El punto 4 lo doy por cerrado con lo que has medido.»

## Hecho

Pendiente: se rellena en el mismo PR, con los tests por su nombre.
