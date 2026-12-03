# 2026-12-03 · Lo apuntado fuera del censo (origen de las líneas, los tres dudosos y la cuenta de Auth) va en un PR corto justo detrás del #572

Decisión del responsable, literal (2026-12-03):

«#572 listo. Lo que has apuntado como «fuera del censo» en los puntos 2, 3 y 4 no se queda apuntado: va en un PR corto justo detrás, que es pequeño y lo cierra de verdad.

- lineas_recibo.origen, que tú mismo llamas el más serio: una línea que teclea Dirección queda marcada como «automático». Es la forma (d) y es de dinero.
- Los tres dudosos: matriculas.estado, usuarios.idioma_preferido y acuses_alta.metodo sin ningún escritor.
- El borrado de cuentas en Auth: si fallan a la vez el borrado y la anonimización, la cuenta deja de aparecer en cuentas_auth_huerfanas. Eso es una cuenta perdida sin que nadie lo vea, así que lleva aviso de plataforma como los otros.»

## Hecho

PR #573, migración `20270227120000_fix_lo_apuntado_fuera_del_censo`: `lineas_recibo.origen`, `matriculas.estado`, `usuarios.idioma_preferido` (y `handle_new_user` sin «es» de reserva) y `acuses_alta.metodo` sin DEFAULT; el motor escribe «automatico» y el esporádico y el re-giro «manual»; el aviso de plataforma `cuenta_auth_sin_borrar` en `borrarCuentasDeAuth`. Detalle en `docs/architecture/rls-policies.md`, «Lo apuntado fuera del censo C».
