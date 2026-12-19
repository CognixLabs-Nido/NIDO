'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { suenoInputSchema, type SuenoInput } from '../schemas/agenda-diaria'
import { fail, ok, type ActionResult } from '../types'

import { asegurarAgenda, claveSinAgenda } from './upsert-agenda-cabecera'

/**
 * Guarda la siesta del día de un niño: una por día (UNIQUE (agenda_id), 20270302120000). La cantidad es lo que se
 * marca de un clic; las horas y el comentario van con ella si alguien los pone. La usan igual la pantalla por niño y
 * el pase rápido. Las horas que no vienen (el pase no las enseña) no se tocan: el upsert solo escribe las columnas
 * que lleva. RLS impone la ventana de edición y los roles.
 */
export async function upsertSueno(
  ninoId: string,
  fecha: string,
  input: SuenoInput
): Promise<ActionResult<{ id: string }>> {
  const parsed = suenoInputSchema.safeParse(input)
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'agenda.errors.guardar_fallo')
  }

  const agenda = await asegurarAgenda(ninoId, fecha)
  if ('motivo' in agenda) return fail(await claveSinAgenda(agenda.motivo))

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('suenos')
    .upsert(
      {
        agenda_id: agenda.id,
        cantidad: parsed.data.cantidad,
        ...(parsed.data.hora_inicio !== undefined ? { hora_inicio: parsed.data.hora_inicio } : {}),
        ...(parsed.data.hora_fin !== undefined ? { hora_fin: parsed.data.hora_fin } : {}),
        observaciones: parsed.data.observaciones,
      },
      { onConflict: 'agenda_id' }
    )
    .select('id')
    .single()
  if (error || !data) {
    logger.warn('upsertSueno failed', error?.code ?? 'sin_codigo')
    if (error?.code === '42501' || error?.message.includes('row-level security')) {
      return fail('agenda.errors.fuera_de_ventana')
    }
    return fail('agenda.errors.guardar_fallo')
  }
  revalidatePath('/[locale]/teacher/aula/[id]/agenda', 'page')
  revalidatePath('/[locale]/teacher/aula/[id]/pase-rapido', 'page')
  revalidatePath('/[locale]/family/nino/[id]', 'page')
  return ok({ id: data.id })
}
