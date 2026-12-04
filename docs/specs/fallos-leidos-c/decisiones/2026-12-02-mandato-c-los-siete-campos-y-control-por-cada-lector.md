# 2026-12-02 · Mandato: regla (c), los siete campos, la remesa como está, y un control positivo por CADA lector

(Escrita fuera del repo el 2026-12-02 mientras lo que describe seguía abierto; entra con su PR, `20270221120000`.)

Literal:

«1 · La (c): se cierra si quien firmó está purgado o si la familia se queda sin nadie. Tu
razón es la correcta: cubre el digital desde el primer momento y el de papel en cuanto no
queda nadie.

2 · Los siete. Cerrar tres y dejar a la vista el trazo de la firma y la dirección de la
misma persona no tiene ningún sentido: la firma es un dato biométrico y la dirección
identifica igual que el DNI.

3 · La remesa se queda como está. El fichero existe para mandarlo al banco, cada descarga ya
queda registrada, y pedir motivo en cada cobro mezcla el derecho de acceso con la operación
diaria.

Y una condición sobre el diseño, porque tocas 15 lectores y 6 funciones: control positivo
por CADA uno de los 15, con un titular no purgado, demostrando que siguen devolviendo
exactamente lo mismo que hoy. Si eso rompe el alta o la cola de cambios, Jose no puede
matricular a nadie, y eso es peor que el agujero que estamos cerrando. Si alguno no puedes
cubrir con un test, dímelo antes de cerrarlo, no después.

El arreglo del generador, adelante ya.»

Los siete campos: titular, titular_documento, titular_direccion, nombre_tecleado, firma_imagen, ip_address, user_agent.

## Hecho

Cerrada por el #567 (2607ef66, mergeado el 2026-12-02), con la migración `20270221120000`:

1. **La (c).** `privado.mandato_cerrado`: el firmante está olvidado en el centro, o la familia se queda sin nadie.
2. **Los siete campos**, bajo llave en un mandato cerrado.
3. **La remesa**, como estaba: el fichero sigue llevando el nombre, y no pide motivo.
4. **Los controles positivos.** En `mandato-titular-bajo-llave.rls.test.ts`, cada uno sobre una familia abierta, con
   salida idéntica a la lectura de service:
   - `getMandatoDelAlta`, `familiaTieneMandatoActivo`, `getAltaDocumentacion`, `getAvanceAltas` y
     `getMandatosPorRefirmar`;
   - la cola, `recolectarUsuario`, y los bytes del PDF para el tutor y para el admin.

   Los lectores que reciben el titular ya leído los cubren sus propios tests: las librerías del PDF y del export,
   `mandato-v3-servidor` y los recibos. Es la cuenta que da el cuerpo del #567.

Verificado en producción el 2026-12-03, en solo lectura: `authenticated` no lee ninguno de los siete campos de `mandatos_sepa`, no puede ejecutar `get_mandatos_remesa`, y el bucket `mandato-sepa` no tiene ninguna política SELECT.
