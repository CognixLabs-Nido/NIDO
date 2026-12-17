# 2026-12-17 · Sube la rama, y mientras corre la CI las tres cosas vistas van en commits de esta misma rama

Literal (decisión pasada por el usuario el 2026-12-17, en respuesta a «¿Subo la rama
`fix/nombre-null-y-unknown-as` y abro el PR contra main?»):

«Sube la rama y abre el PR contra main ya, para que la CI valide el typecheck que no has medido.

Dos apuntes de lo que has medido:

· Bien visto lo del orden. Yo te dije «el mismo Nombre null» y no era el mismo: en el #577 era
un PDF y salía «null» impreso; aquí es React y no se pinta. El fallo era otro. Que quede
escrito así en el PR, porque la próxima vez que aparezca un «apellidos: string» hay que medir
qué pasa, no suponerlo.
· Tus dos números fallados: 12 y 25. Que vayan en el PR con el número que predijiste al lado.

Y mientras corre la CI, las tres cosas que has visto no se apuntan: van en commits de ESTA
misma rama.

1 · Los 37 «apellidos: string» escritos a mano. Mídelos: de esos 37, cuántos leen una columna
que de verdad puede ser NULL, y de esos, qué sale hoy en cada sitio (impreso, ordenado, o
nada). Ciérralos todos. No quiero una lista de 37 para revisar más adelante.

2 · Esta es la seria. «Si la lectura falla, la pantalla dice 0 niños en vez de avisar» es la
forma (1) del censo C, la que dimos por cerrada entera en el #571. Si queda una, el censo no
estaba cerrado. Que no sea solo ese sitio: barre todo src/ buscando lecturas cuyo error no
se mira y que acaban pintando un vacío, con el recuento exacto, y ciérralas. Si el censo
tenía un hueco, quiero saber por qué la regla de lint no lo cazó y que la regla lo cace.

3 · La ventana de 6 líneas del guard. Mide si hoy hay algún sitio con dos llamadas a menos de 6
líneas, donde una marca pueda acreditar la llamada que no es. Si lo hay, ata la marca a su
llamada.

Es público y ninguna de las tres da acceso ni lectura de lo ajeno, así que se pushea normal.»

## Hecho (2026-12-17)

- Subida la rama y abierto el PR #578 contra main. El cuerpo dice que no era el mismo «Nombre
  null» (PDF que imprimía «null» en el #577; aquí React, y el fallo era el orden) y lleva los dos
  números fallados con su predicción: 12 (predije 10) y 25 (predije 23).
- 1 · Los «apellidos: string» escritos a mano eran 35 al medirlos (34 en src + 1 fixture), no 37.
  17 mentían (NULL alcanzable) → `string | null`; 1 literal de tipo → `string | null`; 17 decían
  verdad (`?? ''` en la frontera, comprobada en cada una). Qué salía con un NULL: impreso «… null»
  en 9 sitios, la tarjeta de la agenda se CAÍA (`.charAt`, M6), filtros de búsqueda con «null»,
  y nada en los coercidos. En producción hoy 0 de 4 niños sin apellidos. Cerrado todo en
  `136083b1`: helper único `nombreCompleto`/`iniciales`, y el guard `check-apellidos-null` en la
  CI (0 problemas; 7 protegidos, 4 usos con su motivo; M7 rojo).
- 2 · La forma (1) del censo C: barrido src/ entero, 7 lecturas exactas cuyo error no se miraba
  (6 por el helper `aplicarMatriculaActiva`, 1 por la consulta guardada en una variable). La regla
  no las cazaba porque reconocía la lectura solo por la forma de la cadena (`.from()` en su raíz),
  y el helper, la variable y el ternario la ocultaban. La regla ahora los ve (M5: 3 rojos con la
  regla vieja), y las 7 lanzan `LecturaFallida` (`eef510f8`). Un 9.º sitio fuera de la forma
  (`auth.admin.getUserById` en olvido/lib/avisar.ts:93) quedó nombrado en el PR, sin tocar.
- 3 · La ventana de 6 líneas: hay 1 marca `lectura-unknown` y en su ventana solo está su llamada.
  Ningún caso; no se ató nada.
- CI en `136083b1`: 9/9 verde; en el log, el guard nuevo (0 problemas) y los tests nuevos nombrados
  con su ✓; unit 471 ficheros / 10515 tests; `scripts/listo.sh 578` → LISTO; censo mut/sonda/ensayo: 0.
