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

## Hecho (pendiente)
