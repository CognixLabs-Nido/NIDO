# 2026-12-02 · El ensayo de los tres pasos se pushea con nombres neutros; el paso 2, por una función con nombre y un marcador; los tres PDFs van primero

(Escrita fuera del repo el 2026-12-02 y copiada aquí al cerrarse lo que describía, con las del cierre de la ventana.)

Literal:

«1 · La (a): pushea el ensayo con nombres neutros. Lo publicado por error ya describe la
ventana, así que ese ensayo no añade nada nuevo, y en cambio la (b) haría que Jose ejecute
contra su producción unos comandos que nadie ha probado antes. Eso es exactamente lo que
pedí evitar.

2 · La (b), la función con nombre y el marcador. Es más trabajo, pero apagar un trigger a
mano es literalmente lo que la regla prohíbe, y una excepción «por una vez y tres filas» es
la que alguien copiará dentro de seis meses sin leer el motivo. Además el patrón del
marcador ya existe en esa misma función, así que no estamos inventando una puerta nueva.
Reescribe zz_firma_inmutable desde su definición viva con guarda de md5, como siempre.

Sobre lo de haber pusheado la sonda: bien reconocido y bien resuelto —rama borrada, nada
suavizado, y la regla extendida a las ramas de sonda y de mutación—. Lo que sí cambia es la
prisa: mientras los tres ficheros no se muevan, lo que está publicado describe una ventana
que sigue abierta para quien ya tuviera una URL firmada. Así que el procedimiento de los
tres PDFs pasa a ser lo primero, por delante de cerrar el #567.»

## Hecho

`20270222120000`. `privado.mandato_sepa_firma_inmutable` reescrita desde su definición viva (guarda de md5 normalizado) acepta el cambio de `documento_path`, y nada más, con el marcador `app.cambiar_ruta_pdf_mandato` = el id y sin humano; `privado.cambiar_ruta_pdf_mandato` es la única que lo pone, cerrada a sesiones y a `service_role`. Ningún trigger se apaga. El ensayo se pusheó en `ensayo/pdf-tres-pasos` y se borró después.

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02).
