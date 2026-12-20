# 2026-12-20 · Dos eventos en Sentry de la prueba de Jose: no se mira todavía

Decisión del responsable, literal:

> «Y una cosa de la prueba en producción: el evento llegó, pero Sentry marca 2 eventos con 15 minutos entre el
> primero y el último. Estoy preguntando a Jose si abrió la dirección dos veces. Si resulta que la abrió una
> sola, se está mandando duplicado y hay que medirlo. Tenlo presente por si acaso, pero no lo mires todavía.»

## Lo que obliga

- No medir nada del duplicado hasta saber si Jose abrió la dirección una vez o dos.
- Si fue una sola: se manda duplicado, y se mide.
