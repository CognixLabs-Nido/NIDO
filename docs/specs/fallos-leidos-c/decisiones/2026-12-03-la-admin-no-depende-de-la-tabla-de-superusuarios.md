# 2026-12-03 · La admin no depende de poder leer la tabla de superusuarios

Sobre el cambio de esSuperusuario (lanza con la lectura caída), que dejaba a la admin sin cerrar el curso. Literal:

«3 · Y esto antes de seguir con esSuperusuario: dices que ahora, con esa lectura caída, la
admin ya no cierra el curso, y antes sí. Eso es el defecto inverso, y lo hemos arreglado tres
veces. La admin del centro tiene permiso propio: no debería depender de que se pueda leer la
tabla de superusuarios. Mira si la comprobación puede resolverse por su rol sin consultar esa
tabla, y que el fallo solo bloquee a quien SOLO sería superusuario. Mídelo, y si no se puede
separar, dímelo con el motivo antes de cerrarlo así.»

## El patrón: el defecto inverso, por cuarta vez (escrito a petición de Jose, 2026-12-03)

Literal: «Que tu primer commit tiraba el contexto de centro de TODO el mundo en todas las páginas con
esa lectura caída. Eso es exactamente el defecto inverso. Bien cazado, y escríbelo en la decisión: es
el cuarto que nos aparece y conviene que quede el patrón.»

Lo que pasó: `esSuperusuario` devolvía «no» con `is_superadmin` caída, y eso abría siete bloqueos
presenciales al superusuario. El primer arreglo (840f099e) la hizo lanzar `LecturaFallida`, y como la
consultan TODOS (el contexto de centro de cada página, `leerCentrosDe`, el proxy), el fallo de una
tabla que solo importa al superusuario paraba a todo el mundo: la admin sin cerrar el curso, cualquier
usuario sin ninguna página. Lo dije solo del curso; el contexto entero lo vi después.

El patrón: **una lectura que decide para UNOS POCOS, consultada por TODOS.** Al hacer que su fallo
pare, para a todos los que no la necesitaban. La pregunta antes de convertir un fallo en parada:
¿quién depende de VERDAD de esta lectura, y quién la consulta solo porque está en el camino? A los
segundos se les contesta con lo que ya es suyo (aquí, su fila propia en `roles_usuario`), y el fallo
bloquea solo a quien SOLO dependía de ella. Con la medida de quién la llama, antes del commit.

## Hecho

c0ef4bf7 (PR 1): con `is_superadmin` caída, quien tiene un rol vivo propio no es superusuario; solo quien
no tiene ninguna fila recibe `LecturaFallida`. D5b (la admin cierra el curso) restaurado.
