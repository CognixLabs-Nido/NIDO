# 2026-12-18 · Sin rol en el centro del aula, la página no se sirve; las tres puertas del PR, a funciones medidas

Decisión del usuario, 18-12-2026, en respuesta al guard de la tarjeta Familias y al recuento de 62. Literal:

> El guard, bien. Pero el PR no se cierra todavía: de tus 62, cuatro son de esta misma pantalla y una
> de ellas es grave.
>
> La grave es la que dejas sin medir: teacher/aula/[id]/page.tsx:61-64, «si quien mira no tiene rol en
> el centro del aula, la página le trata como 'profe'». Eso es un fallo de lectura convertido en un
> rol —la forma (2) del censo— y encima un valor por defecto que nadie eligió, que es la forma (d).
> Da igual que la línea ya estuviera: es la pantalla que estamos entregando.
>
> Mídelo, no lo leas:
> · Quien no tiene rol en el centro de esa aula y abre la página, ¿qué ve exactamente? Las seis
> tarjetas una por una, el botón Recordatorio y la agenda de debajo. Tarjeta por tarjeta, qué sale
> y qué datos trae.
> · La de Familias la tapa la función, eso ya está. Las otras cinco, ¿las tapa algo?
> · Afirma antes la premisa: que esa persona existe, está autenticada y no tiene rol en ese centro.
> Si de ahí sale que ve algo del aula, es un agujero de lectura y se cierra en este PR, sin rol por
> defecto: sin rol en el centro, la página no se sirve.
>
> Y las tres que añade este PR —las puertas de Servicios y Autorizaciones y el enlace a la ficha del
> niño en Familias— se cierran también aquí, como la de Familias: la decisión en una función medida,
> no en la página. No metemos tres puertas nuevas del tipo que acabamos de marcar como agujero.
>
> Las otras 59, incluidas las dos que se parecen a M1b (la ficha del hijo que consulta
> vinculos_familiares y las fotos del aula que consultan profes_aulas), su propio PR después de este.
> No las toques ahora. El censo en ~/nido-logs/21/aula/guard/CENSO.md se queda como está y de ahí
> sale ese PR.
