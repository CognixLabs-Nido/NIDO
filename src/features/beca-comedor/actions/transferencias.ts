'use server'

import { revalidatePath } from 'next/cache'

import { usuarioAdminEn } from '@/features/centros/contexto/roles-del-usuario'
import { fail, ok, type ActionResult } from '@/features/centros/types'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { marcarTransferenciaSchema, type MarcarTransferenciaInput } from '../schemas/beca-comedor'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

const RUTA = '/[locale]/admin/cuotas'
const ERR = 'admin.cuotas.beca_comedor.transferencias.errors'

/**
 * V2-5 — Marca una transferencia de beca comedor como REALIZADA (se hizo el pago por banco).
 * Solo pendiente→realizada; sella realizada_por/at. `.select().maybeSingle()` para detectar
 * que la RLS/USING no tocó filas (ya realizada o de otro centro). RLS admin del centro.
 */
export async function marcarTransferenciaRealizada(
  input: MarcarTransferenciaInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = marcarTransferenciaSchema.safeParse(input)
    if (!parsed.success) return fail(`${ERR}.invalid`)

    const supabase = await createClient()

    // Centro DE LA TRANSFERENCIA (multicentro · Fase 1): admin en él, no en el centro activo. La RLS
    // solo deja leer a Dirección las de sus centros.
    const { data: transferencia, error: errorLectura } = await supabase
      .from('beca_comedor_transferencia')
      .select('centro_id')
      .eq('id', parsed.data.id)
      .maybeSingle()
    if (errorLectura) return fail('common.lectura_fallida')
    if (!transferencia) return fail(`${ERR}.no_pendiente`)
    const centroId = transferencia.centro_id
    const usuarioId = await usuarioAdminEn(supabase, centroId)
    if (!usuarioId) return fail(`${ERR}.no_autorizado`)

    const { data, error } = await supabase
      .from('beca_comedor_transferencia')
      .update({
        estado: 'realizada',
        realizada_por: usuarioId,
        realizada_at: new Date().toISOString(),
      })
      .eq('id', parsed.data.id)
      .eq('centro_id', centroId)
      .eq('estado', 'pendiente')
      .select('id')
      .maybeSingle()

    if (error) {
      logger.warn('marcarTransferenciaRealizada', error.message)
      if (error.code === '42501') return fail(`${ERR}.no_autorizado`)
      return fail(`${ERR}.save_failed`)
    }
    if (!data) return fail(`${ERR}.no_pendiente`) // USING falso → 0 filas

    revalidatePath(RUTA, 'page')
    return ok({ id: data.id })
  } catch (e) {
    return falloDeLectura(e)
  }
}
