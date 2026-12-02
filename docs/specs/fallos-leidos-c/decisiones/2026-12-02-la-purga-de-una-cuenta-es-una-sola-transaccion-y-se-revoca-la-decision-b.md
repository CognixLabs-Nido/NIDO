# 2026-12-02 · La purga de una cuenta es una sola transacción: purgar_sujeto_db anonimiza también Auth (se revoca la Decisión B para la cuenta)

**Qué se revoca:** la Decisión B del olvido (20260614130000, purgar-vencidos.ts): «las partes no-transaccionales
(Storage + auth.users) van ANTES del commit SQL». Para la CUENTA de Auth deja de valer: la anonimiza
purgar_sujeto_db en su misma transacción. Storage sigue antes, como estaba.

**Motivo:** el tachado de las invitaciones necesita el email original, que solo está en auth.users; con Auth
anonimizada antes del commit, un reintento ya no lo encuentra. Las salidas eran (1) una transacción única,
(2) Admin API después y un estado intermedio «falta Auth», (3) guardar el email en la solicitud. Jose, literal:

«La (1): la transacción única es el valor que buscamos, y la (2) lo simula con un estado
intermedio, que es exactamente lo que llevamos dos semanas cerrando en todos los demás
sitios. Revocar la Decisión B para la cuenta me parece correcto: la escribes en su fichero
con el motivo, y el coste de escribir en el esquema auth queda acotado a tres columnas, con
la guarda de md5 y el vigía vigilándolo.»

**Antes de escribirla, medir** (Jose, literal): «escribir banned_until directamente en auth.users, ¿cierra las
sesiones que esa persona tenga abiertas? […] Si no las cierra, una persona purgada sigue dentro de la app, y
entonces la transacción tiene que borrar también sus sesiones y sus refresh tokens. Mídelo con una sesión real
abierta antes de la purga, y me dices qué sale.»

## Hecho

(pendiente)
