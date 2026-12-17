'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { usuarioAdminEn } from '@/features/centros/contexto/roles-del-usuario'
import { fail, ok, type ActionResult } from '@/features/centros/types'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { admiteCantidadPropia } from '../lib/importe-propio'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

const RUTA = '/[locale]/admin/cuotas'

// Decisión de Jose del 2026-12-03: «que la directora pueda modificar cantidad y valor». El valor ya lo
// fijaba (`fijarImportePropio`); la cantidad la ponía el DEFAULT de la columna y nadie la podía cambiar.
// Como el importe propio, se fija en la ASIGNACIÓN y se arrastra cada mes hasta que se cambie. Solo en un
// concepto mensual de importe fijo: es el único donde el motor multiplica por ella (en un diario la
// cantidad son los días del parte).
const inputSchema = z
  .object({
    centroId: z.string().uuid(),
    conceptoId: z.string().uuid(),
    ninoId: z.string().uuid().nullable(),
    familiaId: z.string().uuid().nullable(),
    cantidad: z.number().int().min(1).max(99),
  })
  .refine((v) => (v.ninoId == null) !== (v.familiaId == null))

export type FijarCantidadAsignacionInput = z.input<typeof inputSchema>

export async function fijarCantidadAsignacion(
  input: FijarCantidadAsignacionInput
): Promise<ActionResult<void>> {
  try {
    const parsed = inputSchema.safeParse(input)
    if (!parsed.success) return fail('cuotas_config.errors.cantidad_invalida')
    const { centroId, conceptoId, ninoId, familiaId, cantidad } = parsed.data

    const supabase = await createClient()
    // Sin la guarda, a quien no es de Dirección la RLS le deja el UPDATE en 0 filas y oiría
    // «no está asignado» en vez de «no tienes permiso».
    if (!(await usuarioAdminEn(supabase, centroId)))
      return fail('cuotas_config.errors.no_autorizado')

    const { data: concepto, error: cErr } = await supabase
      .from('conceptos_cobro')
      .select('tipo_valor, tipo_concepto')
      .eq('centro_id', centroId)
      .eq('id', conceptoId)
      .maybeSingle()
    if (cErr) {
      logger.warn('fijarCantidadAsignacion concepto', cErr.message)
      return fail('common.lectura_fallida')
    }
    if (!concepto) return fail('cuotas_config.errors.invalid')
    if (!admiteCantidadPropia(concepto)) return fail('cuotas_config.errors.cantidad_no_admitida')

    let q = supabase
      .from('asignacion_concepto')
      .update({ cantidad_default: cantidad })
      .eq('centro_id', centroId)
      .eq('concepto_id', conceptoId)
      .is('deleted_at', null)
    q = ninoId ? q.eq('nino_id', ninoId) : q.eq('familia_id', familiaId!)
    const { data, error } = await q.select('id')

    if (error) {
      logger.warn('fijarCantidadAsignacion update', error.message)
      if (error.code === '42501') return fail('cuotas_config.errors.no_autorizado')
      return fail('cuotas_config.errors.cantidad_failed')
    }
    // Sin fila viva: el concepto ya no está asignado (lo quitaron en otra pestaña).
    if ((data ?? []).length === 0) return fail('cuotas_config.errors.no_asignado')

    revalidatePath(RUTA, 'page')
    return ok(undefined)
  } catch (e) {
    return falloDeLectura(e)
  }
}
