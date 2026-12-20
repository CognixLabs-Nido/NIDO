# 2026-12-20 · La premisa P4 del simulacro se arregla y se queda

Decisión del responsable, literal:

> «Bien cazado. Que quede escrito en el PR con esas palabras: la premisa P4 dependía del mismo fallo que el check
> tiene que detectar, así que con una versión mala el check habría dicho «falla una premisa» y nos habría
> mandado a revisar el instrumento en vez de Sentry.
>
> El arreglo de P4 se queda, como dices. Y cuando revientes los dos commits de la mutación, confirma que la
> vuelta da verde con la P4 nueva y que el lock y «mcp» quedan idénticos byte a byte.»

## Lo que obliga

- El cuerpo del PR #591 dice, con esas palabras, que P4 dependía del mismo fallo que el check tiene que detectar.
- El arreglo de P4 (`a2cef6af`, `scripts/ci/sonda-vercel.mjs`) es permanente: no se revierte con la mutación.
- Tras revertir los dos commits de la mutación: el run del simulacro en verde con la P4 nueva (las dos sondas
  miradas), y `package.json`, `package-lock.json` y `src/shared/lib/sentry/opciones.ts` idénticos byte a byte a
  los de antes de la mutación.
