# 2026-12-03 · Cada decisión del censo dice su estado real, con el PR o la migración que la cerró

Decisión del responsable, literal (2026-12-03):

«Sí, hazlo: un PR corto de solo documentación con los 22 «Hecho» rellenos, y corrige los dos
que siguen diciendo «Hecho (pendiente)» con el #569 ya mergeado. Un fichero que afirma que
algo está pendiente cuando está hecho es peor que uno vacío: dentro de dos meses alguien lo
leerá y volverá a abrir trabajo cerrado.

Cada uno con el PR o la migración que lo cerró, para que se pueda comprobar sin fiarse del
texto.

Y confírmame en ese PR que no queda ninguna decisión del censo sin su estado real.»

## Hecho

En el PR `docs/c-el-estado-real-de-cada-decision`:

- Los 22 ficheros sin `## Hecho` (o con él vacío) lo llevan ahora, cada uno con el PR (y su commit de merge) o la
  migración que lo cerró.
- Los dos «Estado: Hecho (pendiente)» dicen ahora «Hecho (#569)».
- Las cuatro decisiones del #567 que decían «Hecho: vacío hasta entonces» llevan lo que hizo el #567.
- Lo del abogado dice su estado real: pendiente, y lo lleva Jose.

Corrección mía: los 22 los conté por el encabezado `## Hecho`, no por el estado. Siete ya tenían el estado escrito
en una línea «Hecho: …» suelta: se ha pasado bajo el encabezado sin cambiar el texto. Las que de verdad no lo tenían
o lo tenían mal eran 15.
