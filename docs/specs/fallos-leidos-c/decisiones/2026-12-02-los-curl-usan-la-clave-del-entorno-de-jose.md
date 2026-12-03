# 2026-12-02 · Los curl del cierre de la ventana usan la clave del entorno de Jose, nunca escrita

(Escrita fuera del repo el 2026-12-02 y copiada aquí al cerrarse lo que describía, con las otras dos del cierre de la ventana.)

Literal:

«Una condición del paso 1 y del 3: los curl usan $SUPABASE_SERVICE_ROLE_KEY del entorno de
Jose, que ya la tiene cargada por direnv. Ni la clave escrita en el comando, ni en un
fichero, ni en el mensaje que me pases. Si el comando no funciona así, dímelo antes de
escribirlo.

Lo demás, bien planteado. Espero la sonda.»

## Hecho

los comandos leen `$SUPABASE_SERVICE_ROLE_KEY` del entorno (`direnv exec`), por la cabecera `apikey` y con `printf` en `<(…)`. El paso 0 de Jose (un GET del bucket, 200) midió que esa cabecera basta; el ensayo del CI usó una clave `sb_secret_` como la suya.

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02), con la migración `20270222120000`.
