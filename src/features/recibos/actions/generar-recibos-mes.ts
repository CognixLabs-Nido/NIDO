'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { usuarioAdminEn } from '@/features/centros/contexto/roles-del-usuario'
import { fail, ok, type ActionResult } from '@/features/centros/types'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

const RUTA = '/[locale]/admin/cuotas'

const inputSchema = z.object({
  anio: z.number().int().min(2024).max(2100),
  mes: z.number().int().min(1).max(12),
})

/**
 * F-4-4: GENERA los borradores familiares del mes vía `generar_recibos_mes`. Re-ejecutable
 * y DESTRUCTIVA sobre borradores (wipe+rebuild; respeta los confirmados). El diálogo de la
 * UI avisa antes de regenerar. Devuelve cuántos recibos quedaron generados. Solo admin.
 *
 * Antes da los conceptos automáticos a quien le falten (`proponer_asignaciones`), como
 * «Recalcular el mes» (decisión del responsable): el día suelto lo tienen todos, y un diario
 * recién creado o un niño nuevo sin él no cobrarían los días del parte.
 */
export async function generarRecibosMes(
  input: {
    anio: number
    mes: number
  },
  centroId: string
): Promise<ActionResult<{ generados: number; noGenerados: number | null }>> {
  try {
    const parsed = inputSchema.safeParse(input)
    if (!parsed.success) return fail('recibos_panel.errors.invalid')

    // Centro EXPLÍCITO de la página (multicentro · Fase 1): admin en él, no el de la cookie.
    const supabase = await createClient()
    if (!(await usuarioAdminEn(supabase, centroId)))
      return fail('recibos_panel.errors.no_autorizado')

    const { error: errorProponer } = await supabase.rpc('proponer_asignaciones', {
      p_centro_id: centroId,
    })
    if (errorProponer) {
      logger.warn('generarRecibosMes proponer error', errorProponer.message)
      if (errorProponer.code === '42501') return fail('recibos_panel.errors.no_autorizado')
      return fail('cuotas_config.errors.proponer_failed')
    }

    const { data, error } = await supabase.rpc('generar_recibos_mes', {
      p_centro_id: centroId,
      p_anio: parsed.data.anio,
      p_mes: parsed.data.mes,
    })

    if (error || data === null) {
      logger.warn('generarRecibosMes error', error?.message)
      if (error?.code === '42501') return fail('recibos_panel.errors.no_autorizado')
      if (error?.code === 'P0001') return fail('recibos_panel.errors.mes_cerrado')
      return fail('recibos_panel.errors.generar_failed')
    }

    // La tanda no se cae entera (decisión del 2026-12-01): lo que no pudo facturar queda en `recibos_no_generados`, y el
    // aviso lo dice. Si esa lectura falla, `null`: el aviso dice que no se ha podido comprobar, no que todo fue bien.
    const { count, error: errorNoGenerados } = await supabase
      .from('recibos_no_generados')
      .select('id', { count: 'exact', head: true })
      .eq('centro_id', centroId)
      .eq('anio', parsed.data.anio)
      .eq('mes', parsed.data.mes)
    if (errorNoGenerados) logger.warn('generarRecibosMes no generados', errorNoGenerados.message)

    revalidatePath(RUTA, 'page')
    return ok({ generados: data, noGenerados: errorNoGenerados ? null : (count ?? 0) })
  } catch (e) {
    return falloDeLectura(e)
  }
}
