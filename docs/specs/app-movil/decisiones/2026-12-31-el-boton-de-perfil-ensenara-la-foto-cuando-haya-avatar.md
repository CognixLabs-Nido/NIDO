# 2026-12-31 · El botón de Perfil enseñará la foto de la persona cuando se pueda subir el avatar

- **Fecha:** 2026-12-31
- **Quién decide:** el responsable.
- **Completa a:** `2026-12-31-el-menu-inferior-lleva-iconos.md` (el icono de Perfil).

Literal:

> «El icono genérico de persona está bien para ahora. Cuando en el tramo 3 se pueda subir avatar, ese botón pasa
> a enseñar la foto de la persona y el icono queda como respaldo para quien no la tenga. Déjalo escrito en la
> decisión para que no se olvide.»

## Lo que obliga

- Hasta el tramo 3: el botón de Perfil lleva el icono genérico de persona (`person-circle`).
- En el tramo 3, con la subida del avatar (C4 de la spec del PR 2): el botón enseña la foto de quien ha entrado; el
  icono `person-circle` queda como respaldo para quien no tenga foto.

## Lo que NO cubre

- Las otras áreas tienen el mismo botón (`menus.ts` es uno solo): la foto sale también en profesora y Dirección, porque
  es el mismo componente. Que el avatar se pueda subir desde esas áreas no lo decide esto.
