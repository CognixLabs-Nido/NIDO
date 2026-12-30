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
