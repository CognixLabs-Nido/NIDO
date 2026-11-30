# 2026-11-30 · El niño que cambia de centro con matrícula: se mide en un ensayo, se arregla con dos defensas, el test va al final

Fecha: 2026-11-30. Decisión del usuario, literal:

> «Opción 1, con una corrección importante: no escribas el arreglo sin medir. No necesitas la base efímera para medir
> ESTO. El ensayo en producción, en transacción y terminando en RAISE, es exactamente la herramienta: dentro de la
> transacción creas el estado inconsistente, mides Q1 a Q5, y lo deshaces. No se pushea nada y no se escribe nada. El
> test permanente del CI va después, cuando Jose haya aplicado la migración.
>
> Así que el orden es: ensayo-medición primero, arreglo después, y el test al CI al final.
>
> Lo que quiero medido en ese ensayo, además de tus Q1 a Q5:
>
> - Qué cuenta ninos_sin_resolver con ese niño movido, y qué hace cerrar_curso. Si no lo ve, el arreglo del #554 tiene
>   un hueco y eso pasa a ser lo primero: un niño que se queda sin matrícula sin que nadie lo decida es justo lo que
>   cerramos la semana pasada.
> - Si el niño movido aparece en alguna otra pantalla del centro viejo, no solo en esta.
>
> Y el arreglo con dos defensas, como todo lo demás:
>
> - el trigger de ninos: un niño con matrícula activa o pendiente no cambia de centro;
> - y el WITH CHECK que le falta a ninos_admin_all, que es lo que de raíz permite escribir una fila que luego no se
>   podría leer. Si lo dejamos solo en el trigger, el día que alguien añada otro camino de escritura volvemos aquí.
>
> Control negativo de cada una por separado, y control positivo: un cambio de centro legítimo —un niño sin matrícula
> activa— sigue funcionando.
>
> El trabajo de rendimiento de D11 se queda esperando, bien hecho. Y nada de la función borrador sale sin el filtro
> por centro.»

## Orden

1. Ensayo-medición en producción (transacción que termina en RAISE; nada se pushea ni se escribe): Q1–Q5, más
   ninos_sin_resolver, cerrar_curso y las otras pantallas del centro viejo.
2. El arreglo (migración): trigger de ninos + WITH CHECK de ninos_admin_all. Control negativo de cada defensa por
   separado y control positivo (cambio de centro de un niño sin matrícula activa).
3. El test permanente al CI, cuando Jose haya aplicado la migración.
4. D11 rendimiento espera. La función borrador no sale sin `n.centro_id = v_centro`.

## Hecho

- Medido en producción (ensayo terminado en RAISE, datos sintéticos): Dirección de dos centros movía a B un niño con
  matrícula activa en A; `ninos_sin_resolver` lo seguía contando en A y el curso de A no se podía cerrar; la facturación
  de B fallaba entera (23514 en `lineas_recibo`) con el concepto de A.
- El arreglo es `20270214120000`, aplicado por Jose el 2026-11-30 (verificado en producción, solo lectura: los seis
  cuerpos con su md5, el WITH CHECK, los dos triggers encendidos, 0 cuotas colgando).
- Test permanente: `src/test/rls/nino-cambia-de-centro.rls.test.ts`.
