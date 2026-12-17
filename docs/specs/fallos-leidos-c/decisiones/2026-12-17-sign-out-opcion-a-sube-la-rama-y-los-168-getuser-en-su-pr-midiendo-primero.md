# 2026-12-17 · sign-out: opción A; se sube la rama sin Cohorte; los 168 getUser, en su PR, midiendo primero

Literal (decisión pasada por el usuario el 2026-12-17, en respuesta a «¿Cierro `sign-out.ts` con la opción A,
la B o la C?» y «¿Cierro en este PR los 168 `getUser` que no miran el error […] o dejamos escrito como decisión
que un fallo de Auth se trata como «sin sesión»?»):

«sign-out.ts: opción A. Si GoTrue falla, borras las cookies de sesión de este dispositivo y el
fallo va a Sentry, sin texto nuevo. Razón: lo que la profesora pide al pulsar «cerrar sesión» es
que en esa tablet no quede su sesión, y A lo consigue aunque el servidor no conteste. B la deja
dentro con un aviso que ya no lee nadie porque se ha ido. Y C diría «no se pudo cerrar» después
de haberla cerrado, que es la forma (3) al revés.

Dos cosas que van con A, en el mismo commit:
· Escribe en el PR qué queda vivo: el refresh token sigue válido en el servidor hasta que
caduque, aunque sin la cookie nadie lo tenga. Si se puede reintentar el revoke en el servidor
sin bloquear la salida, hazlo; si no se puede, dilo y ya está.
· Mide que tras el fallo no queda ninguna cookie de sesión. Control negativo: si no borras las
cookies, el test tiene que ponerse rojo.

Con sign-out cerrado, sube la rama y abre el PR, para que la CI corra. Cohorte y «Parte de
servicios» NO van en esta rama: son otra cosa y harían el PR ilegible. Van en el siguiente, con
el «Hecho» de primer commit.

Los 168 getUser y el getSession: PR propio, después de Cohorte, y empieza midiendo, no
decidiendo. Mi suposición es que un fallo de Auth leído como «sin sesión» cae del lado seguro
—acabas en el login— pero eso no lo ha mirado nadie en 168 sitios y no lo firmo. Lo que quiero
medido, con recuento exacto:

· De los 168, cuántos están en un camino que, tratando «Auth caído» como «sin sesión», hace algo
distinto de mandar al login: pintar un vacío (forma 1), leerlo como una regla —«no eres
admin», «no es tu centro»— (forma 2), o dejar de escribir o de enviar algo (forma 3).
· De esos, qué sale hoy en pantalla en cada uno.

Si todos acaban en el login, lo escribimos como decisión con su número y se cierra el tema. Si
alguno de los tres grupos tiene aunque sea uno, eso es un defecto y se cierra, y entonces la
regla se amplía a getUser. El orden es ese: primero el número, después la decisión.»

## Hecho (2026-12-17, salvo los 168)

- Opción A en `439a47a7`: si GoTrue falla, se borran las cookies de sesión de ese dispositivo y el fallo va a Sentry
  («cerrar sesión: GoTrue no revocó la sesión»), sin texto nuevo. El revoke se reintenta en el servidor sin bloquear
  la salida (`after()` + `auth.admin.signOut(token)`, una vez); si el reintento falla, también a Sentry. Si
  `getSession` no da token no hay reintento, y queda solo el aviso. Escrito en el PR #579 qué queda vivo.
- Medido (local, `sign-out.test.ts` 4/4): tras el fallo no queda ninguna cookie de sesión. Control negativo (sin el
  borrado): rojo en :91 con las 3 cookies de sesión aún puestas. Revertido.
- Rama subida sin Cohorte: PR #579, 9/9 verde, `scripts/listo.sh 579` → LISTO, mergeado (`bfff09a1`).
- PENDIENTE: los 168 `getUser` y el `getSession`, en su PR propio, después de Cohorte, midiendo primero.
