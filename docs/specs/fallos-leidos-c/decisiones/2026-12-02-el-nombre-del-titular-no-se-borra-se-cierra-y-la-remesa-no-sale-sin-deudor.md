# 2026-12-02 · El nombre del titular no se borra, se cierra; la remesa no sale sin deudor

(Escrita fuera del repo el 2026-12-02 mientras lo que describe seguía abierto; entra con su PR, `20270221120000`.)

Literal:

«Ninguna de las tres vías. No vamos a vaciar el nombre, así que no hay que medir si el banco
lo acepta: la pregunta desaparece.

Lo que has medido ya decide:

- El nombre del titular lo usa la remesa, así que NO se borra. Lo que cambia es quién lo
  lee: deja de ser legible por Dirección en pantalla sin dar un motivo, y el servidor lo
  sigue usando para generar el fichero. Eso es exactamente «bajo llave con constancia del
  motivo», no «borrado».
- El DNI del titular y el nombre tecleado no entran en la remesa, así que esos dos van bajo
  llave sin tocar el cobro.

Y añade un defecto propio que has destapado y que tampoco necesita al banco: el generador
saca el fichero con <Nm></Nm> vacío en vez de pararse. Un fichero sin deudor no sirve, lo
acepte el banco o no, así que la remesa tiene que negarse a generarse y decir qué titular
falta. Control negativo: con el nombre vacío no se produce fichero.

Sigue con eso: ensayo en producción, md5 y los controles de siempre.»

## Hecho

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02), con la migración `20270221120000`:

- El nombre del titular no se borra: en un mandato cerrado, las sesiones ya no lo leen, y la remesa lo sigue usando
  desde el servidor.
- `titular_documento` y `nombre_tecleado` van bajo llave con los otros cinco campos.
- El generador: si algún mandato cobrable no tiene el nombre del titular, la remesa no se genera y la respuesta dice
  qué mandatos faltan. Antes salía un fichero con `<Nm></Nm>` vacío. El control negativo está en el PR.
