'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { comidaInputSchema, type ComidaInput } from '../schemas/agenda-diaria'
import { fail, ok, type ActionResult } from '../types'

import { asegurarAgenda, claveSinAgenda } from './upsert-agenda-cabecera'

/**
 * Guarda la comida de un niño en un momento: una sola fila por niño y momento (UNIQUE (agenda_id, momento),
 * 20270302120000), así que marcar otra opción la cambia y lo mismo no se puede apuntar dos veces. La usan igual la
 * pantalla por niño y el pase rápido, en cada clic. `menuDiaId` lo pasa el pase cuando hay menú ese día; sin él, la
 * columna no se toca. RLS impone la ventana de edición y los roles.
 */
export async function upsertComida(
  ninoId: string,
  fecha: string,
  input: ComidaInput,
  menuDiaId?: string | null
): Promise<ActionResult<{ id: string }>> {
  const parsed = comidaInputSchema.safeParse(input)
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'agenda.errors.guardar_fallo')
  }

  const agenda = await asegurarAgenda(ninoId, fecha)
  if ('motivo' in agenda) return fail(await claveSinAgenda(agenda.motivo))

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('comidas')
    .upsert(
      {
        agenda_id: agenda.id,
        momento: parsed.data.momento,
        cantidad: parsed.data.cantidad,
        descripcion: parsed.data.descripcion,
        ...(menuDiaId ? { menu_dia_id: menuDiaId } : {}),
      },
      { onConflict: 'agenda_id,momento' }
    )
    .select('id')
    .single()
  if (error || !data) {
    logger.warn('upsertComida failed', error?.code ?? 'sin_codigo')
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
