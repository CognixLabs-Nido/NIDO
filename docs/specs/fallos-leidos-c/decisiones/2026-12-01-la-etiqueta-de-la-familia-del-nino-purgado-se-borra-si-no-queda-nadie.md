# 2026-12-01 · La etiqueta de la familia de un niño purgado se borra si no queda nadie en ella

(Escrita fuera del repo el 2026-12-01, a propósito: el PR #564 no se tocaba, ni el doc, para no reiniciar la CI.
Entra en el repo en el PR del hilo de familias. El 2026-12-01 el orden cambió: D11 (#562) antes que este PR,
`2026-12-01-d11-antes-que-la-etiqueta-y-el-filtro-es-obligatorio.md`. El 2026-12-02, con el #562 listo: «Después,
la etiqueta de la familia, midiendo primero».)

Literal:

«Y sí, el hilo de familias es un defecto, aunque pequeño, y lo quiero en el PR siguiente. La
diferencia que lo convierte en defecto es ésta: el nombre del niño en lo fiscal se conserva
por decisión y está BAJO LLAVE, solo accesible dejando constancia del motivo. La etiqueta
de la familia se ve en pantallas normales. Así que si el niño purgado era hijo único, sus
apellidos quedan deducibles a la vista de cualquiera con acceso al centro, mientras que los
mismos apellidos en la factura están cerrados. Eso no se sostiene.

La regla que quiero medir y, si se confirma, aplicar: si después de la purga no queda en esa
familia ningún niño sin purgar ni ningún tutor con datos, la etiqueta de la familia se borra
también. Si quedan hermanos activos o un tutor con sus datos, la etiqueta es de ellos y se
queda.

Mídelo antes de escribir nada: qué pantallas muestran hoy la etiqueta de una familia cuyo
único niño está purgado, y quién las ve. Y la aserción en el test, que ya tienes el fixture
con dos niños purgados.

Eso después del PR del cobro cruzado, que es dinero y lleva esperando.»

## Orden

1. PR #564: cerrar (mutaciones, CI, listo.sh) sin tocar nada más.
2. PR del cobro cruzado de centro.
3. PR del hilo de familias: medir primero (pantallas que muestran `familias.etiqueta`, quién las ve,
   con una familia cuyo único niño está purgado); aserción en `export-por-centro.rls.test.ts` sobre los
   dos niños purgados del fixture; la nota de `vinculo-purgado.md` a `rls-policies.md`; la regla solo si
   la medida la confirma. Hecho (2026-12-02): medido primero (ensayo en producción acabado en RAISE): la etiqueta de una familia cuyo único niño
   está purgado la lee Dirección (admin, directora y superusuario) en `familias`, `sujetos_bloqueados`,
   `sujetos_retencion` y `audit_log`; la profe y los tutores de otras familias, no. Pantallas, leídas en el código:
   «Familias», la ficha de la familia y el filtro del historial de recibos; con filas fiscales, recibos, mandatos y
   becas; «Cuotas», no. La regla, con la contrapartida de `2026-12-02-la-etiqueta-va-bajo-llave-antes-de-borrarse.md`,
   en `20270220120000` (aplicada y registrada por Jose el 2026-12-02; verificada en solo lectura). La aserción sobre los
   dos niños purgados, en `export-por-centro.rls.test.ts`; la nota del vínculo purgado, en `rls-policies.md` («El niño
   purgado y su familia»).

## Hecho

Cerrada por el #566 (797949f6, mergeado el 2026-12-02), migración `20270220120000`. El detalle está en el punto 3 de
«Orden», arriba.
