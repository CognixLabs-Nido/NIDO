import type { Idioma } from '../i18n/idioma'

/** El locale de `Intl` de cada idioma de la app (el valenciano, con el del catalán). */
const INTL: Record<Idioma, string> = { es: 'es-ES', en: 'en-GB', va: 'ca-ES' }

/** Día y hora de un instante, en Madrid. */
export function fechaYHora(iso: string, idioma: Idioma): string {
  return new Intl.DateTimeFormat(INTL[idioma], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Madrid',
  }).format(new Date(iso))
}

/** Hoy en Madrid, `AAAA-MM-DD` (para comparar con las fechas de una medicación, como `MedicacionFicha` en la web). */
export function hoyMadrid(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Europe/Madrid',
  }).format(ahora)
}

/** Un día sin hora (`AAAA-MM-DD`) en largo, leído y escrito en UTC para que no cambie de día (la ficha médica bloqueada). */
export function diaLargo(dia: string, idioma: Idioma): string {
  return new Intl.DateTimeFormat(INTL[idioma], { timeZone: 'UTC', dateStyle: 'long' }).format(
    new Date(`${dia}T00:00:00Z`)
  )
}

/** Un instante con fecha media y hora corta, en Madrid (quién ha leído la ficha médica, como la web). */
export function instante(iso: string, idioma: Idioma): string {
  return new Intl.DateTimeFormat(INTL[idioma], {
    timeZone: 'Europe/Madrid',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso))
}

/** El día de la agenda como lo dice la web (`formatearFechaHumano`): «martes, 12 de enero». */
export function diaDeLaSemana(dia: string, idioma: Idioma): string {
  const [y, m, d] = dia.split('-').map(Number)
  return new Intl.DateTimeFormat(INTL[idioma], {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)))
}

/** Otro día, `dias` antes o después (a las 12:00 UTC, sin saltos por el cambio de hora; `offsetDias` de la web). */
export function otroDia(dia: string, dias: number): string {
  const [y, m, d] = dia.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  dt.setUTCDate(dt.getUTCDate() + dias)
  return dt.toISOString().slice(0, 10)
}

/** El mes y el año, «enero de 2027», en el idioma de la app (la cabecera del calendario). */
export function nombreDelMes(anio: number, mes: number, idioma: Idioma): string {
  return new Intl.DateTimeFormat(INTL[idioma], {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(anio, mes - 1, 15, 12)))
}

/** Los días de la semana en corto, de lunes a domingo (la cabecera de la rejilla del calendario). */
export function semanaCorta(idioma: Idioma): string[] {
  const fmt = new Intl.DateTimeFormat(INTL[idioma], { timeZone: 'UTC', weekday: 'short' })
  // El 4 de enero de 2027 es lunes.
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2027, 0, 4 + i, 12))))
}

/** Un importe en céntimos, en euros (`formatEuros` de la web): «320,00 €», «€320.00». */
export function euros(centimos: number, idioma: Idioma): string {
  return new Intl.NumberFormat(INTL[idioma], {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(centimos / 100)
}

/** El período de un recibo, «Diciembre 2026» (`formatPeriodo` de la web: el mes con mayúscula y el año). */
export function periodoDelRecibo(anio: number, mes: number, idioma: Idioma): string {
  const m = new Intl.DateTimeFormat(INTL[idioma], { timeZone: 'UTC', month: 'long' }).format(
    new Date(Date.UTC(2000, mes - 1, 15, 12))
  )
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${anio}`
}

/** Una fecha en largo, en Madrid (desde cuándo está la domiciliación, como la web: `dateStyle: 'long'`). */
export function fechaLarga(iso: string, idioma: Idioma): string {
  return new Intl.DateTimeFormat(INTL[idioma], {
    timeZone: 'Europe/Madrid',
    dateStyle: 'long',
  }).format(new Date(iso))
}
