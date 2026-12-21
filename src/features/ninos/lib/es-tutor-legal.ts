import type { SupabaseClient } from '@supabase/supabase-js'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

/**
 * Si quien mira es tutor legal del niño, preguntado a la base (`es_tutor_legal_de`: vínculo vivo de tutor legal
 * principal o secundario), la misma pregunta que hacen las funciones que lo exigen (decisión del 2026-12-21, «las dos
 * tipo M1b preguntando a la base en vez de repetir la regla»). Antes, la ficha del hijo leía `vinculos_familiares` y
 * comparaba `tipo_vinculo` a mano. Si la pregunta falla, no es «no»: lanza.
 */
export async function esTutorLegalDe(
  supabase: SupabaseClient<Database>,
  ninoId: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc('es_tutor_legal_de', { p_nino_id: ninoId })
  if (error) throw new LecturaFallida('es_tutor_legal_de', error)
  return data === true
}
