# 2026-11-30 · El niño que tuvo matrícula activa en el mes paga el mes entero

Decisión de Jose, literal:

> «debe pagar todo el mes. (si quiere pagar menos la directora lo editara)»

Y la orden del responsable, literal:

> «Y su corrección, que tiene razón: se cobra el día 1, por adelantado, así que el niño que se va a mitad de mes ya
> pagó ese mes. El caso solo importa cuando la baja ocurre ANTES de que se emita la tanda de ese mes: hoy
> generar_recibos_mes elige a los niños con matrícula activa en ese momento, así que a ese no le factura nada.
>
> Regla a aplicar: si el niño tuvo matrícula activa en algún momento del mes, se le factura el mes completo, y la
> directora lo edita si quiere cobrarle menos. Nada de prorrateo automático a la baja.
>
> Eso va en el PR del cobro cruzado, que toca la misma función. Mídelo antes: con una baja a día 10 y la tanda emitida
> el 15, ¿qué pasa hoy y qué pasa después? Control positivo: el niño que sigue, y el que se incorpora el 15, no
> cambian de importe.»

## Qué se hace

En el PR del cobro cruzado (la misma función, `generar_recibos_mes`): medir antes, en ensayo, una baja el día 10 con la
tanda emitida el 15, hoy y con el cambio; controles positivos: el niño que sigue y el que se incorpora el 15 no
cambian de importe. Regla: matrícula activa en algún momento del mes → mes completo; sin prorrateo automático.

## Hecho

- Migración 20270218120000 (sin aplicar; commit local): `privado.matricula_en_el_mes`, la regla en los seis sitios.
  Ensayo en producción terminado en RAISE (2026-12-01): baja el 10 y tanda del 15 → hoy nada, después Cuota A 10000
  (mes entero); kSigue y kNuevo sin cambiar. El panel del mes enseña ese recibo aunque la familia no tenga ya hijos
  activos.
