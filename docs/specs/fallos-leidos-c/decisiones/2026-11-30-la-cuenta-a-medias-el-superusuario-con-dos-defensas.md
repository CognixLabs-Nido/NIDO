# 2026-11-30 · La cuenta a medias: el superusuario, con dos defensas

Decisión del 2026-11-30, tras ver que el cinturón de borrar solo reconocía al superusuario cuando la cuenta no
tenía ninguna fila de rol (por `cuenta_ha_operado`), y dejaba a la regla como única defensa en el resto. Literal:

«Cierra el hueco del superusuario, aunque cambie la migración. Jose no ha aplicado nada
todavía, así que un md5 nuevo no me cuesta nada: una vuelta de ensayo. Lo que no acepto es
que la única defensa contra borrar la cuenta de un superusuario sea la regla. Esa cuenta es
la de Jose; si la regla falla un día, el daño no tiene vuelta. Dos defensas, como en todo
lo demás, y el control negativo correspondiente.

Si para eso hace falta una función SQL nueva, hazla y me das el md5 nuevo con su ensayo.

El punto 4 lo doy por cerrado con lo que has medido.»

## Hecho

Migración `20270212120000_feat_altas_de_profe_sin_terminar.sql` (md5 del fichero fc1f24dd9e59c3fb8dc7c770439aa80f), ensayada en producción (acaba en RAISE) y aplicada a mano por Jose el 2026-11-30; leída después en solo lectura: los cuerpos de `cuentas_a_medias`, `personal_bloqueado` y `es_superusuario_cuenta` con el md5 del ensayo, sus permisos y la migración registrada. PR #560.

Función nueva `public.es_superusuario_cuenta(usuario)`, solo del servidor (ensayo: con el superusuario de producción
`true`; una sesión, 42501). Las dos defensas: la regla (`NOT EXISTS platform_admins`) y el cinturón, que la consulta
siempre. En `src/test/rls/cuenta-a-medias.rls.test.ts`: «P1: … no marca a … SS», «P1b: … SS y el superusuario usadas» y «R24: la del superusuario (con el
rol de su propia invitación, nunca entró) no se borra». Control negativo: sin la pata del cinturón, solo cae P1b
(M24b); sin la de la regla, solo P1 (M25); sin las dos, R24 borra su cuenta (M26).
