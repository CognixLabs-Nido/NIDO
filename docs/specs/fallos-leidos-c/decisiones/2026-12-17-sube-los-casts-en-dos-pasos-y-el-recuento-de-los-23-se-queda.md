# 2026-12-17 · Sube los casts en dos pasos, el recuento de los 23 se queda, y el «Nombre null» es lo que justifica el trabajo

Literal (decisión pasada por el usuario el 2026-12-17, en respuesta a «¿Subo la rama
`fix/doble-cast-lecturas` y abro el PR contra main, en ese orden de dos pasos?»):

«Adelante: sube fix/doble-cast-lecturas y abre el PR contra main, en los dos pasos que dices
—primero el guard solo, esperas su rojo con los 20, y después los arreglos hasta el 9 de 9.

El recuento de los 23 que no son de lecturas se queda. No es un extra: es la red contra lo que
el guard no sabe reconocer, y tú mismo has medido que el censo dejó dos formas sin ver. Es el
mismo patrón que las marcas de entre-centros con su número exacto, y ha demostrado servir.

El doble cast legítimo de rolesDelSujetoParaExport, marcado con su motivo, correcto.

Y lo de los dos casts que escondían el «Nombre null» en el informe es lo que justifica el
trabajo entero: un cast que apaga al typecheck no solo tapa roturas futuras, tapaba una que ya
estaba saliendo impresa. Déjalo escrito así en la decisión.»

## Hecho (pendiente)
