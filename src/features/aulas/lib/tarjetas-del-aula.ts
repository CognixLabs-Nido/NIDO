/** Las tarjetas de la pantalla del aula (decisiones del 2026-12-18), en su orden. Sin contadores. */
export const TARJETAS_DEL_AULA = [
  'asistencia',
  'servicios',
  'familias',
  'autorizaciones',
  'comida',
  'fotos',
] as const

export type TarjetaDelAula = (typeof TARJETAS_DEL_AULA)[number]

/**
 * Las que se pintan: todas, salvo Familias a quien no la puede leer (`familias_del_aula`: asignación viva en el aula, en
 * cualquier categoría, o Dirección del centro). La agenda del día no tiene tarjeta: va debajo, en la misma pantalla.
 */
export function tarjetasDelAula(
  base: string,
  puedeVerFamilias: boolean
): { clave: TarjetaDelAula; href: string }[] {
  return TARJETAS_DEL_AULA.filter((c) => c !== 'familias' || puedeVerFamilias).map((clave) => ({
    clave,
    href: `${base}/${clave}`,
  }))
}
