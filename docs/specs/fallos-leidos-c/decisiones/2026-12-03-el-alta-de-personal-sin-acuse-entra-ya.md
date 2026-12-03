# 2026-12-03 · El alta de personal sin acuse: se mide y se cierra ya, en el PR 1, con su guard

Decisión de Jose, literal:

«Lo de las 3 cuentas sin consentimiento no lo dejes para después: la de la admin del 19-10 es
posterior a la tabla, así que hay un camino de alta de personal que no registra la
aceptación. Es el MISMO defecto que acabas de cerrar en crearTutorDirecto, por otra puerta, y
tenerlo abierto mientras cerramos el otro no tiene sentido.

Mídelo ahora: qué camino creó esa cuenta y por qué no registró nada. Si el arreglo es código,
entra en el PR 1 con el resto. Y ponle la red que falta: un guard que impida crear una cuenta
de personal sin su acuse, igual que el que has puesto para la versión.

Lo que no decido yo es qué hacer con la cuenta de la admin que ya existe y lleva desde
octubre operando sin haber aceptado nada: eso se lo pregunto a Jose cuando me digas si se le
puede pedir al entrar o hace falta otra pieza.»

## La medida (2026-12-03, producción en solo lectura, control 25006)

- La cuenta de la admin (alta 2026-10-19): sin invitación (0 filas en `invitaciones` para su email), metadatos
  solo `email_verified` (sin `nombre_completo`: no la creó la app), `last_sign_in_at` NULL → **no ha entrado nunca**.
- `audit_log`: `usuarios INSERT` sin autor a las 22:43:19 y, 77 s después, `roles_usuario INSERT` + `UPDATE` con
  `actor_sistema = system:migracion_superusuario`. Es `20261023120100_feat_superusuario.sql`: «ANTES DE APLICAR: crear la
  cuenta de la directora en Supabase (Authentication → Users → Add user…)» y la migración le da el rol de admin de CEI
  Ejemplo al retirar el del superusuario. Camino: panel de Supabase + migración. Ninguno pasa por `registrar_consentimiento`.
- En la app, todo rol pasa por `dar_rol_de_invitacion` (accept-invitation, cuenta-a-medias) o `crear_o_anadir_a_familia`.
  Con acuse: la cuenta nueva al aceptar (y deshace si falla), terminar la cuenta a medias (solo con acuse), y
  crearTutorDirecto (desde hoy). SIN mirarlo: `acceptPendingInvitationCore` (B8, cuenta ya existente): «no necesita
  consents: ya los dio al registrarse» — una coincidencia, falsa justo para estas cuentas.
- Pedirlo al entrar: hoy no hay nada que lo pida (`necesitaReconsentimiento` sin llamadores). La base ya deja que la
  propia persona lo registre con su sesión (`privado.puede_consentir`: términos y privacidad, sin niño). Falta la pieza:
  la puerta al entrar y su pantalla. Es código, sin migración, y es la misma pieza que el re-consentimiento por versión.

## Hecho

Lo que siguió lo decidió Jose ese mismo día (opción B): `2026-12-03-la-puerta-del-acuse-al-entrar.md`, con su Hecho.
