# 2026-11-30 · D11: el filtro por centro es el arreglo; sin parche de planificador salvo prueba

Fecha: 2026-11-30. Decisión del usuario, literal:

> «1 · El filtro por centro (tu punto 2) es el arreglo de verdad, no un extra: esa consulta no tiene ningún motivo para
> recorrer los niños de los demás centros. Hazlo y mide otra vez con el peor plan forzado y un centro de tamaño realista
> para una escuela infantil —cien o doscientos niños, no mil—, con la base global grande alrededor. Si con el filtro el
> peor plan ya queda en milisegundos y plano aunque la base crezca, NO quiero el enable_nestloop = off: un parche de
> planificador dentro de una función es deuda que un día se degrada sin que nadie lo vea. Solo lo acepto si me
> demuestras que con el filtro todavía hace falta.
>
> 2 · Y antes de eso, contéstame una cosa: ¿esa consulta recorría los niños de otros centros solo para descartarlos, o
> alguno podía llegar a influir en el RESULTADO? Si lo que cambia al poner el filtro es solo el coste, es rendimiento.
> Si cambia lo que la pantalla muestra o lo que cuenta, entonces es un agujero del multicentro y eso va antes que todo
> lo demás. Mídelo, no lo razones: la misma consulta con y sin filtro, con niños de otro centro alrededor, y me dices
> si las filas que salen son exactamente las mismas.»

## Orden

1. Primero la pregunta 2, medida: con y sin filtro, con niños de otro centro alrededor, ¿las mismas filas?
2. Después el filtro, medido con el peor plan forzado, un centro de 100–200 niños y la base global creciendo.
   `enable_nestloop = off` queda fuera salvo que la medida demuestre que con el filtro sigue haciendo falta.

## Hecho

En el #562, migración `20270219120000` (sin aplicar a 2026-12-01; la aplica Jose). Ensayada en producción el 2026-12-01, terminada en RAISE: LF y CRLF iguales, aplicada dos veces salta la guarda de entrada. Pregunta 2, medida en la BD efímera (sonda `mide/d11d`): sin estado incoherente, con y sin filtro salen exactamente las mismas filas (150, mismo md5, cinco escalones, tres máquinas); con el estado de antes (un niño de otro centro con matrícula activa en el curso), sin filtro sale (151) y con filtro no. En producción ese estado no existe (0, medido el 2026-12-01) ni se puede crear (`20270214120000`, `20270215120000`). Sin `enable_nestloop = off`.
