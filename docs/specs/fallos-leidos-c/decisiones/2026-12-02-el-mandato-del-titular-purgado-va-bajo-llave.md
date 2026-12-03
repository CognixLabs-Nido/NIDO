# 2026-12-02 · Los datos del titular purgado del mandato van bajo llave — PR propio, INMEDIATAMENTE después del de la etiqueta

(Escrita fuera del repo el 2026-12-02 mientras lo que describe seguía abierto; entra con su PR, `20270221120000`.)

Literal: ver `docs/specs/fallos-leidos-c/decisiones/2026-12-02-la-etiqueta-va-bajo-llave-antes-de-borrarse.md`,
punto 2 («El mandato va en su propio PR, inmediatamente después de este…»).

Medido el 2026-12-02 (`~/nido-logs/19/etiqueta/contrapartida/`): tras la purga de la tutora, la admin lee sin motivo
`mandatos_sepa.titular`, `nombre_tecleado` y `titular_documento` (K3, K3b, K3c true). La profe 0 filas.

En ese PR:

1. MEDIR PRIMERO: ¿la remesa (pain.008, `src/app/[locale]/admin/remesas/[id]/xml/route.ts`, `get_mandatos_remesa`)
   necesita el nombre del titular para el fichero del banco? Si lo necesita, no se borra: se cierra con constancia.
2. Los campos del titular purgado bajo llave, con constancia del motivo (vía `ver_datos_bloqueados`).
3. Qué pantallas y qué parte de las remesas dejan de leerlos.
4. Si la remesa puede seguir generándose sin ellos.

## Hecho

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02), con la migración `20270221120000`. Los cuatro puntos:

1. Medido: la remesa necesita el nombre del titular. Así que no se borra: se cierra
   (`2026-12-02-el-nombre-del-titular-no-se-borra-se-cierra-y-la-remesa-no-sale-sin-deudor.md`).
2. En un mandato cerrado (`privado.mandato_cerrado`), los siete campos del titular van bajo llave. Se abren con
   motivo por `abrir_mandato_bloqueado`, y `ver_datos_bloqueados` muestra el apartado `titular_mandato`.
3. Las pantallas leen el titular por `titular_mandatos(ids)`, que no devuelve los cerrados. La ruta del PDF responde
   403, y el export sale sin los siete campos.
4. La remesa se sigue generando con el nombre: `get_mandatos_remesa` solo la ejecuta `service_role`.

Verificado en producción el 2026-12-03, en solo lectura: `authenticated` no lee ninguno de los siete campos de `mandatos_sepa`, no puede ejecutar `get_mandatos_remesa`, y el bucket `mandato-sepa` no tiene ninguna política SELECT.
