# 2026-12-17 · Cinco cosas de Jose como profesora: tres ya, dos de diseño después

Literal (decisión pasada por el usuario el 2026-12-17):

«Jose ha probado como profesora y hay cinco cosas. Las tres primeras van ya; las dos de diseño
las preparamos después.

URGENTE — 1 · La pantalla de familias falla.
Al entrar en una familia sale «No se ha podido leer esta página. No es que no haya nada: la
lectura ha fallado.» Ese es nuestro aviso de lectura caída, así que hay un fallo real detrás,
y es de lo que acabamos de mergear. Mídelo con la sesión real de jovimib+profe2 y el log de
la API: qué lectura falla y por qué. Arréglalo con su control negativo.

2 · «Cohorte: 2024, 2025, 2026» en la cabecera del aula. Jose no sabe qué es. Mídelo: de dónde
sale, qué significa y quién lo puso. Dime qué es antes de tocarlo; puede que tenga sentido y
solo le falte un nombre claro, o que no pinte nada ahí.

3 · Los nombres: en unos sitios pone «servicio» y en otros «Parte de servicio». Un solo nombre
en toda la app y en los tres idiomas, como hicimos con «Citas». Haz el censo primero y dime
cuántos sitios son.

DESPUÉS, y para esto quiero que me digas qué hay hoy antes de escribir nada:

4 · La pantalla del aula. Hoy tiene una fila de botones: Ver asistencia, Comida, Parte de
servicio, Fotos, Nuevo recordatorio. Jose quiere tarjetas, y que estén todas las cosas del
aula: asistencia, servicios, familias, autorizaciones y lo que falte. Dime qué pantallas de
aula existen hoy y cuáles no, para saber qué es mover y qué es crear.

5 · La agenda diaria. Literal de Jose: «es una chapuza, debes de verlo en una unica pantalla
todo, que sea facil de rellenar». Quiere:

- Todo en una sola pantalla por niño, sin pestañas.
- La comida con cinco opciones —nada, poco, medio, mucho, todo— con símbolos visibles y
  bonitos, y el sueño igual.
- Y además, desde el aula, un paso de lista rápido por cada cosa: comedor, desayuno,
  merienda, siesta. Una tabla con los nombres en la primera columna, las cinco opciones en
  cinco columnas para marcar de un clic, y una última de comentarios.
  Dime qué hay hoy de eso y qué haría falta, sin escribir código todavía.»

## Orden

1 (urgente, medir y arreglar con control negativo) → 2 (medir y contar, sin tocar) → 3 (censo y número, sin
tocar) → 4 y 5 (qué hay hoy y qué faltaría, sin escribir código).

## Hecho (2026-12-17, salvo 4 y 5)

- 1 · PR #576 (e73d0fc3): la ficha del niño se caía al leer su aula (embed a `aulas` sin FK desde `matriculas`).
- 2 · Medido y decidido (`…-cohorte-fuera-de-la-profesora-y-anos-de-nacimiento-en-direccion.md`); hecho en el PR de
  la rama `feat/anos-de-nacimiento-y-parte-de-servicios`.
- 3 · Censo (8 claves × 3 idiomas + la del export) y decidido (`…-el-nombre-unico-es-parte-de-servicios.md`); hecho
  en el mismo PR.
- 4 y 5 · PENDIENTES: spec, después.
