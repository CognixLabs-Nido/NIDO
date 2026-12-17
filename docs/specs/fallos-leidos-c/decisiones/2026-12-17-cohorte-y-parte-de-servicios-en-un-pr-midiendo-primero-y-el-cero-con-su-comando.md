# 2026-12-17 · Cohorte y «Parte de servicios» en el mismo PR, con los dos «Hecho» delante, midiendo primero y el cero con su comando

Literal (decisión pasada por el usuario el 2026-12-17, tras el «listo» del PR #579):

«Ojo: ya son DOS «Hecho» colgando, el del #578 (e97cfca1) y el del #579. Los dos van en el primer
commit del PR de Cohorte, no solo el último. Compruébalo antes de empezar.

Y ahora los puntos 2 y 3, que llevan desde ayer sin tocar.

Punto 2 · Cohorte
· Fuera de las dos pantallas de la profesora. No escondido: fuera.
· En Dirección se queda, renombrado a «Años de nacimiento» en los tres idiomas. Castellano «Años
de nacimiento», inglés y valenciano los pones tú y me los dices antes de darlos por buenos.
· Mídeme primero dónde aparece hoy la palabra: claves de traducción, pantallas y export, con el
recuento exacto. Si está en el export o en un informe, ahí también cambia.

Punto 3 · «Parte de servicios»
· Nombre único en las 24 claves más la del export. Castellano «Parte de servicios», inglés
«Service log», valenciano «Part de serveis».
· La URL /servicios se queda como está. No la toques.
· Barrido de la regla 12 en los ~15 ficheros: que no quede ni un sitio llamándolo «servicio» a
secas donde quiera decir el parte.
· Control: después del cambio, una búsqueda del nombre viejo en los tres idiomas tiene que dar
cero fuera de la URL y de lo que de verdad es un servicio (comedor, etc.). Dame ese cero con
su comando.

Las dos cosas en el mismo PR: son renombrados y se revisan juntos.»

Nota del momento (comprobado antes de empezar, `gh pr view` y `git show origin/main:`): el «Hecho» del #578
(e97cfca1) ya está en main: entró como primer commit del #579 (`2543171c`, squash `bfff09a1`), y sus dos
ficheros tienen el «Hecho» escrito. Lo que colgaba son los dos «Hecho» del #579, que van en el primer commit de
este PR. La decisión del #578 «el-hecho-va-al-pr-siguiente…» dice «salvo lo último», y lo último es este PR.

## Hecho (2026-12-17)

- Los dos «Hecho»: el del #578 ya estaba en main (primer commit del #579, `2543171c`); los dos del #579, en el primer
  commit de esta rama (`3df657e5`).
- Cohorte y «Parte de servicios»: ver el «Hecho» de sus dos decisiones. El cero, con su comando, en la del nombre único.
- La CI del #580 sobre su última cabeza (`03a6d3bf`, run 50145939005): los 9 checks en verde (Typecheck, Lint, Test;
  RLS + audit; los 3 shards RLS; las dos cadenas; Vercel). `scripts/listo.sh 580` → LISTO (RLS 791 + 1100 + 1089;
  unit, 474 ficheros y 10570 tests). Mergeado por el usuario el 2026-12-17 (`3fee94e0`). Escrito en el primer commit
  del PR siguiente, el de los 168 `getUser`.
