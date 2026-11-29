# C · orden de trabajo

Lo fija el responsable; este fichero solo cambia cuando reordena. El orden anterior (2026-11-23) sigue en
`../fallos-leidos-c.md`, como historia.

## Desde el 2026-11-29

1. ~~#556~~ (`listo.sh` distingue un check que espera a otro de uno que falta): mergeado.
2. ~~#558~~ (`listo.sh` exige que cada check verde haya corrido tests): mergeado.
3. ~~#559~~ (las imágenes de Supabase de la CI, de ghcr.io): mergeado.
4. Partir esta spec (#557, `decisiones/2026-11-28-la-spec-se-parte.md`).
5. La cuenta a medias (`fix/c-cuenta-bloqueada`).

Lo que lo reordenó, literal:

- «Ese PR va después del #556 y antes del de la cuenta a medias, que es corto y nos quita conflictos de
  encima para todo lo que queda.» (2026-11-28, sobre este PR)
- «Eso va antes que el #557.» (2026-11-29, sobre el #558)
- «#559 mergeado. Rebasa el #558 sobre main […] Luego el #557, y después la cuenta a medias.» (2026-11-29)
