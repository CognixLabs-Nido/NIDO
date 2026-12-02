import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/db'

import { LecturaFallida } from './lectura-fallida'

/**
 * El nombre del titular de cada mandato que la sesión ve, por `titular_mandatos` (`20270221120000`): la sesión ya
 * no lee esa columna de `mandatos_sepa`. Un mandato cerrado (quien lo firmó está purgado, o la familia se quedó sin
 * nadie) no viene en el mapa: sus datos del titular están bajo llave, y solo se leen por datos bloqueados, con
 * motivo. Si la lectura falla, lanza: un fallo no es «sin titular».
 */
export async function titularesDeMandatos(
  supabase: SupabaseClient<Database>,
  ids: string[]
): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return new Map()
  const { data, error } = await supabase.rpc('titular_mandatos', { p_ids: unicos })
  if (error) throw new LecturaFallida('titularesDeMandatos', error)
  return new Map((data ?? []).flatMap((m) => (m.id && m.titular ? [[m.id, m.titular]] : [])))
}
