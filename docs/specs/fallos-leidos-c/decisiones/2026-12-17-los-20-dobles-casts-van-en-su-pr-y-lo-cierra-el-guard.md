# 2026-12-17 · Los 20 dobles casts van en su propio PR, y lo que lo cierra es el guard

Literal (decisión pasada por el usuario el 2026-12-17, en respuesta a «¿los quito en un PR
aparte, después de este, o los añado al #576?»):

«Corrijo lo que te dije: no hay ninguna prisa de hoy, eso me lo inventé yo. Lo que manda es
que esté TODO resuelto antes de que Jose pueda enseñarlo, porque tal como está es una
chapuza. Así que no partimos por urgencia, partimos por tema.

Los 20 van en su propio PR, justo después del #576, y por esta razón: son dos trabajos
distintos con dos redes distintas. El #576 es un fallo concreto con su control negativo ya
medido; los 20 casts son un patrón que necesita su propio guard y su propio control. Mezclarlos
hace que ninguno de los dos se revise bien.

Y ese PR no es «quitar los 20»: lo que lo cierra es la red. Primero el guard que impida que
entre el 21 —prohibido el doble cast sobre el resultado de una lectura de la base, que es el
que has medido que apaga el typecheck—, y luego los 20 que ese guard marque. Control negativo:
metes uno a propósito y el guard se pone rojo. Si alguno resulta legítimo, va a la lista del
guard con su motivo escrito y con el recuento exacto, como las marcas de entre-centros.

Muy bien medido lo de distinguir «as Tipo» de «as unknown as Tipo» en vez de contar los 138:
eso es lo que convierte el problema en algo acotado.»

## Hecho (pendiente)
