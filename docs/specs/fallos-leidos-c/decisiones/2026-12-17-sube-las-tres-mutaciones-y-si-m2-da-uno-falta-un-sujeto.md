# 2026-12-17 · Sube las tres mutaciones; si M2 da 1, a los datos les falta un sujeto: añádelo y que pase a 2, o di por qué

Rama `feat/anos-de-nacimiento-y-parte-de-servicios` (PR #580).

## La decisión, literal

«Sube las tres y lanza la suite RLS en cada una.

Un aviso sobre tu predicción de M2. Predices 1 rojo, solo «otra profesora». Si eso se cumple,
significa que el caso «ve sus aulas, las mismas» NO está midiendo el filtro profe_id: para que lo
midiera tendría que haber otra profesora con aulas en ese mismo centro en sus datos, y por tu
predicción no la hay. Es el mismo hueco que el m12 del hilo Dirección↔familia: la mutación
sobrevive al caso que debería cazarla porque a los datos les falta un sujeto.

Así que:
· Si M2 da 2, bien, el caso cubre el filtro.
· Si M2 da 1, como predices, añade a los datos del caso 1 una segunda profesora con un aula en el
mismo centro y vuelve a lanzar M2. Tiene que pasar a 2. Si no pasa a 2, dime por qué.

Lo mismo vale para M1 y M3: si alguna da menos rojos de los que predices, el que falta es un caso
que no existe, no una defensa de más. Mira los datos antes de darlo por bueno.

Cuando acabes: borra las tres ramas, escribe en el PR los rojos reales al lado de los predichos
—también los que fallen— y dime si la CI del #580 ha terminado.»

## Hecho (2026-12-17)

- M1: 3 rojos (:153, :165, :179), predichos 3. M2: 1 rojo (:165), predicho 1. M3: 2 rojos (:153, :165), predichos 2.
  Fuera del fichero, 0 en las tres. Runs 50049502345, 50049508295, 50049512996.
- M2 da 1. La segunda profesora en el mismo centro YA estaba en los datos (p2, profe de X, con A2). Aun así, con una
  tercera (p3, profe de X, con A7) sobre M2 (commit 8cb8af88, run 50051332765): sigue 1 rojo (el mismo aserto del
  caso 2, en :169), el caso 1 verde. No pasa a 2.
- Por qué, leído de la policy y no medido aparte: en X la profesora p es solo profe; `profes_aulas_self_select`
  (`profe_id = auth.uid()`) le esconde las filas de p2 y p3, así que sin `.eq('profe_id')` la consulta devuelve lo
  mismo. En X el filtro es redundante con la RLS; solo lo pone a prueba un centro donde p puede leer filas ajenas,
  es decir donde es admin: es el caso 2, en Y. Para que el caso 1 lo cazara, p tendría que ser admin de X, y eso
  cambia la premisa del caso: no lo he hecho, queda a decidir. La p3 no entra en el PR.
- Las tres ramas mut borradas; censo mut/sonda/ensayo = 0.
