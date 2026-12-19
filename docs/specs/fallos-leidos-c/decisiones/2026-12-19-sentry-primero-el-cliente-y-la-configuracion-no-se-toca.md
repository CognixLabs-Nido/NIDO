# 2026-12-19 · Sentry: primero la parte del cliente, y la configuración no se toca hasta saber por qué se descarta

Decisión del responsable, literal:

> «Sí, empieza el PR desde main con la parte del cliente: está medida, el arreglo es de código y no depende de
> nadie. La del servidor entra en el mismo PR cuando sepamos por qué.»

> «No cambies la configuración de Sentry hasta que sepamos por qué se descartan.»

Con el dato que la acompaña, medido por Jose en Sentry (organización NIDO03, proyecto nido, últimos 14 días):
Total Errors 2, Accepted 0, Filtered 2, Rate Limited 0, Invalid 0; ningún Inbound Filter activado; el DSN del
proyecto termina en el mismo identificador que lleva producción.

## Lo que obliga

- Este PR lleva la captura de los límites de error (`LimiteSeccion` y el `error.tsx` común), medida con el
  receptor falso: un error del navegador recogido por un límite no llegaba a Sentry.
- `src/shared/lib/sentry/opciones.ts` y `next.config.ts` no cambian en este PR hasta saber por qué Sentry
  cuenta como «Filtered» los dos eventos que llegaron.
- La parte del servidor entra en este mismo PR cuando se sepa la causa.
