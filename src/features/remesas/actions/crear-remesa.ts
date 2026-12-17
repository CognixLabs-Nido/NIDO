'use server'

import { revalidatePath } from 'next/cache'

import { usuarioAdminEn } from '@/features/centros/contexto/roles-del-usuario'
import { fail, ok, type ActionResult } from '@/features/centros/types'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { claveErrorEnlace } from '../lib/errores-enlace'
import { crearRemesaSchema, type CrearRemesaInput } from '../schemas/remesa'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

/**
 * Crea una remesa en BORRADOR con los recibos SEPA marcados por la directora y sus
 * enlaces en recibos_remesa. NO genera el XML: lo genera y lo guarda la primera
 * descarga (R-1, `20261220120000`). Solo admin
 * (RLS de remesas/recibos_remesa). Puede haber >1 remesa/mes (re-giros).
 *
 * Que cada recibo siga libre lo comprueba la BD al enlazarlo (`recibos_remesa_validar`), no la
 * lista que cargó la página: un recibo que ya entró en otra remesa tumba la creación entera.
 */
export async function crearRemesa(
  input: CrearRemesaInput,
  centroId: string
): Promise<ActionResult<{ remesaId: string }>> {
  try {
    const parsed = crearRemesaSchema.safeParse(input)
    if (!parsed.success) return fail('remesas.errors.invalid')

    // Centro EXPLÍCITO de la página (multicentro · Fase 1): admin en él, no el de la cookie.
    const supabase = await createClient()
    if (!(await usuarioAdminEn(supabase, centroId))) return fail('remesas.errors.no_autorizado')

    const { data: remesa, error: errRemesa } = await supabase
      .from('remesas')
      .insert({
        centro_id: centroId,
        anio: parsed.data.anio,
        mes: parsed.data.mes,
        estado: 'borrador',
      })
      .select('id')
      .single()

    if (errRemesa || !remesa) {
      logger.warn('crearRemesa insert remesa error', errRemesa?.message)
      if (errRemesa?.code === '42501') return fail('remesas.errors.no_autorizado')
      return fail('remesas.errors.crear_failed')
    }

    const enlaces = parsed.data.reciboIds.map((reciboId) => ({
      remesa_id: remesa.id,
      recibo_id: reciboId,
      // centro_id lo deriva el trigger recibos_remesa_set_centro_id.
      centro_id: centroId,
    }))
    const { error: errEnlaces } = await supabase.from('recibos_remesa').insert(enlaces)

    if (errEnlaces) {
      logger.warn('crearRemesa insert enlaces error', errEnlaces.message)
      // Deshacer la remesa huérfana (soft delete) para no dejar borradores vacíos.
      const { error: errDeshacer } = await supabase
        .from('remesas')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', remesa.id)
      // Censo C: si tampoco se deshace, queda una remesa vacía en borrador y la acción decía solo «no se
      // pudo». Se dice, con lo que se puede hacer: añadirle los recibos (`anadirARemesa`).
      if (errDeshacer) {
        logger.error('crearRemesa: los enlaces fallaron y la remesa vacía se quedó', {
          code: errDeshacer.code ?? null,
        })
        return fail('remesas.errors.remesa_vacia_creada')
      }
      return fail(claveErrorEnlace(errEnlaces, 'remesas.errors.crear_failed'))
    }

    revalidatePath('/[locale]/admin/cuotas', 'page')
    return ok({ remesaId: remesa.id })
  } catch (e) {
    return falloDeLectura(e)
  }
}
