# 2026-12-20 · Las 6 entradas de tailwind se miran cuando el lock ya salga de la misma versión

Decisión del responsable, literal:

> «Lo de las 6 de tailwind que main no tiene y tú y la CI sí: déjalo medido como está, con su «sin medir», y
> míralo cuando el lock ya se genere con la misma versión; puede que desaparezca solo.»

## Lo que obliga

- No investigar ahora por qué main no tiene las 6 entradas `inBundle` de `@tailwindcss/oxide-wasm32-wasi`: queda
  «sin medir».
- Volver a mirarlo cuando el lock se genere ya con la versión de npm fijada.
