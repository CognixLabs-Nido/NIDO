# 2026-11-30 · El cinturón de borrar se afina: persona real es haber entrado o tener un rol que no venga de esta invitación

Decisión del 2026-11-30. Corrige el criterio de `2026-11-30-la-cuenta-a-medias-borrar-lleva-cinturon.md` («tuvo
un rol vivo en algún momento»), que dejaba sin salida a S3 (alta fallida, el rol de ese alta sin retirar,
bloqueada, sin aceptación). Literal:

«2 · El callejón de S3 no lo acepto. Que una cuenta a medias no la pueda arreglar nadie
desde la app es exactamente de donde venimos; que ahora al menos se vea no me basta, y
"avisa a soporte" es dejarlo a medias. Afina el cinturón en vez de ensancharlo: la señal de
"persona real" no es tener una fila en roles_usuario, es haber ENTRADO alguna vez, o tener
un rol que NO venga de esta invitación. Con eso, S3 —que nunca entró y cuyo único rol es el
de este alta fallida— se puede borrar sin tocar la protección de R17. Mídelo: R17 sigue
negándose, S3 se borra, y el control negativo de los dos.»

## Hecho

Migración `20270212120000_feat_altas_de_profe_sin_terminar.sql` (md5 del fichero fc1f24dd9e59c3fb8dc7c770439aa80f), ensayada en producción (acaba en RAISE) y aplicada a mano por Jose el 2026-11-30; leída después en solo lectura: los cuerpos de `cuentas_a_medias`, `personal_bloqueado` y `es_superusuario_cuenta` con el md5 del ensayo, sus permisos y la migración registrada. PR #560.

El cinturón es `cuentaYaUsada` (`src/features/auth/lib/cuenta-a-medias.ts`), en el servidor y leído aparte de la
regla: ha entrado, es superusuario (`es_superusuario_cuenta`) o tiene un rol que no viene de esta invitación
(`tieneRolAjenoAInvitacion`). En `src/test/rls/cuenta-a-medias.rls.test.ts`: «P1b: el cinturón, por su lado: E, E2, SC, SS y el superusuario usadas; S3 y SD
no»; R17 sigue negándose («R17: la cuenta real que perdió su rol en otro centro (entró y tuvo rol) no se borra», con
«R18» y «R19»); S3 se borra («R20: S3 (nunca entró y su único rol es el de este alta) se borra»). Controles negativos:
el cinturón con el criterio de antes (cualquier fila) tumba P1b y R20 (M20); sin cada pata, P1b (M21, M22); sin
regla y sin cinturón a la vez, R17, R18 y R19 borran (M23).
