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

Hecho: vacío hasta entonces.
