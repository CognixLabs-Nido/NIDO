# 2026-12-22 · Servicios del alta: solo «No» o «Todos los meses»; el día suelto se cobra por el pase de lista

- **Fecha:** 2026-12-22
- **Quién decide:** el responsable, sobre la regla de Jose
  ([la media pensión es contratar el comedor](2026-12-22-la-media-pension-es-contratar-el-comedor.md)).
- **Estado:** decidido.

Decisión del responsable, literal:

> Los tres servicios, no solo el comedor. La regla que da Jose —se contrata o no, y si un día se queda se pasa
> lista y se cobra suelto— vale igual para la matinera y la vespertina, y las tres funcionan hoy exactamente
> igual. Además «días sueltos» no contrata nada en ninguno de los tres: se guarda una respuesta que no mueve
> ni una asignación ni un recibo. Dejarla en dos servicios sería dejar la misma mentira a medias.
>
> Hazlo como lo planteas: la pantalla con «No» y «Todos los meses», la migración que deja la respuesta en no y
> mensual, y el cobro del día suelto intacto, que sigue saliendo del pase de lista. Con 0 filas de «días
> sueltos» en producción no hay nada que convertir, pero mídelo otra vez en el ensayo antes de aplicar.
>
> Una cosa de tu punto 5, que no es menor: si se quita la opción, la familia deja de ver el precio del día. El
> aviso de debajo tiene que decir cuánto cuesta, con el importe que tenga el centro, no solo que se cobra. Una
> familia que firma un alta tiene derecho a saber el precio de lo que puede acabar pagando.
>
> Y en la ficha v2: «Media pensión» = Sí si el comedor es «Todos los meses», No si es «No».
>
> El resto de «días sueltos» que quede suelto —la etiqueta del pase, la cola, las traducciones— se quita con su
> recuento exacto. La lectura de lo ya firmado se queda como está.

## Lo que obliga

- Los tres servicios (comedor, matinera, vespertina): la pantalla de Servicios ofrece solo «No» y «Todos los
  meses».
- Migración: lo que se ofrece en el alta son los mensuales; la respuesta admite solo `no` y `mensual`, en la
  tabla y en la función que comprueba las respuestas. El cierre exige contestar solo los servicios con mensual.
- El concepto diario y su cobro por el pase de lista no se tocan.
- En el ensayo, antes de aplicar, se vuelve a medir que hay 0 filas «días sueltos».
- El aviso de la pantalla dice el precio del día de cada servicio con el importe del centro.
- Ficha v2: «Media pensión» = Sí si el comedor es «Todos los meses», No si es «No».
- Lo demás de «días sueltos» (etiqueta del pase, cola, traducciones) se quita con su recuento exacto.
- La lectura de lo ya firmado (ficha legible, export de versiones anteriores) no se toca.
