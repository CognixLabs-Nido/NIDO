# 2026-12-02 · El nombre de la cuenta invitada va antes que la correspondencia, justo detrás del #568

**Fecha:** 2026-12-02 · **Decide:** el usuario · **Estado:** Hecho (#569)

## Literal

«Ese va antes que la correspondencia, justo detrás del #568. Razón: es el único de todos los
que llevamos hoy que está roto AHORA y que Jose ve en su pantalla. Los demás son latentes
—necesitan dos centros, o una purga que todavía no existe—.

Dos cosas antes de escribirlo:

- Mídeme en qué pantallas sale ese trozo del correo. Lo has marcado como no comprobado y es
  lo que decide el tamaño: si sale en la lista de personal, en los mensajes y en los
  recibos, es una cosa; si está en 81 ficheros pero no se ve en ninguna pantalla, es otra.
- Y para la migración de las 6 filas: el nombre sale de los metadatos de Auth, así que
  comprueba primero que están los 6. Si alguno no está, esa fila se queda como está y lo
  dices; no se inventa un nombre ni se deja a medias.

Controles: positivo, que las cuentas con nombre correcto no se toquen; negativo, que una
cuenta sin metadatos no se cambie. Y que el arreglo del código impida que vuelva a pasar en
la siguiente invitación: control con una profe nueva invitada sin cuenta.»

## Qué queda decidido

- Orden: #568 (purgas) → este (nombre de la cuenta invitada) → la correspondencia.
- Antes de escribir: medir en qué pantallas sale el trozo del email; comprobar que los metadatos están en las 6.
- La migración no inventa nombres: fila sin metadatos, se queda como está y se dice.
- Controles: positivo (nombre correcto, no se toca), negativo (sin metadatos, no cambia), y una profe nueva
  invitada sin cuenta acaba con su nombre.

## Hecho

Cerrada por el #569 (c888f884, mergeado el 2026-12-02), con la migración `20270224120000`, aplicada (consta en
producción). Fue justo detrás del #568 (05df4285, también del 2026-12-02) y delante de la correspondencia (#570, del
2026-12-03).

Medido en producción el 2026-12-03, en solo lectura y sin sacar nombres ni correos: de 10 cuentas, solo una lleva
como nombre el trozo de delante de la arroba. Es la excepción decidida: no tiene nombre en los metadatos ni rol vivo,
y por eso no se toca.
