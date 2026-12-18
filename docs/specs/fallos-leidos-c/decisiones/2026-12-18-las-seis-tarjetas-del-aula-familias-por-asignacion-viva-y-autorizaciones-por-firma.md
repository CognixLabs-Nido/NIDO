# 2026-12-18 · Las seis tarjetas del aula: Familias por asignación viva, Autorizaciones por firma

Decisión del usuario, 18-12-2026, en respuesta a la lista de tarjetas. Literal:

> 1 · Autorizaciones de esta aula: como recomiendas. El criterio no es de dónde viene la autorización
> sino de quién es la firma: entra todo lo que afecte a un niño de esta aula, venga la
> autorización del niño, del aula o del centro. Lo que la profesora necesita saber es quién de
> los suyos ha firmado y quién no. Las recogidas de esos niños, dentro.
>
> 2 · Familias: como recomiendas, con una precisión. La regla no es «la profesora de esa aula» sino
> «quien tenga asignación viva en esa aula», porque las categorías son coordinadora, profesora,
> técnico y apoyo, y una de apoyo asignada al aula tiene el mismo trabajo delante. Así que:
> asignación viva en el aula, o Dirección del centro. Otra profesora del centro sin asignación en
> esa aula, no. Y mídelo con control negativo las dos direcciones: que la de apoyo asignada SÍ la
> ve, y que la profesora de otra aula NO.
>
> 3 · La agenda se queda debajo, como dices. Pero entonces fuera la tarjeta 5: una tarjeta que enlaza
> a lo que ya está debajo en la misma pantalla sobra. Quedan 6 tarjetas: Asistencia, Servicios,
> Familias, Autorizaciones, Comida, Fotos.
>
> Informes, Menú y Calendario fuera, de acuerdo. «Recordatorio» como botón, de acuerdo. Sin
> contadores, de acuerdo: no los ha pedido.
>
> El sueño: 0 filas, así que la migración no convierte nada. Pero el export RGPD sí saca hora de
> inicio, hora de fin y calidad, y en datos.html la calidad sale como el valor interno («profundo»)
> en vez de la palabra traducida. Eso último es un defecto de hoy, independiente del cambio: una
> familia que pide sus datos recibe jerga. Apúntalo para el punto 5, que es donde toca el sueño, y no
> lo toques ahora.
>
> Empieza con las 6 tarjetas. La de Familias lleva migración: procedimiento de siempre, ensayo que
> acaba en RAISE EXCEPTION y Jose la aplica antes del merge.

## Apuntado para el punto 5 (por orden explícita de este mensaje)

- El export RGPD (`datos.html`) saca `suenos.calidad` como el valor interno del enum («profundo»), no
  como la palabra traducida. Defecto de hoy. Se arregla en el punto 5, junto al cambio del sueño.
