import type { SupabaseClient } from '@supabase/supabase-js'

import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { fail, ok, type ActionResult } from '../../centros/types'

/**
 * Dirección del centro del CURSO da de baja la matrícula de un niño que ya no es del centro
 * (`dar_de_baja_matricula_ajena`, `20270214120000`). La matrícula es del curso aunque el niño ya no sea
 * del centro: con la baja deja de bloquear el cierre. La base decide quién puede y cuál es ajena; aquí
 * solo se traducen sus respuestas: 42501 (no es Dirección de ese centro, o la matrícula no existe) y
 * P0001 HINT `no_es_ajena` (la matrícula no está viva o su niño sí es del centro).
 */
export async function darDeBajaMatriculaAjenaCore(
  supabase: SupabaseClient<Database>,
  matriculaId: string
): Promise<ActionResult<void>> {
  const { error } = await supabase.rpc('dar_de_baja_matricula_ajena', {
    p_matricula_id: matriculaId,
  })
  if (!error) return ok(undefined)
  if (error.code === '42501') return fail('rollover.errors.baja_ajena_no_autorizado')
  if (error.code === 'P0001' && error.hint === 'no_es_ajena')
    return fail('rollover.errors.matricula_no_ajena')
  logger.warn('darDeBajaMatriculaAjena', error.message)
  return fail('rollover.errors.baja_ajena_fallo')
}
