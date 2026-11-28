'use server'

import { revalidatePath } from 'next/cache'

import { usuarioResponsableEn } from '@/features/centros/contexto/roles-del-usuario'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { logger } from '@/shared/lib/logger'

import { cursoDestinoSchema, type CursoDestinoInput } from '../schemas/rollover'
import { fail, ok, type ActionResult } from '../../centros/types'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

/**
 * F11-H-2 + F-3-C-2: confirma el "pasar de curso". Solo la admin del centro (`usuarioResponsableEn`).
 *
 * TODO el cierre va en la RPC `cerrar_curso`, en una transacción (todo o nada): la comprobación de
 * que nadie se queda sin destino, archivar a los que finalizan, revocar a las familias vacías, cerrar
 * la matrícula vieja de los que continúan y las profes_aulas viejas, el paso pendiente→activa y el
 * cambio de curso activo.
 *
 * La comprobación de «sin destino» NO vive aquí (censo C, 2026-11-28, «una sola definición de
 * resuelto»): es `privado.ninos_sin_resolver`, que pregunta `cerrar_curso` antes de escribir nada y
 * que lee la pantalla (`ninos_sin_resolver_rollover`). La función contesta P0001 con HINT
 * `incompletos`; aquí solo se traduce.
 */
export async function confirmarRollover(input: CursoDestinoInput): Promise<ActionResult<void>> {
  try {
    const parsed = cursoDestinoSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]?.message ?? 'rollover.validation.invalid')
    const cursoId = parsed.data.curso_destino_id

    const supabase = await createClient()

    const { data: destino, error: errDestino } = await supabase
      .from('cursos_academicos')
      .select('centro_id, estado')
      .eq('id', cursoId)
      .is('deleted_at', null)
      .maybeSingle()
    if (errDestino) throw new LecturaFallida('confirmarRollover: curso destino', errDestino)
    if (!destino) return fail('rollover.errors.destino_no_encontrado')
    // Cerrar el curso es de la admin del centro; preparar el siguiente es de Dirección.
    if (!(await usuarioResponsableEn(supabase, destino.centro_id)))
      return fail('rollover.errors.no_autorizado')
    if (destino.estado === 'activo') return ok(undefined) // ya confirmado (idempotente)
    if (destino.estado !== 'planificado') return fail('rollover.errors.destino_no_planificado')

    const { error: cierreErr } = await supabase.rpc('cerrar_curso', {
      p_curso_destino_id: cursoId,
    })
    if (cierreErr) {
      if (cierreErr.code === 'P0001' && cierreErr.hint === 'incompletos')
        return fail('rollover.errors.incompletos')
      logger.warn('confirmarRollover cerrar_curso', cierreErr.message)
      return fail('rollover.errors.confirmar_fallo')
    }

    revalidatePath('/[locale]/admin/pasar-de-curso', 'page')
    revalidatePath('/[locale]/admin/cursos', 'page')
    return ok(undefined)
  } catch (e) {
    return falloDeLectura(e)
  }
}
