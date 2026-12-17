# 2026-12-17 · Los 168 getUser y el getSession: midiendo primero, y la forma (2) buscada a propósito

Rama `fix/auth-caido-getuser`, desde `main` en `3fee94e0` (el #580 ya mergeado).

## La decisión, literal

«Arranca el PR de los 168 getUser y el getSession, con el «Hecho» del #580 de primer commit.

El encargo es el que te di: empieza midiendo, no decidiendo.
· De los 168, cuántos están en un camino que, tratando «Auth caído» como «sin sesión», hace algo
distinto de mandar al login: pintar un vacío (forma 1), leerlo como una regla —«no eres admin»,
«no es tu centro»— (forma 2), o dejar de escribir o de enviar algo (forma 3).
· De esos, qué sale hoy en pantalla en cada uno.
· Si todos acaban en el login, lo escribimos como decisión con su número y se cierra. Si hay
aunque sea uno en cualquiera de los tres grupos, es defecto, se cierra, y la regla se amplía a
getUser.

Dos cosas que quiero medidas aunque el recuento salga limpio:
· La forma (2) es la peor de las tres aquí. «Auth caído» leído como «no eres admin» o «no es tu
centro» no manda al login: deja a la persona dentro viendo una pantalla recortada o un «no
tienes permiso» que es mentira. Búscala explícitamente, no solo de pasada.
· El getSession, que es 1 solo. Dime qué hace ese sitio, aunque esté en el grupo del login.

Y después de este vienen los puntos 4 y 5, que son lo grande de la demo: la pantalla del aula con
tarjetas y el rediseño de la agenda diaria. No los empieces todavía.»

## Hecho

- El «Hecho» del #580 (su CI), en el primer commit de esta rama (`d60a69ec`).
- Medido con el cliente real (`auth-caido-getuser.test.ts`, local 6/6, `0d4d32f4`): con GoTrue caído (red, 503, 500),
  `getUser` devuelve `{ user: null, error }` sin lanzar; `llamarGoTrue` da `indisponible: false`; la sesión no se borra
  (el contraste «sesión inexistente» sí la borra); y la consulta siguiente va a PostgREST con el token de la persona.
- El número (leído sitio a sitio, `censo-168-getuser.md`): de 168, **6 acaban en el login**. Forma (2): **97**; forma
  (1): **32**; forma (3): **8**; fuera de las tres, **19** dicen «Debes iniciar sesión» / «No autenticado» sin llevar
  al login y **6 escriben con el autor a NULL** (asistencia ×2, ausencia, calendario ×2, plantilla de menú). Es
  defecto. Lo que sale en pantalla, leído del código; sin medir en la app.
- La forma (2), buscada a propósito: `usuarioAdminEn`/`usuarioResponsableEn` (un solo `getUser`, 36 llamadas) contestan
  a la admin «No tienes permiso…», «Solo la admin del centro gestiona sus documentos», «lo hace el administrador del
  centro»; la ficha del hijo sale sin lo del tutor legal; la autora de un evento o una autorización pierde sus
  controles; un anuncio, una conversación, el alta del hijo y el blog del aula dan 404; una invitación aceptada dice
  «caducada».
- Con Auth caído DEL TODO, el proxy (`proxy.ts:96`) manda al login antes de llegar a ninguno: las ramas corren con el
  proxy pasado y la llamada del sitio caída (intermitente, 429), en rutas públicas y en el cliente. Qué ve una server
  action que recibe el redirect del proxy: sin medir.
- getSession: son 2. `ResetPasswordForm.tsx:40` (cliente, ruta pública): sin sesión, «Cargando...» para siempre, sin
  `.catch`; también con un enlace caducado de verdad. `sign-out.ts:29`: sin token no reintenta el revoke y acaba en
  el login.
- Cerrado en el mismo PR con el diseño que decidió el usuario: ver
  `2026-12-17-leerusuario-con-tres-salidas-el-cargando-de-reset-password-primero-y-el-proxy-no-manda-al-login.md`.
