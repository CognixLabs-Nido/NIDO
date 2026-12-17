# 2026-12-17 · El caso 1 no se toca; una sonda mide si en X la RLS tapa el filtro `profe_id`, y spec-congelada va con los guards de antes de subir

Rama `feat/anos-de-nacimiento-y-parte-de-servicios` (PR #580).

## La decisión, literal

«El caso 1 no se toca: su premisa es que p es solo profe en X, y si la haces admin deja de medir lo
que mide. El filtro profe_id lo cubre el caso 2, con su premisa afirmada. Y p3 fuera, bien.

Pero has afirmado algo sin medirlo, y es lo interesante de todo esto: «en X la RLS le esconde las
filas de p2 y p3 antes de que llegue el filtro». Eso lo sacas de leer la regla. De lo que no corre
no se afirma nada. Y si es cierto, significa que en X el filtro profe_id del código está TAPADO
por la RLS —el mismo patrón que cuando curso_activo_de_centro tapaba la comprobación—, o sea que
nadie mide hoy que ese filtro funcione donde la RLS no lo tape.

Mídelo con una sonda, en el #580, antes de mergear. Una vuelta de CI por un test que tiene que
correr allí sí vale la pena:
· Control positivo: como p en X, sin el filtro profe_id en el código, la base devuelve solo las
filas de p. Afirma antes la premisa: que p2 y p3 TIENEN filas en X, si no la sonda no prueba
nada.
· Si sale que la RLS sí las esconde: escríbelo en el PR como lo que es —en X el filtro del código
es redundante hoy, y la única defensa medida es la RLS—. Y añade un caso que mida el filtro
donde la RLS no tape, sin tocar el caso 1.
· Si sale que NO las esconde, eso es otra cosa y me lo dices antes de seguir.

Y el guard spec-congelada: se podía correr en local y costó una vuelta entera de CI. Mételo en lo
que corres antes de subir, con el resto de guards que no necesitan la base.»

## Hecho (2026-12-17)

- Caso 1 sin tocar. Al fixture se añaden P3 (solo profe de X, con A7) y PA (admin y profe de X, con A8).
- Sonda en `aulas-de-la-profe.rls.test.ts`: premisa, P2 y P3 con asignación viva en X; como P, la lectura del código
  sin `.eq('profe_id')`, con ancla A1 y A6; mide que todas las filas son de P.
- Caso nuevo: PA, que como admin de X LEE las asignaciones de P, P2 y P3, recibe de `getAulasDeLaProfe` solo A8.
- Los guards que no necesitan la base, `src/test/guards` entero (spec-congelada dentro), corridos en local antes de
  subir: 25 de 26 ficheros verdes. `check-doble-cast-lecturas` cae en local por el tope de 10 s de su `beforeAll`
  (recorrer el árbol: 8,2 s solo, más con la máquina cargada); su comprobador, corrido a mano, da 0 problemas y los
  recuentos exactos que pide (1, 23, 25, 1, 17).
- La sonda, en la CI del #580 (`948cfc5e`, `✓ aulas-de-la-profe.rls.test.ts (5 tests)`): VERDE. Medido: para una
  profesora que solo es profe del centro, el filtro profe_id del código no hace nada hoy, y la única defensa medida
  es la RLS. Escrito así en el PR.
- El caso de PA, con M2b (sin `.eq('profe_id')`, run 50143871275): rojo, como el caso 2 (2 rojos de 2 predichos; la
  sonda, el caso 1 y el caso 3 verdes; 0 fuera). Lo sigue
  `2026-12-17-m2b-el-tope-del-guard-de-dobles-casts-y-la-frase-de-la-sonda-en-el-pr.md`.
