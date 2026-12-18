import type { SupabaseClient } from '@supabase/supabase-js'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

/**
 * Las tarjetas de la pantalla del aula (decisiones del 2026-12-18), en su orden. Sin contadores. «Comida» pasó a
 * «Pase rápido», con los cuatro momentos y la siesta dentro (decisión 7 del mismo día): siguen siendo seis.
 */
export const TARJETAS_DEL_AULA = [
  'asistencia',
  'servicios',
  'familias',
  'autorizaciones',
  'pase-rapido',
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
