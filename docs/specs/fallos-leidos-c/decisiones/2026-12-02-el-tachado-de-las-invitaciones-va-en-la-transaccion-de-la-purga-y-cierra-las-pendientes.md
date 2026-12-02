# 2026-12-02 · El tachado de las invitaciones va en la transacción de la purga, y la purga cierra las pendientes

Medido (m20, I1): la purga tacha email y nombre, pero la invitación pendiente sigue viva (mismo token, sin
caducar); aceptarla después falla solo porque Auth no admite «[borrado]» como email. Jose, literal:

«Invitaciones:

- El tachado en la misma transacción que purgar_sujeto_db, y la purga CIERRA las invitaciones
  pendientes. Que el token deje de servir por diseño, no porque Auth no admita «[borrado]»
  como email: eso es una coincidencia y mañana cambia.»

## Hecho

(pendiente)
