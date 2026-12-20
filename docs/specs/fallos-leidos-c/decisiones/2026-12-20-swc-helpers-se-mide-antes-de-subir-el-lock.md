# 2026-12-20 · `@swc/helpers` se mide antes de subir el lock

Decisión del responsable, literal:

> «Y una cosa que no es ruido y la mencionas de pasada: con el lock nuevo deja de instalarse @swc/helpers 0.5.21,
> el anidado en next-intl. Eso es un cambio real de dependencias. Mide si algo lo usa y qué pasa sin él, antes
> de subir el lock. Si resulta que no lo usa nadie, dilo con el dato.»

## Lo que obliga

- Antes de subir el lock, medir quién usa `next-intl/node_modules/@swc/helpers` 0.5.21 y qué pasa sin él, y dar
  el dato.

## Medido (2026-12-20)

- En el lock de main es `"peer": true, "optional": true`: peer opcional (`>=0.5.17`) de
  `next-intl/node_modules/@swc/core` 1.15.33. Nadie lo declara como dependencia.
- Ningún fichero de código de `next-intl`, `next-intl-swc-plugin-extractor`, `use-intl` ni `src/` lo importa
  (`require(`, `from ` o `import(` de `@swc/helpers`): 0 ficheros.
- Traza de Node sobre `next-intl/plugin` aplicado como en `next.config.ts`, con el 0.5.21 todavía instalado: se
  resuelve `@swc/core` (control: el camino que podría pedirlo sí se carga) y `@swc/helpers` se resuelve 0 veces.
- Lo que pasa en un build sin él lo mide la CI de este PR: `npm ci` con el lock nuevo no lo instala y luego
  construye (`Typecheck, Lint, Test`, Pantallas y el simulacro).
