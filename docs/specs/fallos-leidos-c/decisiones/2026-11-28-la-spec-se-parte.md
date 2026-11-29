# 2026-11-28 · la spec se parte: un fichero por decisión

La petición, literal, está en `../../fallos-leidos-c.md` («Esta spec se parte: dos PRs que trabajan
cosas distintas no chocan en ella»). La propuesta fue: una carpeta, un fichero por decisión con su
«Hecho» dentro, `orden.md`, sin índice commiteado, el fichero viejo congelado con una línea arriba y un
guard por md5 que impide que crezca.

## Decisión (literal)

«Adelante, con un matiz sobre el punto 4.

El guard por md5 fijo está bien para que nadie AÑADA al fichero congelado. Pero tengo una
regla que choca: cuando revoco una decisión, hay que barrer en el mismo PR todo lo que la
afirma, y 52 de ellas viven en ese fichero. Así que el guard no puede ser un "no se toca
nunca": tiene que ser un "no se toca sin que se vea". Déjalo así: si una decisión del
fichero congelado hay que tacharla o corregirla, el PR cambia el texto y el md5 fijado en
el mismo commit, y yo lo veo en el diff. Lo que el guard impide es que crezca por abajo
con decisiones nuevas, que es lo que nos está costando los conflictos. Escríbelo en el
README con esas palabras, para que dentro de dos meses no se lea como "prohibido tocar".

El resto me vale tal cual, incluido no commitear índice. Y sí, la regla de memoria pasa a
"cada decisión, su fichero, en el mismo turno".

Ese PR va después del #556 y antes del de la cuenta a medias, que es corto y nos quita
conflictos de encima para todo lo que queda.»

## Hecho

- `README.md` (la regla, y el guard con las palabras del responsable), `orden.md`, este fichero.
- `../../fallos-leidos-c.md`: una línea arriba que manda aquí. Nada más se mueve.
- `src/test/guards/spec-congelada.test.ts`: fija el md5 del fichero congelado y el formato del nombre y
  la cabecera de cada fichero de `decisiones/`.
- `scripts/decisiones.mjs`: la lista de decisiones, por fecha, a demanda.
