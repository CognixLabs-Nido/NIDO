# 2026-12-17 · Traducciones buenas, sube y abre el PR; antes, mide la clave borrada y las aulas de la profesora

Fecha: 2026-12-17. Rama `feat/anos-de-nacimiento-y-parte-de-servicios`.

## La decisión, literal

> Las cuatro traducciones por buenas. Sube la rama y abre el PR contra main.
>
> Dos cosas que has afirmado sin medirlas del todo, y van en esta misma rama:
>
> 1 · Has BORRADO admin.ninos.fields.confirmar_fuera_cohorte porque «no la usa ningún código». Si
> la buscaste con un grep del nombre entero, eso no lo sabes: una clave construida en ejecución
> —t('admin.ninos.fields.' + algo), un nombre armado por trozos— no sale en ese grep y la
> pantalla se queda sin texto. Mídelo: busca construcciones dinámicas de claves en todo src/
> con su recuento exacto, y si hay alguna que pueda alcanzar esa clave, devuélvela. Si no hay
> ninguna, dilo con el número y queda borrada.
>
> 2 · Esta me importa más. Dices que getAulasDeLaProfe ya no lee aulas_curso. En el #576 el arreglo
> fue justo que matriculas ya no apunta a aulas sino a aulas_curso, y en el #575 cerramos que
> la profesora vea solo su centro. Tu control negativo —devolver la etiqueta a Inicio— prueba
> que la etiqueta no está, no que las aulas se sigan leyendo bien.
> Mide las dos cosas, con control negativo cada una:
> · que la profesora sigue viendo SUS aulas, las mismas que antes del cambio;
> · que no ve ni una que no sea suya, ni de otro centro.
> Si al quitar esa lectura el filtro se apoya ahora en otra cosa, escribe en el PR en qué se
> apoya.
>
> Lo del guard de «parte de servicio» que sigue en el test porque el mensaje viene de la base: bien
> dejado, sin migración. Pero escríbelo en el PR como lo que es: si ese mensaje llegara alguna vez
> a la pantalla, saldría el nombre viejo. Así no se nos olvida el día que haya migración.
>
> Y el «Hecho» de las decisiones que cierra este PR, escríbelo en la rama antes de subir, como
> dices.

## Hecho (2026-12-17, salvo las mutaciones y la CI)

- 1 · La clave borrada: 557 claves construidas en ejecución en src/ (de 4124 llamadas); 1 alcanza
  `admin.ninos.fields.*` (`InfoMedicaFields.tsx:49`, `fields.${name}` con `name` entre los 6 campos médicos); 232 opacas
  (la clave viene del servidor); `confirmar_fuera|fuera_cohorte` en todo el repo: 0. Queda borrada.
- 2 · Las aulas de la profesora: la lectura de `aulas_curso` nunca filtró (un aula sin tramo salía con `[]`). El filtro
  se apoya, antes y ahora, en `profes_aulas` (`profe_id`, sin `fecha_fin`, sin `deleted_at`), el aula viva y del centro
  pedido (`aula.centro_id`) y la RLS (`profes_aulas_self_select`: `profe_id = auth.uid()`). Test RLS
  `aulas-de-la-profe.rls.test.ts` (`5fc958ef`): las mismas aulas que da la regla calculada aparte (A1, A6; A1 una vez
  con dos asignaciones), ni la de otra profesora aunque la RLS se la deje leer (admin de Y), ni las de otro centro
  aunque la RLS le devuelva las de los dos.
- PENDIENTE: el verde en la CI y las mutaciones (quitar el filtro de centro, el de `profe_id`, y la asignación abierta),
  que necesitan la base de la CI y una rama `mut/` con su permiso.
