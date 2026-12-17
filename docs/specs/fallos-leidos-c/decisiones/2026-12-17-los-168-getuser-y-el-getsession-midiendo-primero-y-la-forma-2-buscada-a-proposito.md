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

- El «Hecho» del #580 (su CI), en el primer commit de esta rama.
