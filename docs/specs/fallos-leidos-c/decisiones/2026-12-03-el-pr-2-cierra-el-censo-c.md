# 2026-12-03 · El PR 2: todo lo que lleva migración, en una sola, y con él se cierra el censo C

Decisión de Jose, literal:

«#571 mergeado y desplegado; main en 2dfc628c. Arranca el PR 2 con todo lo acordado:

- los 5 formularios de la forma (d) cuyo DEFAULT vive en la columna;
- resolverDesborde de beca, con su rpc atómica;
- el ERRCODE propio de get_info_medica_emergencia, para el export del artículo 15;
- el guard estático de la forma (d);
- la tabla de avisos de plataforma con su lista en el panel, y los 2 sitios que la necesitan
  (recordAttempt y alta-sin-terminar.ts:141);
- la constraint del superusuario sin filas propias;
- la constraint de roles_usuario sin acuse, que cubre el panel y las migraciones;
- y encender la parte V4 de la regla, cuando ya no quede ningún sitio sin aviso ni marca.

Todo en una migración, con su ensayo contra producción terminado en RAISE y su md5 para Jose.
Método igual: predicciones antes de mutar, control negativo por defensa y mutación por cada
una.

Con esto se cierra el censo C entero, así que cuando lo tengas listo dime también qué queda
fuera de él: lo del abogado y lo que haya quedado apuntado por el camino.»

## Hecho

Toda la lista, en el #572 (1cfc2ae5, mergeado el 2026-12-03), con la migración `20270226120000`, aplicada y
verificada en solo lectura (los 9 cuerpos con el md5 del fichero).

Lo que quedó fuera, como se pedía:

- Lo apuntado por el camino: en el #573 (6e7349d9, mergeado el 2026-12-03), con la migración `20270227120000`,
  aplicada y verificada (`2026-12-03-lo-apuntado-fuera-del-censo-va-en-un-pr-corto.md`).
- Lo del abogado: pendiente, y lo lleva Jose (`2026-12-03-lo-del-abogado-es-lo-unico-pendiente-y-lo-lleva-jose.md`).
