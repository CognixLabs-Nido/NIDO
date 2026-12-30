# 2026-12-28 · /messages, /citas y /reminders se comportan como familia con ese perfil, y se barre lo que queda sin efecto

- **Fecha:** 2026-12-28
- **Quién decide:** el responsable.

Literal:

> «Lo que dejaste sin medir —qué leen /messages, /citas y /reminders en su vista de familia— entra en este PR:
> con el perfil activo, esas tres tienen que comportarse como familia, no como profe. Mídelo y ciérralo aquí.»

> «Y barre en el mismo PR lo que esto deja sin efecto: el comentario de perfiles.ts, el test RLS de la app que le
> daba un solo perfil, y la frase de que la app hace lo mismo que la web en este caso.»

## Lo que obliga

- Con el perfil de familia activo, `/messages`, `/citas` y `/reminders` leen y pintan como familia. Lo que lean se
  mide en este PR, y lo que mezcle lo del aula se cierra aquí, como las 8 de `/family`.
- En el mismo PR: el comentario de `src/lib/app-movil/perfiles.ts`, el test RLS de la app que daba un solo perfil a la
  profesora-madre y la frase «la app hace de momento lo mismo que la web» para este caso.
