'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { fail, ok, type ActionResult } from '../../centros/types'
import { ERROR_CAMBIAR_ACTIVO } from '../lib/pasar-de-curso'

/**
 * Activa el primer curso de un centro. Con otro curso activo no escribe nada y lo dice: cambiar de curso es pasar de
 * curso (`ERROR_CAMBIAR_ACTIVO`; el botón lleva ahí). Antes cerraba el activo con un UPDATE: el centro se quedaba sin
 * ninguna matrícula activa (medido el 2026-12-16). La base tampoco lo deja: la puerta del curso activo
 * (20270228120000) y el índice de un curso activo por centro (23505, que llega si otro lo activó entre medias).
 */
export async function activarCurso(cursoId: string): Promise<ActionResult<void>> {
  const supabase = await createClient()

  const { data: curso, error: lookupErr } = await supabase
    .from('cursos_academicos')
    .select('id, centro_id, estado')
    .eq('id', cursoId)
    .maybeSingle()

  if (lookupErr || !curso) {
    logger.warn('activarCurso lookup error', lookupErr?.message)
    return fail('curso.errors.no_encontrado')
  }

  if (curso.estado === 'activo') return ok(undefined)
  if (curso.estado === 'cerrado') {
    return fail('curso.error.no_reabrir_cerrado')
  }

  const { data: activo, error: activoErr } = await supabase
    .from('cursos_academicos')
    .select('id')
    .eq('centro_id', curso.centro_id)
    .eq('estado', 'activo')
    .limit(1)
    .maybeSingle()
  if (activoErr) {
    logger.warn('activarCurso lookup activo error', activoErr.message)
    return fail('curso.errors.activate_failed')
  }
  if (activo) return fail(ERROR_CAMBIAR_ACTIVO)

  const { error: activarErr } = await supabase
    .from('cursos_academicos')
    .update({ estado: 'activo' })
    .eq('id', cursoId)
  if (activarErr?.code === '23505') return fail(ERROR_CAMBIAR_ACTIVO)
  if (activarErr) {
    logger.warn('activarCurso error', activarErr.message)
    return fail('curso.errors.activate_failed')
  }

  revalidatePath('/[locale]/admin/cursos', 'page')
  return ok(undefined)
}
