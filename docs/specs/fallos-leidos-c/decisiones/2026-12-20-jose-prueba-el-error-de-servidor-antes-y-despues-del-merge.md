# 2026-12-20 · Jose provoca el error de servidor dos veces: antes y después del merge del #590

Decisión del responsable, literal:

> «La prueba de producción, bien pensada. Jose va a hacerla dos veces: antes del merge, para ver que NO llega, y
> después, para ver que sí.»

## Lo que obliga

- Antes del merge del #590 (producción con @sentry/nextjs 11.1.0), Jose abre `/es/admin/ninos/no-es-un-uuid`: en
  Sentry NO debe aparecer el `LecturaFallida` de `getNinoById`.
- Después del merge y del despliegue, lo mismo: debe aparecer una sola vez.

## Sustituida

Cuando llegó, producción ya tenía la 11.28.0. Jose solo hace la prueba de después:
`2026-12-20-no-se-devuelve-el-despliegue-jose-solo-prueba-despues.md`.
