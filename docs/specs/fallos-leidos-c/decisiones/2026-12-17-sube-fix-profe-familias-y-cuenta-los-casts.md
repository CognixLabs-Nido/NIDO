# 2026-12-17 · Sube fix/profe-familias (A rojo, luego B) y cuenta los casts que apagan al typecheck

Literal (decisión pasada por el usuario el 2026-12-17):

«1 · Sí: sube fix/profe-familias y abre el PR contra main. Primero solo el commit A, esperas su
rojo en la CI —que es el control negativo— y después el B. Bien hecho partirlo así.
Y de lo que cuentas, lo que más me importa es por qué no lo vio nadie: la página forzaba el
tipo con un cast, así que el typecheck no podía avisar, y ningún test ejecutaba esa lectura.
Eso no es de esta pantalla, es un patrón. Dime cuántos sitios más fuerzan el tipo de una
lectura con un cast así; si son pocos, se quitan en este PR, y si son muchos, me das el número
y decidimos. Un cast que apaga al typecheck es una defensa desactivada a mano.»

## Hecho (pendiente)
