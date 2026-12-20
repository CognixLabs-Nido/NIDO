# 2026-12-20 · No se devuelve el despliegue anterior: Jose solo hace la prueba de después

Decisión del responsable, literal:

> «No devolvemos el despliegue anterior. El control negativo ya lo tienes medido en V1 con la 11.1.0, y tocar
> producción para repetirlo no añade nada que compense. Jose hace solo la prueba de después. Si no aparece el
> evento, entonces sí hablamos de qué más medir.»

Sustituye a «Jose provoca el error de servidor dos veces»: cuando llegó esa decisión, producción ya tenía la
11.28.0 (despliegue de `3f45d430`, 2026-12-20 20:06:31Z).

## Lo que obliga

- Jose abre `/es/admin/ninos/no-es-un-uuid` con su sesión de admin, una vez. En Sentry debe aparecer, una sola
  vez, `LecturaFallida: No se pudo leer (getNinoById): invalid input syntax for type uuid…`.
- Si no aparece, no se toca nada: se habla de qué más medir.
- El control negativo es V1 del simulacro (run 50549640288, 11.1.0 congelando: no llega).
