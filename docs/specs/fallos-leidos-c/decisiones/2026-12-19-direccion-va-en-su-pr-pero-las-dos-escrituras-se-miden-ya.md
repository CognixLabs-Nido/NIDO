# 2026-12-19 · Las pantallas de menús de Dirección van en su propio PR; las dos escrituras se miden ya

Decisión del responsable, literal:

> «2 · Dirección: su propio PR, el siguiente, porque no es el mismo arreglo. Pero dos de las tres no son
> como las demás y las quiero medidas AHORA, no en el PR siguiente:
> · «Los días negados salen como un mes en blanco sobre el que guardar escribiría»: ¿puede ese guardado
> borrar o pisar días que sí existen y que la pantalla no vio? Mídelo.
> · crear-plantilla-mensual: si no ve el borrador que ya existe, crea otro. ¿Cuántos puede llegar a
> crear, y qué pasa con el que había?
> Eso no es leer mal, es escribir sobre lo que no se leyó, que es justo el tipo de las tres premisas de
> «no pisa». Si de la medición sale que puede pisar datos reales, se cierra en este PR y no espera.
> Si no puede, al siguiente con su razón escrita.»

## Lo que obliga

- La lectura de Dirección (`getPlantillasCentro`, `getPlantillaMes`) va al PR siguiente.
- Se miden ahora: (1) si el guardado del editor sobre un mes leído en blanco puede borrar o pisar días
  que existen; (2) cuántos borradores puede crear `crear-plantilla-mensual` y qué pasa con el que había.
- Si alguna puede pisar datos reales: se cierra en este PR. Si no: al siguiente, con la razón escrita
  aquí.

## Lo que salió de la medición (ensayo contra producción, 2026-12-19, sujetos sintéticos, acabado en RAISE)

Ninguna de las dos puede pisar datos reales. **Van al PR siguiente, con esta razón.**

**El guardado del editor.** Manda solo los días que se tocaron y hace un `upsert`; no hay `DELETE` en el código
ni política de borrado en `menu_dia`.

- **Borrar: no puede.** Un `DELETE` de la admin sobre los días de la plantilla borra 0 filas.
- **El «mes en blanco» con las políticas vivas: no se da.** La lectura de la plantilla y la de sus días llevan
  el mismo predicado (`pertenece_a_centro OR es_admin` sobre el mismo centro). Por eso nadie ve la plantilla
  sin sus días. Medido: admin y profesora ven 1 plantilla y 2 días; la admin de otro centro y una cuenta sin
  rol ven 0 y 0.
- **Forzándolo** con una política RESTRICTIVE que niega leer `menu_dia`, la admin ve 1 plantilla y 0 días.
  Si entonces escribe sobre un día que existe, el `upsert` da 42501 y el día sigue intacto. Lo que lo impide es
  Postgres: `ON CONFLICT DO UPDATE` comprueba la lectura de la fila que ya hay. Es una garantía, no una
  coincidencia de políticas.
- Profesora, admin de otro centro y cuenta sin rol: 42501, sin cambio. Control positivo: la admin que ve el
  día lo cambia.

**`crear-plantilla-mensual`.**

- **Con las políticas vivas, el borrador que hay se ve** (la lectura devuelve 1) y se devuelve ese.
- **Forzando que no se vea**, la inserción con `RETURNING id` (el `.select('id')` de la acción) da 42501 y no
  crea nada. La misma inserción sin leer el id (`RETURNING 1`) sí crea un segundo borrador. Esa garantía
  vive en el `.select('id')`, no en una regla.
- **Sin ocultar nada:** no hay índice único para borradores; el único es para las publicadas. Un segundo
  borrador del mismo mes entra junto al primero. Es lo que dejan dos pestañas o dos admins pulsando a la
  vez: uno más por cada llamada simultánea, sin tope en la base. El botón se deshabilita mientras crea, pero
  solo en esa pestaña.
- **Qué pasa con el que había:** sigue intacto, con sus días (medido: los 2 días siguen ahí). No se pisa nada.
- **Sin medir:** que, con dos borradores, la lectura `maybeSingle` de la acción falle y que, desde entonces,
  crear ese mes dé «no se pudo leer».
- **Producción hoy:** 0 borradores, 1 plantilla publicada con 2 días.

Ensayo y salidas en `~/nido-logs/21/direccion-escrituras/` (predicciones escritas antes; `salida-4.log`).
