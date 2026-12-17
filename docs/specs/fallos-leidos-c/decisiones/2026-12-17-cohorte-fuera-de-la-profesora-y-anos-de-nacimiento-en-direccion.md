# 2026-12-17 · «Cohorte» fuera de las pantallas de la profesora; en Dirección, «Años de nacimiento»

Literal (decisión pasada por el usuario el 2026-12-17):

«2 · Cohorte: quítalo de las dos pantallas de la profesora, como propones. A ella no le sirve
y la prueba es que Jose ha preguntado qué era. En Dirección se queda, pero renómbralo a «Años
de nacimiento» en los tres idiomas: «cohorte» tampoco se entiende ahí.»

## Hecho (2026-12-17, PR de la rama `feat/anos-de-nacimiento-y-parte-de-servicios`)

- Fuera, no escondido (`5678c5a6`): la etiqueta y los años salen de Inicio y del aula de la profesora; sus dos claves
  (`teacher.dashboard.cohorte_label`, `teacher.aula.cohorte_label`) borradas en es/en/va; `getAulasDeLaProfe` ya no
  lee `aulas_curso` (solo servía para esos años). Guard `cohorte-fuera-de-la-profesora.test.ts`; control negativo P4
  (la etiqueta devuelta a Inicio: 1 rojo, en esa pantalla).
- En Dirección (`0f708026`): «Años de nacimiento» / «Birth years» / «Anys de naixement», y el aviso de nueva aula
  «Selecciona al menos un año de nacimiento» / «Select at least one birth year» / «Selecciona almenys un any de
  naixement» (en y va dados por buenos por el usuario el 2026-12-17). Censo antes de tocar: 5 claves por idioma con
  «cohort»; export e informes, 0. La clave muerta `admin.ninos.fields.confirmar_fuera_cohorte` borrada: medido después
  (P6) que de las 557 claves construidas en ejecución ninguna puede alcanzarla.
- Las aulas de la profesora, medidas aparte (decisión `…-traducciones-buenas-sube-y-antes-mide-…`): test RLS
  `aulas-de-la-profe.rls.test.ts`.
