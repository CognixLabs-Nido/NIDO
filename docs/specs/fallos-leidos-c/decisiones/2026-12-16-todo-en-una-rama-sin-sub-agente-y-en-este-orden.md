# 2026-12-16 · Todo en feat/profesora-ve-su-centro, sin sub-agente, y en este orden

Literal (decisión pasada por el usuario el 2026-12-16):

«Lo haces tú todo, en orden, en feat/profesora-ve-su-centro. Nada de sub-agente.

La razón es de hoy mismo: el renombrado toca teacher.nav.agenda, que está en el mismo menú
lateral donde vas a meter las cuatro entradas nuevas. Dos ramas sobre el mismo fichero es
justo lo que esta semana nos costó cuatro rojos que ninguna rama tenía por separado y tres
vueltas de CI. El renombrado son 15 textos y una URL: no es lo que nos va a frenar.

El orden que quiero:

1. El menú lateral entero de una vez: las cuatro entradas nuevas y el renombrado a «Citas»,
   porque es el mismo fichero y no tiene sentido tocarlo dos veces. Con la URL y su
   redirección.
2. Las cuatro pantallas de la profesora.
3. El widget del menú de la familia, que es independiente y pequeño.

Y no me cuentes las mutaciones hasta que hayas leído los logs y los hayas comparado con las
predicciones, como siempre.»

## Hecho

Todo en feat/profesora-ve-su-centro, sin sub-agente, en el orden pedido:

1. El menú lateral de una vez: d5241991 («Agenda» pasa a «Citas» en /citas, con su redirección, y las cuatro
   entradas nuevas de la profesora); la spec de la Agenda barrida en 17505422 (regla 12).
2. Las cuatro pantallas: 153e3cc6.
3. El widget del menú de la familia: ea912308.

Las mutaciones M1–M11 se contaron después de leer los logs y compararlos con la predicción
(~/nido-logs/20/profe-centro/mut/RESULTADOS.md): diez iguales; M3 dio 0 rojos y no coincidió (causa medida y
escrita allí; arreglada con L4 reforzado, c37e2e34, y comprobada con M3b).
