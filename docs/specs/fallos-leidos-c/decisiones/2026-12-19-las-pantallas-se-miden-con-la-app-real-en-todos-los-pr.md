# 2026-12-19 · Las pantallas se miden con la app real, con Playwright, en todos los PR

Decisión del responsable, literal:

> «1 · (b), la app real con Playwright. Tu propio argumento lo zanja: (a) puede decir que sale un texto que
> no sale, y hoy ya hemos cazado dos instrumentos que medían la llamada y no el dato. Pero hay una
> razón más fuerte: los diez fallos que Jose reportó en su prueba eran todos de pantalla —no salía el
> listado, no encontraba la agenda, salía un error al abrir una familia, se llamaba de dos maneras— y
> ninguno lo cazó la suite, porque en este repo nada mira una pantalla. Esa es la clase de fallo que
> más le ha costado, y es la única que no medimos.
> Empieza con Centro y Menú y los tres casos que dices, incluido el de hoy con diciembre sin plantilla.
> El job se queda para crecer, no para esas dos pantallas y ya. Y que corra en todos los PR: un guard
> que no corre siempre no es un guard.»

## Lo que obliga

- Un job nuevo del CI que levanta la base efímera, construye y arranca la app, y entra con Playwright
  como una profesora sintética con login real. Corre en TODOS los PR, sin filtro de rutas.
- Los primeros casos: Centro y Menú; en Menú, el mes sin plantilla (el caso de diciembre), la lectura
  fallida (un fallo de verdad en la base efímera, no simulado) y la plantilla negada por la RLS. «Sin
  plantilla» y «lectura fallida» tienen que verse distinto.
- El job es la casa de las medidas de pantalla que vengan: su estructura no puede estar atada a estas
  dos pantallas.
- Lo que no cubre: no sustituye a los tests RLS ni a la suite unit; mide lo que sale en pantalla.
