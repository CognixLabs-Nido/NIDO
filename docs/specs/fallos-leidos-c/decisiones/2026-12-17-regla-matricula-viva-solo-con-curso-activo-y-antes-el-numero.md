# 2026-12-17 · La regla «ninguna matrícula viva en un centro sin curso activo», con el número de vecinos antes

Literal (decisión pasada por el usuario el 2026-12-17):

«Sí, mete la regla «ninguna matrícula viva en un centro sin curso activo», con PA3 invertido y
la comprobación previa de que producción tiene 0 casos. Tus otras dos opciones son peores por
lo que dices: una deja la API abierta y la otra deja el centro atascado sin salida.

Pero antes de escribirla, mídeme una cosa que tú mismo apuntas: cuántos tests vecinos montan
un curso planificado sin curso activo. Si son dos o tres, se arreglan y ya. Si son veinte, esa
regla está prohibiendo un estado que el sistema produce a diario y entonces no la quiero sin
entender por qué. Dime el número antes de tocarla.

Y que la pantalla no dé un error técnico: si alguien intenta proponer un niño a un curso de un
centro sin curso activo, que le diga que primero hay que activar el curso, no un P0002.

Lo bueno de tu medición es PA1, y quiero que quede escrito con esas palabras en la decisión:
el centro que crea la plataforma nace con su curso activo, así que el camino por el que Jose
va a crear ANAIA no pasa por «Activar» y ese centro no puede nacer vacío. Era lo que me
preocupaba y queda descartado.»

## Lo que queda escrito con esas palabras (PA1, medido en la CI del #575 sobre fb59bf95)

El centro que crea la plataforma nace con su curso activo, así que el camino por el que Jose va
a crear ANAIA no pasa por «Activar» y ese centro no puede nacer vacío.

## Hecho

- El número, antes de escribir la regla: 1 (PA3). Producción: 0 de 4 matrículas vivas sin curso activo (solo
  lectura, control 25006).
- La regla: c69e75a4 (punto 4 de 20270228120000), con su comprobación previa; PA3 invertido y PA4 nuevo.
- La pantalla: f472b595, «El centro aún no tiene curso activo. Primero hay que activar el curso, en Cursos.».
- La frase de PA1 está en la spec y en esta decisión.
