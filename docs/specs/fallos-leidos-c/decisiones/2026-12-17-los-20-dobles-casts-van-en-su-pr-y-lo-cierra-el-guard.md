# 2026-12-17 · Los 20 dobles casts van en su propio PR, y lo que lo cierra es el guard

Literal (decisión pasada por el usuario el 2026-12-17, en respuesta a «¿los quito en un PR
aparte, después de este, o los añado al #576?»):

«Corrijo lo que te dije: no hay ninguna prisa de hoy, eso me lo inventé yo. Lo que manda es
que esté TODO resuelto antes de que Jose pueda enseñarlo, porque tal como está es una
chapuza. Así que no partimos por urgencia, partimos por tema.

Los 20 van en su propio PR, justo después del #576, y por esta razón: son dos trabajos
distintos con dos redes distintas. El #576 es un fallo concreto con su control negativo ya
medido; los 20 casts son un patrón que necesita su propio guard y su propio control. Mezclarlos
hace que ninguno de los dos se revise bien.

Y ese PR no es «quitar los 20»: lo que lo cierra es la red. Primero el guard que impida que
entre el 21 —prohibido el doble cast sobre el resultado de una lectura de la base, que es el
que has medido que apaga el typecheck—, y luego los 20 que ese guard marque. Control negativo:
metes uno a propósito y el guard se pone rojo. Si alguno resulta legítimo, va a la lista del
guard con su motivo escrito y con el recuento exacto, como las marcas de entre-centros.

Muy bien medido lo de distinguir «as Tipo» de «as unknown as Tipo» en vez de contar los 138:
eso es lo que convierte el problema en algo acotado.»

## Hecho (2026-12-17)

PR #577 (`fix/doble-cast-lecturas`), subido en dos pasos.

- **La red primero.** `scripts/check-doble-cast-lecturas.mjs` prohíbe `as unknown as` sobre el
  resultado de una lectura de la base (`.from()` / `.rpc()`). Una marca `// doble-cast: <motivo>`
  lo permite, con el recuento exacto en el test: **1 marca**. El test fija además en **23** los
  `as unknown as` que no son de lecturas: es la red contra las formas que el guard no reconoce.
- **El rojo, medido en la CI** (run 50012848949, solo el commit del guard): el paso «Guard doble
  cast sobre lecturas» en rojo con **20 problemas**, los mismos fichero:línea que el censo.
- **Los 20:** 17 sin cast (el tipo sale de la consulta), 2 rpc `jsonb` a un `as` simple, y 1
  legítimo y marcado: `rolesDelSujetoParaExport` (select dinámico del catálogo del export).
- **El verde, medido en la CI** (run 50013748646): 9/9, typecheck incluido, y el guard con
  «24 `as unknown as`: 1 sobre lectura con su motivo, 23 que no son de una lectura; 0 problemas».
- **Control negativo (local):** un doble cast metido sobre una lectura en `get-aulas.ts` pone el
  guard en rojo; un `as unknown as` nuevo fuera de lecturas pone el test en rojo (24 ≠ 23).

Lo que justifica el trabajo entero: dos de esos casts escondían el «Nombre null» en el informe
(el PDF y su detalle, cuando el niño no tiene primer apellido y `ninos.apellidos` es NULL). Un cast
que apaga al typecheck no solo tapa roturas futuras: tapaba una que ya estaba saliendo impresa.
