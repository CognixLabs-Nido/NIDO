# 2026-12-01 · Cada centro en el que el niño tuvo matrícula en el mes le factura el 100% del mes

Decisión de Jose, literal (transmitida por el responsable):

> «automaticamente se cobra el 100% del mes, si la directora quiere modificarlo que lo haga a
> mano... Automáticamente es el 100%... Es decir, que el centro A cobraría el 100% y el centro
> B cobraría el 100%. Si lo quieren cambiar a mano, que lo cambien a mano... esto es para
> siempre, 100%.»

Y la orden del responsable, literal:

> «Aplícalo tal cual y sin excepciones ni bordes:
>
> - Si el niño tuvo matrícula en ese centro en algún momento del mes, ese centro le factura
>   el 100% del mes. Automático.
> - Un niño que pasa de A a B a mitad de mes: A le factura el 100% y B le factura el 100%.
>   No es un error ni hay que impedirlo: es la decisión.
> - Baja a mitad de mes: 100%. Baja el día 1: 100%.
> - La directora lo edita a mano si quiere cobrar menos. No hay prorrateo automático a la
>   baja en ningún caso.
>
> No me vuelvas a plantear casos de borde de esto: la respuesta es siempre 100%. Si tu
> migración ya se comporta así, dímelo y me quedo con el md5 que tengo. Si no, cámbiala y me
> das md5 nuevo con su ensayo.
>
> Lo único que NO toca esta decisión es el prorrateo de la primera incorporación
> (20270121120000), que Jose decidió aparte y ya está en producción. Déjalo como está.»

## Qué se hace

En la migración del cobro cruzado (`generar_recibos_mes`), antes de dársela a Jose: el niño que pasa de A a B a mitad
de mes lo factura A (el 100%, a la familia que tenía en A, con las cuotas de A) y lo factura B (el 100%). El prorrateo
de la primera incorporación no se toca. md5 nuevo con su ensayo.

## Hecho

- En la migración 20270218120000 (sin aplicar; commit local): `privado.salidas_de_centro` (centro, familia y nombre que
  el niño deja, y el instante), `privado.ninos_del_centro`, `privado.cerradas_al_salir`; cuotas, descuentos y la
  comprobación de la mensual de servicio, por centro. El panel del mes enseña el recibo de la familia que ya no tiene
  hijos activos (el de baja y el que se fue).
- Ensayo en producción terminado en RAISE (2026-12-01, `~/nido-logs/19/cobro/linea/`): A factura a kM el 100 % (Cuota A,
  Comedor mensual A, Desc A) a la familia que dejó y B le factura el 100 %; C+ (kSigue 10000, kNuevo 5484) sin cambiar;
  N1–N16 cada uno rojo donde se predijo. La vuelta de CIEN que se quedó en 23514 no cuenta: se repitió entera.
