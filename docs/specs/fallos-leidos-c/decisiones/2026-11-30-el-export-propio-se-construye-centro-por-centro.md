# 2026-11-30 · El export propio se construye centro por centro, y el guard queda en 19

Corrige dos frases de `2026-11-30-el-export-de-una-persona-es-del-centro-desde-el-que-se-pide.md` que no podían
cumplirse las dos al pie de la letra: «/export/me no cambia» y «que el guard … baje de 29 a 18». Literal:

«2 · Opción A, 19. /export/me se construye centro por centro más los datos de cuenta, y el
test compara fila a fila contra el export de hoy con la familia de dos centros. 18 + 1, con
la lectura sin centro marcada aparte.»

## Hecho

PR #564. `/export/me` es la persona entera, de todos sus centros, con los mismos datos que hoy salvo las ausencias que
reportó (decisión del 2026-12-01, que ahora salen todas). Guard: 19.

- Tests (`src/test/rls/export-por-centro.rls.test.ts`): «/export/me: la persona recibe todo lo suyo, de sus dos centros: lo de hoy y las ausencias que reportó» (el
  resto, fila a fila contra `hoy()`), «/export/me: sus dos hijos, cada uno en su centro»; `check-lecturas-por-centro.test.ts`.
- Cada defensa, con su control negativo por mutación en la CI (una rama por mutación, predicciones escritas antes): el resultado, en el PR #564.
