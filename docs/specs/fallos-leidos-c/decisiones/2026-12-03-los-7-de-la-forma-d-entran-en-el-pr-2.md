# 2026-12-03 · Los 7 defectos de forma (d) hallados al escribir el guard entran en el PR 2 (opción B)

Literal:

«Jose ha contestado las cuatro, así que vamos con la B: los 7 en este PR y el censo C se
cierra entero.»

«Y los casos 5, 6 y 7 como ya tenías previsto.»
(5 = profes_aulas.fecha_inicio al copiar la configuración; 6 = firmas_autorizacion.metodo_firma
en medicación y recogida; 7 = consentimientos.metodo_firma en el trigger de la firma de imagen.
Código puro: mandar el valor que toca y quitar el defecto.)

## Hecho

Los 7, en `20270226120000_fix_lo_que_queda_censo_c` (PR #572), sección 7, con las 8 funciones reescritas desde su definición viva (guarda de md5 normalizado) y los escritores de la app que ya los mandan. Test: `forma-d-funciones.rls.test.ts` y `forma-d-en-la-columna.rls.test.ts`.
