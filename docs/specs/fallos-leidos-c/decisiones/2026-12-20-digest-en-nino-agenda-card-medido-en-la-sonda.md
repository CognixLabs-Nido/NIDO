# 2026-12-20 · NinoAgendaCard distingue por el `digest`, y se mide en la sonda

«Sí al digest en NinoAgendaCard, tal como lo describes, y con el riesgo que tú mismo señalas medido en la
sonda: que en producción un error de una acción traiga digest de verdad. Si resulta que no lo trae, no empeora
nada pero tampoco arregla nada, y quiero saberlo medido, no supuesto.

Crea la rama mut/cartel-digest y mide. Bórrala al acabar.»

Lo que obliga:

- En el `.catch` de NinoAgendaCard: con `digest` (y que no sea el de una lectura), el cartel de crash de «una
  parte»; sin `digest`, el cartel de lectura con «Reintentar», como hoy.
- La sonda de `mut/cartel-digest` afirma, en un build de producción, si el error de una acción que revienta en
  el servidor llega al navegador con `digest`. El resultado se escribe tal cual salga, también si es «no».
