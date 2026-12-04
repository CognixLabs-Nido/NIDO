# 2026-12-03 · get_info_medica_emergencia lleva un ERRCODE propio; nada de comparar mensajes

Literal:

«Y el export del artículo 15: añade el ERRCODE propio a get_info_medica_emergencia, que es
lo que te desbloquea distinguirlo por código en vez de por el texto del mensaje. No quiero
un arreglo que dependa de comparar un mensaje.»

## Hecho

En `20270226120000_fix_lo_que_queda_censo_c` (PR #572): «No autorizado» con 42501 y «Niño no encontrado» con P0002. El export decide por el código (`infoMedicaDelExport` en `recolectar.ts`): 42501 es la nota, cualquier otro error para el export. Tests: `ficha-medica-codigos.rls.test.ts` e `info-medica-del-export.test.ts`. Mutado en la CI (C2): lo cazan ese test y los dos del export (`export.rls` e03 y `export-datos-sujeto`).
