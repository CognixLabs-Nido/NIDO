# 2026-12-03 · La constraint «el superusuario no tiene filas propias», al PR 2

Literal:

«Y sí, la constraint del superusuario al PR 2: que un superusuario no tenga filas propias hoy
es coincidencia, y llevamos todo el día convirtiendo coincidencias en garantías. Si mañana
alguien le da un rol de profe al superusuario, tu separación deja de funcionar sin que nadie
se entere.»

Medido el 2026-12-03 (solo lectura): 1 superusuario en platform_admins, 0 filas vivas suyas en roles_usuario.

## Hecho

En `20270226120000_fix_lo_que_queda_censo_c` (PR #572): `roles_usuario_sin_superusuario` y `platform_admins_sin_roles` (23514, HINT `superusuario_con_rol`). Test: `superusuario-sin-roles.rls.test.ts`; mutado en la CI (C5), 2 rojos.
