import type { SupabaseClient } from '@supabase/supabase-js'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

/**
 * El aula (o aulas) de la matrícula activa de un niño, por su nombre: la línea «Aula» de la ficha de la
 * profesora. Con la RLS de quien llama (la profesora del centro lee `matriculas`, `aulas_curso` y `aulas`).
 *
 * Desde F11-H, `matriculas` no tiene clave ajena a `aulas`: la suya es la compuesta (aula, curso) a
 * `aulas_curso`, y de ahí a `aulas`. Un embed que no casa con ninguna clave ajena no devuelve vacío: PostgREST
 * lo rechaza entero con 400 PGRST200, y eso es lo que tiraba la ficha (medido en producción, 2026-12-17).
 * Sin cast sobre la fila: el tipo del embed es lo que deja al typecheck cazar uno que no existe.
 */
export async function leerAulasDelNino(
  supabase: SupabaseClient<Database>,
  ninoId: string
): Promise<string[]> {
  const { data, error } = await supabase
    .from('matriculas')
    .select('aulas_curso(aulas(nombre))')
    .eq('nino_id', ninoId)
    .eq('estado', 'activa')
    .is('fecha_baja', null)
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('leerAulasDelNino', error)
  return (data ?? []).flatMap((m) => {
    const nombre = m.aulas_curso?.aulas?.nombre
    return nombre ? [nombre] : []
  })
}
