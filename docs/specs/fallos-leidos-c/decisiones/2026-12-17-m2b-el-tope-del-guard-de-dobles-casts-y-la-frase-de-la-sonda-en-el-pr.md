# 2026-12-17 · Sube M2b; en el mismo push, el tope del beforeAll del guard de dobles casts y el «Hecho»; la frase de la sonda, tal cual, en el PR

Rama `feat/anos-de-nacimiento-y-parte-de-servicios` (PR #580).

## La decisión, literal

«Sube mut/aulas-profe-m2b, lanza la suite RLS y bórrala al acabar. Predicción escrita: 2 rojos, el
caso 2 y el de pa.

En el mismo push, con el «Hecho» completado:

· Sube el tope del beforeAll de check-doble-cast-lecturas. Un guard que da rojo por carga de la
máquina, sin que haya nada mal, es un guard que acabarás saltándote —y un guard que se salta no
es un guard. Ponle 60 s o lo que haga falta para que no falle en una máquina de dos núcleos. Es
el tope lo que está mal medido, no el guard.
· El «Hecho» con el resultado de la sonda y el de M2b, los dos.

Y escribe en el PR, de la sonda, la frase tal cual: para una profesora que solo es profe del
centro, el filtro profe_id del código no hace nada hoy, y la única defensa medida es la RLS. Eso
es lo que quiero encontrar escrito el día que alguien toque esa policy.»

## Hecho (2026-12-17)

- M2b (`.eq('profe_id')` quitado sobre `948cfc5e`, commit `f2bf2bd6`, run 50143871275): 2 rojos de 2 predichos.
  `:177`, caso 2, recibe AY y una más; `:234`, caso de PA, recibe 5 aulas (A8 y las vivas de P, P2 y P3 en X) en vez
  de [A8]. La sonda, el caso 1 y el caso 3, verdes; fuera del fichero, 0. Rama borrada; censo mut/sonda/ensayo = 0.
- La sonda: verde en la CI del #580 (`948cfc5e`). Para una profesora que solo es profe del centro, el filtro
  profe_id del código no hace nada hoy, y la única defensa medida es la RLS. La frase, tal cual, en el PR.
- `check-doble-cast-lecturas`: el `beforeAll` con tope de 60 s y su motivo. En local, 24 de 24 en 9,4 s.
