# 2026-12-02 · El cierre de la ventana lo ejecuta Jose, paso a paso, con lo que tiene que salir dicho de antemano

(Escrita fuera del repo el 2026-12-02 y copiada aquí al cerrarse lo que describía, con la de la ventana de las URLs firmadas.)

Literal:

«Una cosa del procedimiento, para que no lo diseñes y luego no se pueda ejecutar: tú no
escribes en producción, y copiar los tres PDFs en el bucket es escribir en producción. Así
que el procedimiento tiene que estar pensado para que lo ejecute Jose desde su terminal o
desde el panel, paso a paso, con la verificación de cada paso, igual que las migraciones.

Tres ficheros: que sean tres pasos que él pueda pegar y comprobar, no un script tuyo que
toque su Storage. Y dime de antemano qué tiene que salir en cada paso para saber que fue
bien.»

## Hecho

los tres pasos los ejecutó Jose el 2026-12-02, cada uno con lo que tenía que salir dicho de antemano y ensayado antes en la base efímera (el paso 2, además, en producción con RAISE). Los comandos salen de `src/test/rls/pasos-pdf-mandato.mjs` en la rama de ensayo, que no se mergea.

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02), con la migración `20270222120000`.
