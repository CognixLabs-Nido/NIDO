import type { SupabaseClient } from '@supabase/supabase-js'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

/**
 * Las tarjetas de la pantalla del aula, en su orden (decisión del 2026-12-19, «el aula pasa a ocho tarjetas»: la agenda
 * la primera, y Comedor y Siesta, cada una con su pantalla). Sin contadores (2026-12-18).
 */
export const TARJETAS_DEL_AULA = [
  'agenda',
  'asistencia',
  'comedor',
  'siesta',
  'servicios',
  'familias',
  'autorizaciones',
  'fotos',
] as const

export type TarjetaDelAula = (typeof TARJETAS_DEL_AULA)[number]

/**
 * Las que se pintan: todas, salvo Familias a quien no la puede leer (`familias_del_aula`: asignación viva en el aula, en
 * cualquier categoría, o Dirección del centro). La agenda del día es la primera, con su pantalla (2026-12-19).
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

/**
 * Quién entra en las páginas del aula (decisión del 2026-12-18): Dirección (`admin`, también la directora) o profe, con
 * rol vivo en el centro DEL AULA (`contextoEnCentro(aula.centro_id)`). Cualquier otro —sin rol en ese centro, o con un
 * rol de familia—, `null`, y la página no se sirve. Sin rol por defecto: antes, quien no tenía rol en el centro pasaba
 * como 'profe'.
 */
export function rolDelPersonalDelAula(contexto: { rol: string } | null): 'admin' | 'profe' | null {
  const rol = contexto?.rol
  return rol === 'admin' || rol === 'profe' ? rol : null
}

/** A qué ficha del niño lleva la lista de Familias: la de Dirección (`/admin/ninos`) o la de la profesora. */
export function fichaDelNinoDesdeElAula(rol: 'admin' | 'profe'): 'admin/ninos' | 'teacher/ninos' {
  return rol === 'admin' ? 'admin/ninos' : 'teacher/ninos'
}

/**
 * Si quien mira puede leer Familias de esta aula: la regla de `familias_del_aula`. Dirección del centro del aula (`rol`
 * `admin`, también la directora) sí; cualquier otro, si la base dice que tiene asignación viva en el aula
 * (`es_profe_de_aula`, cualquier categoría). Si la pregunta falla, no es «no»: lanza.
 */
export async function puedeVerFamiliasDelAula(
  supabase: SupabaseClient<Database>,
  rol: string | null,
  aulaId: string
): Promise<boolean> {
  if (rol === 'admin') return true
  const { data, error } = await supabase.rpc('es_profe_de_aula', { p_aula_id: aulaId })
  if (error) throw new LecturaFallida('aula: es_profe_de_aula', error)
  return data === true
}

/**
 * Si quien mira puede publicar en el blog de esta aula: la regla de `publicaciones_insert` (decisión del 2026-12-21,
 * «las dos tipo M1b preguntando a la base en vez de repetir la regla»). Dirección del centro del aula (`rol` `admin`,
 * el `es_admin` de la política) sí; cualquier otro, si la base dice que es redactora del aula (`es_redactor_de_aula`:
 * coordinadora o profesora con asignación viva en el curso activo). Antes la página leía `profes_aulas` a mano, sin el
 * curso activo. Si la pregunta falla, no es «no»: lanza.
 */
export async function puedePublicarEnElAula(
  supabase: SupabaseClient<Database>,
  rol: 'admin' | 'profe',
  aulaId: string
): Promise<boolean> {
  if (rol === 'admin') return true
  const { data, error } = await supabase.rpc('es_redactor_de_aula', { p_aula_id: aulaId })
  if (error) throw new LecturaFallida('aula: es_redactor_de_aula', error)
  return data === true
}
