# 2026-11-30 · El niño que cambia de centro y sus cuotas: se mide antes de dar la migración a Jose

Decisión del usuario, literal:

> «No le doy la migración a Jose hasta que midas tu pregunta abierta, porque si el arreglo del caso legítimo toca
> ese fichero, el md5 cambia y le hago aplicar dos veces.
>
> Mídela ahora, en el ensayo, con lo que ya tienes montado: un niño que cambia de centro legítimamente, sin
> matrícula viva, conserva las asignaciones de cuotas del centro viejo; se matricula en el nuevo; ¿falla la
> facturación del centro nuevo igual que en el caso de antes? Si la respuesta es sí, es el mismo defecto por un
> camino que el arreglo NO cierra, y entonces lo cerramos aquí: un centro entero sin poder emitir los recibos del
> mes es dinero y no se queda apuntado.
>
> Y mide dos cosas más del mismo sitio:
> - Esas asignaciones de cuotas del centro viejo que quedan colgando, ¿se ven en alguna pantalla, o son invisibles?
>   Si nadie las ve, es otro fallo callado.
> - Al dar de baja la matrícula con el botón nuevo, ¿se queda la asignación de cuota viva? Porque entonces la salida
>   que acabamos de construir deja detrás la misma mina.
>
> Si todo eso cabe sin cambiar la migración, me lo dices y le doy paso a Jose ya. Si cambia, me das el md5 nuevo con
> su ensayo. Lo que no quiero es aplicarla y descubrir mañana que había que tocarla.»

## Qué se hace

1. Medir en un ensayo (producción, transacción que acaba en RAISE, datos sintéticos), con la migración aplicada
   dentro: el cambio legítimo y la facturación del centro nuevo; quién ve las asignaciones que quedan; y qué deja
   la salida.
2. Si falla: se cierra en la misma migración (md5 nuevo y ensayo nuevo). La migración no va a Jose hasta entonces.

## Hecho

(pendiente)
