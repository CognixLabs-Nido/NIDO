# 2026-11-30 · El export de una persona: el control positivo es «lo de hoy menos lo de otro centro, listado»

Corrige el control positivo de `2026-11-30-el-export-de-una-persona-es-del-centro-desde-el-que-se-pide.md` («con
Dirección de un solo centro, el export sigue devolviendo exactamente lo mismo que hoy»), que medido el 2026-11-30 no
podía cumplirse junto con la regla de Jose: Dirección de un solo centro recibía hoy el consentimiento del niño de otro
centro. Literal:

«1 · Control positivo: acepto tu redacción. «Lo mismo que hoy, menos lo que pertenece a otro
centro, que se lista.» Y los datos a nivel de cuenta, sin centro, se quedan: no son de otro
centro.»

## Hecho

PR #564. El export de Dirección de un solo centro es el de hoy fila a fila (lo de otro centro ya no lo veía); lo de cuenta,
sin centro, se queda (el consentimiento de cuenta, por la decisión del 2026-12-01).

- Tests (`src/test/rls/export-por-centro.rls.test.ts`): «control positivo: la admin de un solo centro recibe lo mismo que hoy» (contra `hoy()`, las mismas lecturas
  sin centro con su sesión) y «ve el consentimiento del niño de A y el de cuenta; el del niño de B, no».
- En producción (ensayo del 2026-12-01, RAISE): los 31 exports reales iguales antes y después, y los consentimientos que ve
  la admin real, las mismas 17 filas comparadas por id.
- Cada defensa, con su control negativo por mutación en la CI (una rama por mutación, predicciones escritas antes): el resultado, en el PR #564.
