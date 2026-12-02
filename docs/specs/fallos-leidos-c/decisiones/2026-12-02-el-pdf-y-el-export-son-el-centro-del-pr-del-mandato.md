# 2026-12-02 · El PDF y el export son el centro del PR del mandato; la consulta del alta sale a una función

(Escrita fuera del repo el 2026-12-02 mientras lo que describe seguía abierto; entra con su PR, `20270221120000`.)

Literal:

«Sí a las tres, y el PDF es el centro del PR, no un extra: si el documento sigue llevando
dentro el nombre, el DNI, la dirección y la firma, cerrar las pantallas es teatro. Lo mismo
el export: cerrar la lectura en pantalla y dejar el export abierto no cierra nada.

Y sacar la consulta de la página del alta a una función está bien por sí solo, aparte de
para testearla: una lectura escrita dentro de una página es una lectura sin defensa posible.
Que devuelva exactamente lo mismo que hoy, comparado contra la consulta actual.

Tres cosas que quiero medidas, porque son las que dejarían el arreglo en nada:

- La ruta firmada del bucket: si el PDF se puede seguir bajando por su URL después de
  cerrarlo, no hemos cerrado el documento, solo el botón. Mídelo con una ruta ya emitida y
  con una nueva.
- get_mandatos_remesa llamada a pelo por un admin, que tú mismo dices que hoy devuelve el
  nombre sin pasar por el fichero: después del cambio tiene que negarse.
- Y el control positivo de los 15, incluidos los 11 que no leen ninguno de los siete. Si
  alguno se rompe, el alta deja de funcionar y eso es peor que el agujero.

Adelante. Cuando tengas el ensayo y el md5, me lo pasas.»

Hecho: vacío hasta entonces.
