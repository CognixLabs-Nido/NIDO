# 2026-12-02 · Lo que lee una persona purgada con un token ya emitido se mide aparte, sin bloquear el PR

Medido (m22): ni la Admin API ni el banned_until a mano cortan el JWT ya emitido frente a PostgREST (≤1 h). Literal:

«2 · Sí, mide lo del token de una hora, pero aparte y sin bloquear este PR: qué puede leer
una persona purgada con un token ya emitido, durante esa hora y sin roles. Si la respuesta
es «nada», lo apuntas y se acabó. Si puede leer algo, es un defecto propio y entra en su PR,
no en una lista.»

## Hecho

En el PR de la correspondencia: migración `20270225120000_fix_correspondencia_del_centro`, test
`correspondencia-del-centro.rls.test.ts` y la sección «La correspondencia con Dirección es del centro» de
`docs/architecture/rls-policies.md`.
