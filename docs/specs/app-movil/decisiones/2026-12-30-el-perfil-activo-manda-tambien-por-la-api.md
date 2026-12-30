# 2026-12-30 · El perfil activo manda también a través de la API

- **Fecha:** 2026-12-30
- **Quién decide:** el responsable.
- **Sigue a:** `2026-12-28-la-profesora-madre-entra-como-familia-y-el-cambio-de-perfil-va-abajo.md` y
  `2026-12-28-las-8-consultas-de-familia-se-cierran-en-el-mismo-pr.md`.

Literal:

> «El perfil activo manda: en la app, una profesora-madre que entra como familia ve lo de sus hijos y nada del
> aula. Lo que sujetan los cierres de la web tiene que valer igual a través de la API.»

## Lo que obliga

- Cada ruta de familia de la API pasa por los mismos cierres que su página de la web, no por una copia.
- Los cierres que hoy viven en una página (`page.tsx`) salen a una función que usan la página y la ruta.
- Cada ruta de familia tiene su test con la profesora-madre (cabecera `x-nido-perfil`) y su mutación.
