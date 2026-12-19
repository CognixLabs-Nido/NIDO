# Centro y Menú, medidos con sesión de profesora; «no puedo leerlo» nunca sale como «no hay» (2026-12-19)

Decisión del responsable, literal:

> «El #585 va al merge. Una cosa de tu informe que no se queda así: dices que todo lo que cuentas de las
> dos pantallas sale de leer el código, que ninguna se ha abierto nunca con sesión de profesora y que no
> hay un solo test que las pinte. Son dos pantallas que llevan dos días en producción y que Jose va a
> abrir ahora.
>
> En el PR de las 59, antes de las 59: mídelas con sesión de profesora. Qué sale de verdad en Centro y en
> Menú, incluido el caso de hoy —diciembre sin plantilla publicada— y el caso de la lectura fallida, que
> tienen que verse distinto.
>
> Y el punto débil que tú mismo señalas: si la RLS le negara la plantilla a la profesora, saldría vacío y
> se leería como «no publicado». Dices que hoy no pasa porque las dos funciones usan la misma
> comprobación, y que eso es una coincidencia, no una garantía. Tienes razón y por eso se cierra ahí
> mismo: que «no puedo leerlo» no pueda salir nunca como «no hay».»

## Lo que obliga

- En el PR de las 59, ANTES de las 59: un test que pinta `/teacher/centro` y `/teacher/menu` con la sesión
  de una profesora contra la base del CI, y afirma lo que sale. Para el Menú, como mínimo: un mes sin
  plantilla publicada (el caso de diciembre) y la lectura fallida, con textos distintos.
- El punto débil se cierra en el mismo PR: que una lectura de la plantilla negada por la RLS (vacío sin error)
  no pueda pintarse como «no publicado». Vale para todo sitio donde la profesora lee si el mes tiene menú,
  no solo para la pantalla «Menú»: el pase rápido lee la plantilla de la misma forma
  (`get-pase-rapido.ts`, `leerMenu`).
- Lo que no cubre: las pantallas de menús de la Dirección (`get-plantilla-mes`, `get-plantillas-centro`),
  que leen las plantillas por otra política (`es_admin`). Si el arreglo no las alcanza, se escribe aquí.
