# 2026-12-17 · Subir y mutar la puerta; medir el primer «Activar»; escrito que ni postgres saca un curso de activo

Literal (decisión pasada por el usuario el 2026-12-17):

«Sí a todo: sube la rama para que el #575 pase su CI, sube mut/profe-p1 y mut/profe-p2 con su
suite RLS cada una, actualiza la descripción, y después de leer los logs borra las dos del
remoto con su censo.

Una cosa de tu lista de «queda fuera» que no puede quedarse leída: que el primer «Activar» de
un centro no encuentre matrículas pendientes. Mídelo, porque es el único camino que dejamos
abierto y es exactamente el que Jose va a usar cuando cree ANAIA. Si al activar el primer
curso de un centro nuevo las matrículas pendientes no pasan a activas, ese centro nace vacío
y nadie se entera hasta que falta un niño.

Si sale que no las activa, es un defecto y entra en este PR, con la migración; si sale que sí,
lo escribes medido y se acabó.

Lo demás está bien cerrado, y el patrón del marcador es el correcto: deja escrito que ni
postgres puede cambiar el estado de un curso fuera de cerrar_curso, para que dentro de seis
meses nadie lo lea como un error.»

## Hecho

- La rama subida y el #575 con su CI; mut/profe-p1 y mut/profe-p2 subidas con su suite RLS, leídas del log
  (P2 IGUAL; P1 DISTINTA, 5 rojos en vez de 2, por estado compartido), y borradas del remoto: el censo del
  2026-12-17 no las tiene. La descripción del PR al día.
- El primer «Activar», medido (fb59bf95, run 49928752630): un centro nuevo nace con su curso activo (PA1), así que
  el camino de ANAIA no pasa por «Activar»; pero «Activar» no activa las pendientes (PA3). Era un defecto y entró en
  este PR como la regla «ninguna matrícula viva en un centro sin curso activo».
- Escrito que ni postgres saca un curso de activo fuera de cerrar_curso, a propósito: 42f5af23.
