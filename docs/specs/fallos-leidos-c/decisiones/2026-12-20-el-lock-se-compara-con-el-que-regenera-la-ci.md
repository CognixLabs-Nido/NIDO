# 2026-12-20 · El lock de la 11.28.0 se compara con el que regenera la CI

Decisión del responsable, literal:

> «Las seis entradas de tailwind que te mete el lock: mira si el lock queda igual al regenerarlo en la CI. Si tu
> npm local escribe cosas que el de la CI no, eso se nos va a repetir en cada actualización; dime si pasa y con
> qué número de entradas, y lo cerramos.»

## Lo que obliga

- Regenerar `package-lock.json` en la CI con el npm de la CI, desde el mismo `package.json`, y compararlo con
  el subido: si difiere, decir cuántas entradas y cuáles.
