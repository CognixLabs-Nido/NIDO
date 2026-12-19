# 2026-12-19 · El guard de valores importados desde `'use client'` va con las 59

Decisión del responsable, literal:

> «Sí al guard, pero no en este PR, que ya está verde: va en el de las 59, con los otros guards y las
> premisas. Hoy hay 0 casos, así que es barato, y la razón vale: ese fallo estuvo dos días en main
> reventando una pantalla y no lo cazó nada.»

## Lo que obliga

- Un guard que se pone rojo cuando un fichero de servidor importa de un módulo `'use client'` un valor que
  no es un componente. Hoy hay 0 casos (censo del 2026-12-19, 870 ficheros mirados). Va con la parte de las
  59, junto a los otros guards y las premisas, y lleva su mutación.
