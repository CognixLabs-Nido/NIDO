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

## Hecho (2026-12-17)

- Subido en los dos pasos: el guard solo (rojo con los 20, run 50012848949) y después los arreglos
  (9/9, run 50013748646). PR #577.
- El recuento de los 23 se queda en el test, y la marca de `rolesDelSujetoParaExport` con su motivo.
- El «Nombre null» queda escrito como lo que justifica el trabajo, en el «Hecho» de
  `2026-12-17-los-20-dobles-casts-van-en-su-pr-y-lo-cierra-el-guard.md`.
