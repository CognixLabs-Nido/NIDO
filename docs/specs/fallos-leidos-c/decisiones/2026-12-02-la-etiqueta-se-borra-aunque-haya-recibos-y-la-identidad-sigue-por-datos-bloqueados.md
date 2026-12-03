# 2026-12-02 · La etiqueta se borra aunque haya recibos; la identidad del deudor sigue por datos bloqueados

Respuesta a la medida de `2026-12-01-la-etiqueta-de-la-familia-del-nino-purgado-se-borra-si-no-queda-nadie.md`
(ensayo en producción acabado en RAISE: Dirección lee la etiqueta en `familias`, en `sujetos_bloqueados`, en
`sujetos_retencion` y en `audit_log`; la profe y el tutor de otra familia, no).

Literal:

«Borrarla igualmente, tu recomendación. Razón, para la decisión: la etiqueta no es un
registro fiscal, es un nombre de conveniencia de la pantalla. La identidad del deudor vive
donde ya decidimos que viva —el mandato, el tutor y el nombre congelado en las líneas del
recibo, todo bajo llave con constancia del motivo—, así que conservar la etiqueta a la vista
durante años no sostiene ninguna obligación y sí mantiene unos apellidos que pidieron el
olvido.

Y corrige la premisa de la decisión con lo que has medido: no es «deducible a cualquiera con
acceso al centro», es Dirección —admin, directora y superusuario—. La profe y los tutores de
otras familias no lo ven. La asimetría que me importaba sigue en pie y es la que justifica
el arreglo: Dirección lo ve en pantallas normales sin dar un motivo, y el nombre del niño en
lo fiscal exige motivo registrado.

Cuatro cosas en el arreglo:
1 · La etiqueta a [borrado] cuando no quede ningún niño sin purgar ni ningún tutor con
datos, igual que ya se hace con el nombre del niño.
2 · Su copia en audit_log redactada también, por tu principio de que nada vive más en el
log que en su tabla.
3 · Lo dispara tanto la purga del niño como la del tutor, el que deje la familia sin nadie.
4 · Y mídeme esto, que es la contrapartida: con la etiqueta borrada, Dirección sigue
pudiendo recuperar la identidad por la vía de datos bloqueados dejando constancia del
motivo. Si esa vía no la da, no estamos cerrando un dato: estamos perdiendo la
trazabilidad de un recibo, y eso no.

Controles: positivo, una familia con un hermano activo o con un tutor con datos conserva su
etiqueta intacta; negativos, uno por cada pata. Y lo de siempre: predicciones antes de
mutar, ensayo en producción que acaba en RAISE y el md5 del fichero commiteado.»

## Corrección de la premisa

La decisión del 2026-12-01 decía «deducible a la vista de cualquiera con acceso al centro». Medido: solo
Dirección (admin, directora, superusuario; RLS de `familias` = `es_admin(centro_id)`). La profe y los tutores
de otras familias leen 0 filas, y 42501 en las funciones de datos bloqueados y retención.

## Hecho

las cuatro cosas en `20270220120000` (aplicada y registrada por Jose el 2026-12-02). El punto 4
se midió antes y la vía no daba la identidad (ver la corrección de premisas en
`2026-12-02-la-etiqueta-va-bajo-llave-antes-de-borrarse.md`); por eso la etiqueta va bajo llave antes de borrarse.
Controles: positivos (hermano vivo, tutor con datos, cuenta viva sin datos) y una mutación por pata, en el PR.

Cerrada por el #566 (797949f6, mergeado el 2026-12-02).
