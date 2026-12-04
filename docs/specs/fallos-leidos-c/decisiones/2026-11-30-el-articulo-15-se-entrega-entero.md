# 2026-11-30 · El artículo 15 se entrega entero: dos vías que devuelven todos los centros de la persona

Condición sobre el export por centro (`2026-11-30-el-export-de-una-persona-es-del-centro-desde-el-que-se-pide.md`).
Literal:

«Y LA CONDICIÓN, que es de las que nos cuestan un expediente si la olvidamos: si una familia
tiene un niño en A y otro en B y pide sus datos por el artículo 15, el responsable del
tratamiento es la misma sociedad y tiene que entregárselos TODOS, no la mitad. Si cerramos
el export por centro sin dejar una vía que lo entregue entero, cumplimos la regla de Jose
rompiendo la ley.

Así que mídeme y asegúrame dos vías:

- /export/me devuelve todo lo de la persona, de todos sus centros. Eso ya lo cubre la
  opción A, pero quiero el test que lo demuestre con la familia de dos centros.
- Y el superusuario puede exportar a una persona completa, de todos sus centros, para
  atender una solicitud que llegue por escrito al centro. Si hoy no puede, eso entra en
  este PR.»

## Hecho

PR #564. Las dos vías entregan la persona entera:

- `/export/me` (sin centro): todo lo suyo de sus dos centros, también las ausencias que reportó (decisión del 2026-12-01).
- El superusuario: `?alcance=persona` en la ficha (botón propio); la base le deja pedir sin centro. Recibe lo mismo que ella.
- Tests (`src/test/rls/export-por-centro.rls.test.ts`): «/export/me: la persona recibe todo lo suyo…», «el superusuario exporta a la persona entera: lo mismo que
  ella recibe» (con el mismo conjunto de ausencias, nombrado, y el consentimiento del niño de un centro donde ya no tiene rol), «la persona entera (?alcance=persona) es solo del superusuario».
- Lo que no cubre: una persona sin ningún rol vivo en ningún centro no la exporta el superusuario (hoy tampoco).
- Cada defensa, con su control negativo por mutación en la CI (una rama por mutación, predicciones escritas antes): el resultado, en el PR #564.
