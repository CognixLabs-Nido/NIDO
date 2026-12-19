# 2026-12-19 · Las ocho tarjetas empiezan, y la pantalla del aula se enseña antes que Comedor y Siesta

Literal del responsable:

> «#586 mergeado y la migración aplicada. Abre la rama de las ocho tarjetas desde main y empieza, con el
> censo que ya me diste y las cinco decisiones que te di.
>
> Cuando tengas la pantalla del aula con las ocho y la agenda en su sitio, dímelo aunque Comedor y Siesta
> no estén acabadas: es lo que Jose quiere ver.»

## Medido al recibirlo

- `menu_del_dia_con_motivo` en producción: 1 fila en `pg_proc` (antes, 0). La migración está aplicada.
- El #586, a las 2 lecturas (con un minuto entre ellas): `state OPEN`, `mergedAt null`, `main` en `55fe82cb`. La rama
  se abre en local sobre la cabeza del #586 (`9fa08162`) y se pasa sobre `main` con `git rebase --onto` cuando el
  merge llegue; no se sube antes.
