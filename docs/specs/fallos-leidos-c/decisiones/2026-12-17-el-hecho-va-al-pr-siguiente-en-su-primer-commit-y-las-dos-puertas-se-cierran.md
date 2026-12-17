# 2026-12-17 · El «Hecho» va al PR siguiente en su primer commit, y las dos puertas vistas se cierran en ese PR

Literal (decisión pasada por el usuario el 2026-12-17, en respuesta a «¿Subo el commit del
«Hecho» (`f74034f3`) a la rama del PR #577, o lo dejo para el siguiente PR?»):

«El «Hecho» va al PR siguiente, como hicimos con el del #576: no gastamos una vuelta entera de
CI en un cambio de documentación. Pero que vaya en su PRIMER commit, no al final, para que no
se quede otra vez colgando.

Y las dos cosas que has visto y no has tocado van en ese mismo PR, no apuntadas:

1 · get-seguimiento-campana.ts:57 declara apellidos como string cuando la columna puede ser
NULL. Es el mismo «Nombre null» que acabas de arreglar, latente en otro sitio. Mídelo —qué se
imprime hoy ahí con un niño sin primer apellido— y ciérralo.

2 · El export que lee data como unknown y luego le pone un «as T» simple es otra puerta para
apagar el tipo, y el guard no la ve. Si el 21 puede entrar por ahí, el guard no sirve del todo.
Mídeme cuántos sitios lo hacen y extiende el guard para cubrirlo, con su control negativo y su
recuento exacto como el de ahora.

Después, los puntos 2 y 3 que siguen sin empezar: Cohorte fuera de las pantallas de la
profesora y renombrado a «Años de nacimiento» en Dirección, y el nombre único «Parte de
servicios».»

## Hecho (pendiente)
