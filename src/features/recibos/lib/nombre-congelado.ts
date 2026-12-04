/**
 * El nombre congelado de las líneas de un recibo, por niño (decisión del 2026-12-01). La línea que un centro emite al
 * niño que ya se fue a otro lleva su nombre y apellidos tal como eran al salir (`lineas_recibo.nino_nombre`, lo pone la
 * base): la ficha del niño ya es de otro centro y no se lee. Las demás líneas lo llevan NULL y su nombre sale de la
 * ficha, como siempre.
 */
export function nombresCongelados(
  lineas: ReadonlyArray<{ nino_id: string | null; nino_nombre: string | null }>
): Map<string, string> {
  const nombres = new Map<string, string>()
  for (const l of lineas) {
    if (l.nino_id != null && l.nino_nombre != null) nombres.set(l.nino_id, l.nino_nombre)
  }
  return nombres
}
