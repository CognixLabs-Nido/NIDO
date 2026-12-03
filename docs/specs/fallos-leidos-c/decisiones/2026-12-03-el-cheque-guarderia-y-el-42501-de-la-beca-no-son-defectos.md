# 2026-12-03 · El cheque guardería en la ficha y el 42501 inalcanzable de resolver_desborde_beca no son defectos

Decisión del responsable, literal (2026-12-03):

«El punto 5, el cheque guardería, y el 6, el 42501 de la beca, no son defectos: el 6 son dos cerrojos y está bien. Déjalos escritos así y no los toques.»

## Qué son

- **El cheque guardería** sigue como opción del método de pago en la ficha de la familia (`MetodoPagoFicha`), como estaba.
- **El 42501 de `resolver_desborde_beca`** (`IF NOT es_admin`): con sesión no se alcanza, porque la RLS del desborde
  contesta antes (`no_existe`). Son dos cerrojos; una mutación que quitara el segundo sobrevive, y eso es lo esperado.

Ninguno se toca.

## Hecho

Nada que hacer, por decisión: no son defectos. Quedó escrito en el #573 (6e7349d9, mergeado el 2026-12-03), y ni el
cheque guardería ni el 42501 se tocaron.
