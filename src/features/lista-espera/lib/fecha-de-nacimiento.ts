import { localeIntl } from '@/shared/lib/locale-intl'

/**
 * La fecha de nacimiento de la lista de espera, partida para la columna «Año de nacimiento»
 * (decisión 2026-12-19): el AÑO, que es lo que decide a qué aula va el niño, y la fecha completa
 * en el formato del idioma (con el mes escrito: «1 ene 2026», «1 Jan 2026», «1 de gen. 2026»), que
 * va debajo en pequeño.
 *
 * La fecha llega como `YYYY-MM-DD` (columna `date`). El año sale del propio texto, no de un
 * `Date`; la fecha completa se construye y se formatea en UTC, así que el huso de quien mira
 * no la mueve un día (un 1 de enero no se convierte en 31 de diciembre del año anterior).
 *
 * Un valor que no es una fecha válida devuelve `null`: la celda pinta «—», igual que sin fecha.
 */
export function fechaDeNacimiento(
  fecha: string | null,
  locale: string
): { anio: string; completa: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha ?? '')
  if (!m) return null
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(anio, mes - 1, dia))
  // Date.UTC desborda en silencio (13-45 → otro día): si no vuelve el mismo día, no era una fecha.
  if (d.getUTCFullYear() !== anio || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia)
    return null
  const completa = new Intl.DateTimeFormat(localeIntl(locale), {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(d)
  return { anio: m[1]!, completa }
}
