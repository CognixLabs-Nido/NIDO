# 2026-11-30 · D11 de cerrar-curso-completo cayó sin usar lo mutado: se mide por qué

Decisión del 2026-11-30, tras ver caer «D11» de `cerrar-curso-completo` en dos mutaciones (M3 y M11) de la
cuenta a medias que no tocan nada de lo que ese fichero usa. Literal:

«3 · Y no dejes sin medir que D11 de cerrar-curso-completo cayera en M3 y M11 sin usar nada
de lo mutado. Un test que cae por una causa que no conocemos puede PASAR por la misma causa
el día que importe, y D11 es justo el caso del corte a 1000 filas que cerramos la semana
pasada. Mide por qué. Si es que no es determinista, es un defecto de esa defensa y se
arregla donde esté, no se tapa.»

Lo medido (2026-11-30, rama de medida desde main): «niños activos» de `getEstadoRollover` pasa del límite
de 8 s de `authenticated` (statement timeout) en 6 de 21 ejecuciones. Con estadísticas viejas tras meter
muchas matrículas de golpe, el planificador recorre `ninos` entera por cada matrícula evaluando su policy
(83,6 s en la consulta equivalente); con estadísticas al día, 127 ms. Sin bloqueos.

Lo que se decidió después, literal (2026-11-30):

«3 · D11 en su propio PR, después del #560, con la función SECURITY DEFINER. Y que quede
escrito que no es solo un test lento: con un centro grande, a la directora la pantalla de
pasar de curso le da error. Nada de ANALYZE en el test.»

## Hecho

En el #562, migración `20270219120000` (sin aplicar a 2026-12-01; la aplica Jose). Ensayada en producción el 2026-12-01, terminada en RAISE: LF y CRLF iguales, aplicada dos veces salta la guarda de entrada. La lectura de los niños activos va por `ninos_activos_del_curso` (SECURITY DEFINER), sin ANALYZE en ningún test.
