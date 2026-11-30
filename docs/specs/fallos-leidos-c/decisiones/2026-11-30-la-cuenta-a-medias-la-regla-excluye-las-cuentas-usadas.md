# 2026-11-30 · La cuenta a medias: la regla excluye las cuentas ya usadas

Decisión del 2026-11-30, tras medir que una persona real (invitada por A, que entra en B, usa la app y B le da
la salida) sale como «a medias» en A con la regla intacta, y que terminar le daba el rol en A sin que ella
aceptara la invitación de A. Literal:

«1 · Sí, cambia la regla en el #560: que excluya las cuentas ya usadas. Nuevo ensayo en
producción y md5 nuevo para Jose, ya le he dicho que el anterior no vale.»

## Hecho

Migración `20270212120000_feat_altas_de_profe_sin_terminar.sql` (md5 del fichero fc1f24dd9e59c3fb8dc7c770439aa80f), ensayada en producción (acaba en RAISE) y aplicada a mano por Jose el 2026-11-30; leída después en solo lectura: los cuerpos de `cuentas_a_medias`, `personal_bloqueado` y `es_superusuario_cuenta` con el md5 del ensayo, sus permisos y la migración registrada. PR #560.

La regla deja fuera la cuenta que ha entrado alguna vez, la de un superusuario y la que tiene un rol que no viene de
esta invitación. Ensayado en producción caso por caso (N8b, N10, N10b, N12–N15 a 0; N11 y N11b, el rol borrado como en
el alta deshecha, a 1). En `src/test/rls/cuenta-a-medias.rls.test.ts`: «P1: la regla marca SD y S3, y no marca a E, E2, SC ni SS», «R22: terminar a E (con
su aceptación guardada en B) no le da rol en A» y «R23: SC vuelve a aceptar con su enlace y termina su alta ella
misma». Cada condición, con su mutación en rojo (M17, M18, M19 y M25).
