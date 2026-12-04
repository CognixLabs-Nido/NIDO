# 2026-12-02 · La etiqueta va bajo llave antes de borrarse

Respuesta a la medida del punto 4 de `2026-12-02-la-etiqueta-se-borra-aunque-haya-recibos-y-la-identidad-sigue-por-datos-bloqueados.md`.

Literal:

«1 · Sí, la etiqueta bajo llave antes de borrarla, tu opción 1. Es exactamente la
contrapartida que pedía el punto 4: no perder la trazabilidad del recibo y a la vez no
dejar unos apellidos a la vista. Adelante con eso en este PR, con sus controles.

Y corrige en la decisión las dos premisas que has desmentido: el nombre congelado en la
línea del recibo solo existe para el niño que cambió de centro, y la vía de datos
bloqueados nunca ha devuelto nada fiscal. Escríbelo medido, que yo las daba por ciertas.

2 · El mandato va en su propio PR, inmediatamente después de este, y no a una lista de
pendientes: con fecha y en el orden escrito. Razón: toca remesas y pantallas, y mezclarlo
arriesga los dos; pero es más grave que la etiqueta, porque ahí lo que queda a la vista es
el DNI de una persona que pidió el olvido, y eso es un dato de identificación, no un nombre
de conveniencia.

Déjalo apuntado fuera del repo como los otros, y en ese PR quiero: los campos del titular
purgado bajo llave con constancia del motivo, qué pantallas y qué parte de las remesas
dejan de leerlos, y si la remesa puede seguir generándose sin ellos. Eso último mídelo
antes de proponer nada: si la remesa necesita el nombre del titular para el fichero del
banco, la solución no es borrarlo sino cerrarlo con constancia.

El arreglo de la etiqueta se sostiene solo, así que sigue con él.»

## Las dos premisas corregidas, medidas

Ensayo en producción del 2026-12-02 acabado en RAISE (familia cuyo único niño y única tutora con cuenta se purgan por
el camino real; recibo con una línea del niño; mandato v2 registrado por la admin con `registrar_mandato_sepa`;
lecturas con la sesión de la admin):

1. **El nombre del niño no está congelado en la línea del recibo.** `lineas_recibo.nino_nombre` lo escribe solo el
   trigger `privado.lineas_recibo_nombre_congelado`, y solo cuando el niño de la línea es de OTRO centro que el recibo
   (lo toma de `privado.salidas_de_centro`). Para cualquier otro niño la línea apunta a `ninos` por `nino_id`. Medido:
   tras la purga, la admin lee en la línea `ninos.nombre = '[borrado]'` y `nino_nombre = NULL`.
2. **La vía de datos bloqueados nunca ha devuelto nada fiscal.** `ver_datos_bloqueados` → `privado.contenido_bloqueado`
   devuelve, del niño: firmas, autorizaciones, consentimientos, acuses de alta, firmas de documentos, firmas de la
   ficha, medicación administrada y lecturas de la ficha; del usuario: firmas, consentimientos, acuses, firmas de
   documentos y de la ficha. Ni recibos, ni líneas, ni mandato, ni familia. Medido con motivo registrado: ningún
   apartado nombra a la tutora, al titular ni a la familia.

## Hecho

`20270220120000` (aplicada y registrada por Jose el 2026-12-02; verificada en solo lectura:
registrada, md5 de las tres funciones, triggers, sin privilegios para las sesiones). La etiqueta se copia a
`privado.etiquetas_familia_bloqueadas`, pasa a '[borrado]' y se redacta en `audit_log`; `ver_datos_bloqueados` la
devuelve con motivo (apartado `etiqueta_familia`, con la familia) por el niño y por el tutor purgados. Ensayo en
producción acabado en RAISE, LF y CRLF iguales. Tests: `etiqueta-familia-purgada.rls.test.ts` y
`export-por-centro.rls.test.ts`.

Cerrada por el #566 (797949f6, mergeado el 2026-12-02).
