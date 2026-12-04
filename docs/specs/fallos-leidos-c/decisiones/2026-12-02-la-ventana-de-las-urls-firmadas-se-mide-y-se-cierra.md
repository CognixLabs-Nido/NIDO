# 2026-12-02 · La ventana de las URLs firmadas se mide y se cierra; vale para cualquier bucket con SELECT de sesión

(Escrita fuera del repo el 2026-12-02 y copiada aquí al cerrarse lo que describía porque describe una ventana todavía abierta. Entra en el repo cuando esté cerrada.)

Literal:

«Lanza las dos mediciones. Es barato y sin ellas no podemos afirmar que el documento está
cerrado, que es justo lo que este PR dice que hace.

Y ten presente el volumen al decidir: en producción hay 3 mandatos. Si Storage no recorta
el plazo y mover el objeto invalida la URL, cerrar la ventana es mover tres ficheros y
actualizar tres rutas. Con ese tamaño no hay discusión: se hace. Rotar el secreto JWT solo
si la medición dice que mover el objeto no invalida nada.

Y apunta en la decisión que esto no es solo del mandato: cualquier bucket donde una sesión
tenga SELECT tiene la misma ventana, porque cualquiera puede firmar una URL a diez años
desde la consola del navegador y no queda registro. No lo abras ahora, pero que esté
escrito con lo que midas, porque el día que cerremos otro documento vamos a necesitar esta
misma medida.

Lo demás, sigue y me pasas listo.sh con las mutaciones.»

## El alcance: no es solo el mandato

En cualquier bucket donde una sesión tenga SELECT, esa sesión puede firmar desde la consola del navegador una URL con la duración que quiera. Una URL emitida no pasa por la RLS al bajarse, como midió S3 de la sonda anterior, y Storage no deja registro de la firma en la base. El día que se cierre otro documento hay que repetir esta medida y este cierre. Aquí no se abre.

## Lo que se midió

En la base efímera del CI (run 46883850274), con la versión de Storage del CI (74 migraciones; producción tiene 80):

- Una sesión con SELECT firma una URL de 10 años, y también de 100, sin recorte, y la URL baja. El token es HS256 con payload {exp, iat, scope, url}: va atado a la RUTA (bucket/ruta), no al objeto.
- Quitar la SELECT no corta una URL ya emitida (200).
- Mover el objeto, o copiarlo y borrar el viejo, la corta (400).
- Si vuelve a haber un objeto en la ruta vieja, la URL vieja lo sirve (200). Cerrar es dejar la ruta vieja vacía; si alguien vuelve a subir algo ahí, se sirve lo nuevo, no el PDF borrado.
- Rotar el secreto JWT no hace falta: copiar y borrar invalida.
  Como la versión de Storage no es la de producción, el procedimiento comprueba lo mismo en producción: una URL de la ruta vieja firmada antes del paso 3 tiene que dar 400 después.
  Para cualquier otro bucket con SELECT de sesión vale lo mismo: la ventana dura lo que quiera quien firma, y se cierra quitando la SELECT y moviendo (copiar y borrar) cada objeto que haya que cerrar.

## Hecho

Cerrada el 2026-12-02. Jose copió los tres PDF a una ruta nueva en su misma carpeta (API de Storage), aplicó `20270222120000` (la fila pasa a nombrar la ruta nueva, por `privado.cambiar_ruta_pdf_mandato`) y borró los viejos. En el paso 3, en producción, una URL de cada ruta vieja firmada justo antes de borrar dio 200 antes y 400 después. Verificado en solo lectura: 3 objetos en el bucket, 0 sin mandato, los 3 mandatos con su ruta nueva y su objeto, 3 cambios en `audit_log` sin el titular. La rotación del secreto JWT no hizo falta.

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02), con la migración `20270222120000`.

## Lo que se sabía antes de medir

- Producción tiene 3 mandatos, los 3 con PDF y 3 objetos en el bucket. Ninguno está cerrado hoy.
- `mandato_sepa_objeto_defensa` (20270204120000) no deja hacer UPDATE de un objeto del bucket a nadie salvo postgres, así que `move` no es posible. Lo posible es copiar a una ruta nueva, borrar el viejo (service_role puede) y cambiar `documento_path`, que la fila protege (`mandato_sepa_firma_inmutable`; el cambio necesita la llave de postgres). Por eso la sonda mide también copiar y borrar (V9).
