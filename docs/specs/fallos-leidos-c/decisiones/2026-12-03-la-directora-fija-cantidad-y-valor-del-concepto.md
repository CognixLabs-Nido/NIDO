# 2026-12-03 · La directora fija la cantidad y el valor del concepto de cobro

Literal (Jose):

«hay cosas como el comedor que son mas de una vez, y otras que son una vez. PEro que la
directora pueda modificar cantidad y valor»

Literal (usuario): «La directora fija la cantidad Y el valor. Mide primero si ya puede cambiar
el valor hoy: si ya puede, solo falta la cantidad; si no, entran las dos.»

Caso: `asignacion_concepto.cantidad_default` (defecto 1); ningún escritor la manda y
`generar_recibos_mes` multiplica por ella.

## Medición (valor hoy, 2026-12-03)

- El VALOR ya lo fija hoy: `fijarImportePropio` (pantalla «Importes propios», ImportesPropios.tsx)
  escribe `importe_override_centimos` en la asignación, en todo concepto fijo mensual o diario, y
  `porcentaje_override_bp` en un descuento con base. El esporádico no pasa por el motor: se cobra
  en una línea de recibo que Dirección teclea con su cantidad y su precio.
- La CANTIDAD no la fija nadie: ningún escritor manda `cantidad_default` (app: asignarConcepto,
  asignarConceptoFamilia; base: proponer_asignaciones, reproponer_asignaciones,
  fijar_asignaciones_concepto, privado.poner_mensual) ni hay pantalla que la cambie.
- En la función VIVA `generar_recibos_mes` la cantidad solo multiplica en los MENSUALES
  (`GREATEST(cantidad_default,1)`); en los DIARIOS, como el comedor, se ignora y la cantidad son
  los días del parte. Producción: 15 asignaciones vivas, todas con cantidad 1 (9 mensuales,
  6 diarias).
- Por tanto entra solo la cantidad, y solo tiene efecto en los conceptos mensuales.

## Hecho

Medido: el valor ya lo fijaba (`fijarImportePropio`). Entra la cantidad: `fijarCantidadAsignacion` (1 a 99) y `CantidadPropia` en `ImportesPropios`, en los conceptos mensuales y fijos. En `20270226120000_fix_lo_que_queda_censo_c` (PR #572): `asignacion_concepto.cantidad_default` sin DEFAULT; las cuatro funciones de asignaciones escriben 1.
