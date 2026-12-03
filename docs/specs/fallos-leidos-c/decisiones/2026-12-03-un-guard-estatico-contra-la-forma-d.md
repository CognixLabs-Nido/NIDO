# 2026-12-03 · Un guard estático contra la forma (d)

Literal:

«Un guard estático que impida que vuelva la forma (d): que un campo del que dependa algo no
pueda traer valor por defecto sin estar declarado, igual que hiciste con rutas-de-subida.»

## Hecho

`src/test/rls/forma-d-en-la-columna.rls.test.ts` (los 65 DEFAULT que quedan, cada uno con su categoría y motivo, y los 14 quitados) y `src/test/guards/forma-d-en-zod.test.ts` (los 5 `.default(` de zod declarados). PR #572.
