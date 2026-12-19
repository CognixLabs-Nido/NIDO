# 2026-12-19 · Las dos escrituras de Dirección van al PR siguiente, con la garantía y la línea escritas

Decisión del responsable, literal:

> «Dirección: medido y bien medido. Van al PR siguiente las dos, con esto escrito en la decisión:
> · que el guardado no pisa porque Postgres comprueba la lectura de la fila en el ON CONFLICT DO UPDATE
> —garantía, no coincidencia—;
> · y que lo de crear-plantilla-mensual se apoya en una línea de código, el .select('id'), no en una regla
> de la base. Eso último es lo que hay que cerrar en ese PR: sin índice único, dos pestañas o dos admins
> a la vez crean un borrador cada uno.»

## Lo que queda escrito para el PR siguiente

- **El guardado del editor no pisa.** Postgres comprueba la lectura de la fila que ya existe en el
  `ON CONFLICT DO UPDATE`. Es una garantía, no una coincidencia de políticas. Medido: con la lectura de
  `menu_dia` negada, el `upsert` sobre un día existente da 42501 y el día sigue intacto.
- **`crear-plantilla-mensual` se apoya en una línea de código, el `.select('id')`, no en una regla de la
  base.** Sin esa lectura, un borrador oculto no impide crear otro. Medido: con `RETURNING 1`, se crea.
- **Lo que hay que cerrar en ese PR:** no hay índice único para borradores. Dos pestañas o dos admins a la
  vez crean un borrador cada uno.

La medición completa está en
`2026-12-19-direccion-va-en-su-pr-pero-las-dos-escrituras-se-miden-ya.md`.
