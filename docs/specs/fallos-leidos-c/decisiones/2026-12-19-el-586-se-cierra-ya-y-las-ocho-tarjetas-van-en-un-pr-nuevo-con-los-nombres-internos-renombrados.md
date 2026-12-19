# 2026-12-19 · El #586 se cierra ya, y las ocho tarjetas van en un PR nuevo con los nombres internos renombrados

Respuesta del responsable al censo de las ocho tarjetas
(`2026-12-19-el-aula-pasa-a-ocho-tarjetas-agenda-primero-y-el-pase-se-parte-en-comedor-y-siesta.md`). Literal:

> 1 · PR nuevo desde main, cuando se mergee el #586. Y el #586 se cierra YA con lo que tiene —job de
> pantallas, menu_del_dia_con_motivo y el arreglo del pase rápido—: las 59 salen de ahí. Pasa listo.sh
> y dime, que le tengo que dar a Jose la migración 20270303120000 antes del merge.
> Orden a partir de ahí: primero las ocho tarjetas, que es lo que Jose está mirando; después el cartel y
> Sentry; después las 59.
>
> 2 · /pase-rapido se borra sin redirección. Un día en producción y solo la enlazaba la tarjeta.
>
> 3 · Los nombres internos se renombran y el barrido de «pase rápido» acaba en 0. La pantalla deja de
> existir, así que no hay razón para que el nombre sobreviva en el código. Es distinto de «Parte de
> servicios», donde la pantalla seguía siendo la misma.
>
> 4 · La entrada «Agenda diaria» del menú va directa a la agenda del aula. Mantén lo de hoy para quien tiene
> varias aulas: si tiene una, directa; si tiene varias, que elija.
>
> 5 · La agenda se mueve tal cual. Lo que Jose describe —la del niño, todo junto, donde la profesora añade
> comentarios— es la pantalla que hicimos en el #583. Lo de «lo que va a ver la madre» lo leo como que
> eso es lo que acaba viendo ella, no como una vista nueva. Si al verlo quiere además la vista tal como
> la ve la familia, lo dirá.
>
> Nombres por buenos: Agenda diaria / Daily agenda / Agenda diària · Comedor / Meals / Menjador · Siesta /
> Nap / Migdiada. Bien razonado lo de «Meals» frente a «Dining room».
>
> Y el proxy.test.ts que prueba la ruta /comida, borrada ayer: va en este PR. Un test que prueba una ruta
> que no existe está verde sin medir nada, que es lo mismo que llevamos tres días cazando.

## Cómo se lee

- «Este PR» del `proxy.test.ts` es el PR nuevo de las ocho tarjetas, el que se estaba revisando.
- Lo que el #586 tenía pendiente (el rojo de más de `pedagogicos-en-blanco`, el censo de las 59 y el guard de valores
  importados desde `'use client'`) sale del #586 y va al PR de las 59, el tercero en el orden.
