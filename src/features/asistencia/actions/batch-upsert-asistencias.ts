'use server'

import { revalidatePath } from 'next/cache'

import { leerUsuario } from '@/features/auth/lib/leer-usuario'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { asistenciaBatchInputSchema, type AsistenciaBatchInput } from '../schemas/asistencia'
import { fail, ok, type ActionResult } from '../types'

/**
 * Upsert por lotes: el pase de lista envía solo filas dirty. Una sola
 * llamada a `upsert(...)` con todos los rows + `onConflict='nino_id,fecha'`.
 *
 * Si una sola fila falla (RLS por ejemplo), Postgres rechaza toda la
 * transacción. Devolvemos el error genérico; el cliente decide cómo
 * pintar los rows como `error`.
 */
export async function batchUpsertAsistencias(
  input: AsistenciaBatchInput
): Promise<ActionResult<{ count: number }>> {
  const parsed = asistenciaBatchInputSchema.safeParse(input)
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'asistencia.errors.guardar_fallo')
  }

  const supabase = await createClient()
  // Sin saber quién es, NO se escribe (2026-12-17): con Auth caído, `getUser` daba `user: null` sin borrar la
  // sesión, PostgREST aceptaba el token y la fila entraba con `registrada_por` a NULL (medido: autor-vacio.rls.test.ts).
  const lectura = await leerUsuario(supabase)
  if (lectura.estado === 'auth_no_contesta') return fail('common.lectura_fallida')
  if (lectura.estado === 'sin_sesion') return fail('auth.invitation.errors.unauthenticated')
  const userId = lectura.user.id

  const rows = parsed.data.items.map((it) => ({
    nino_id: it.nino_id,
    fecha: parsed.data.fecha,
    estado: it.asistencia.estado,
    hora_llegada: it.asistencia.hora_llegada,
    observaciones: it.asistencia.observaciones,
    registrada_por: userId,
  }))

  const { error, count } = await supabase
    .from('asistencias')
    .upsert(rows, { onConflict: 'nino_id,fecha', count: 'exact' })

  if (error) {
    logger.warn('batchUpsertAsistencias failed', error.message)
    if (error.code === '42501' || error.message.includes('row-level security')) {
      return fail('asistencia.errors.fuera_de_ventana')
    }
    return fail('asistencia.errors.guardar_fallo')
  }

  revalidatePath('/[locale]/teacher/aula/[id]/agenda', 'page')
  revalidatePath('/[locale]/admin', 'page')
  return ok({ count: count ?? rows.length })
}
