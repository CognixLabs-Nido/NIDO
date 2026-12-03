# 2026-12-02 · El PDF y el export son el centro del PR del mandato; la consulta del alta sale a una función

(Escrita fuera del repo el 2026-12-02 mientras lo que describe seguía abierto; entra con su PR, `20270221120000`.)

Literal:

«Sí a las tres, y el PDF es el centro del PR, no un extra: si el documento sigue llevando
dentro el nombre, el DNI, la dirección y la firma, cerrar las pantallas es teatro. Lo mismo
el export: cerrar la lectura en pantalla y dejar el export abierto no cierra nada.

Y sacar la consulta de la página del alta a una función está bien por sí solo, aparte de
para testearla: una lectura escrita dentro de una página es una lectura sin defensa posible.
Que devuelva exactamente lo mismo que hoy, comparado contra la consulta actual.

Tres cosas que quiero medidas, porque son las que dejarían el arreglo en nada:

- La ruta firmada del bucket: si el PDF se puede seguir bajando por su URL después de
  cerrarlo, no hemos cerrado el documento, solo el botón. Mídelo con una ruta ya emitida y
  con una nueva.
- get_mandatos_remesa llamada a pelo por un admin, que tú mismo dices que hoy devuelve el
  nombre sin pasar por el fichero: después del cambio tiene que negarse.
- Y el control positivo de los 15, incluidos los 11 que no leen ninguno de los siete. Si
  alguno se rompe, el alta deja de funcionar y eso es peor que el agujero.

Adelante. Cuando tengas el ensayo y el md5, me lo pasas.»

## Hecho

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02), con las migraciones `20270221120000` y `20270222120000`:

- **El PDF.** Ninguna sesión tiene SELECT en el bucket. La ruta `/mandato-sepa/[id]` sirve los bytes con service role
  y responde 403 si el mandato está cerrado.
- **Las URLs ya emitidas.** Se cerraron moviendo los tres PDF de producción
  (`2026-12-02-la-ventana-de-las-urls-firmadas-se-mide-y-se-cierra.md`).
- **El export.** En un mandato cerrado sale sin los siete campos y sin `documento_path`.
- **La consulta del alta.** Sacada a `getMandatoDelAlta`, con su control positivo idéntico a la lectura de antes.
- **`get_mandatos_remesa`.** Un admin que la llame directamente recibe 42501.
- **Los controles positivos por lector.** En `mandato-titular-bajo-llave.rls.test.ts`.

Verificado en producción el 2026-12-03, en solo lectura: `authenticated` no lee ninguno de los siete campos de `mandatos_sepa`, no puede ejecutar `get_mandatos_remesa`, y el bucket `mandato-sepa` no tiene ninguna política SELECT.
