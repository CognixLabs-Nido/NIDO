'use server'

import { revalidatePath } from 'next/cache'

import { leerUsuario } from '@/features/auth/lib/leer-usuario'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { aplicarTipoARangoSchema, type AplicarTipoARangoInput } from '../schemas/dia-centro'
import { fail, ok, type ActionResult } from '../types'

/**
 * Aplica un tipo a un rango de días [desde, hasta] (ambos inclusive)
 * para el centro. Itera fechas en JS y hace un UPSERT por día con
 * `onConflict (centro_id, fecha)`. Cada operación dispara el audit
 * trigger por fila, así que las N filas quedan registradas.
 *
 * Decisiones:
 *  - Span máximo 366 días (anti-abuso, validado por Zod).
 *  - `creado_por` se setea a `auth.uid()` en INSERT y se preserva en
 *    UPDATE (mismo motivo que `upsertDiaCentro`).
 *  - Idempotente: si el rango incluye días ya marcados con el mismo
 *    tipo, no pasa nada — se "actualiza" a sí mismo.
 */
export async function aplicarTipoARango(
  input: AplicarTipoARangoInput
): Promise<ActionResult<{ dias: number }>> {
  const parsed = aplicarTipoARangoSchema.safeParse(input)
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'calendario.toasts.error_guardar')
  }

  const supabase = await createClient()
  // Sin saber quién es, NO se escribe (2026-12-17): con Auth caído, `getUser` daba `user: null` sin borrar la
  // sesión, PostgREST aceptaba el token y la fila entraba con `creado_por` a NULL (medido: autor-vacio.rls.test.ts).
  const lectura = await leerUsuario(supabase)
  if (lectura.estado === 'auth_no_contesta') return fail('common.lectura_fallida')
  if (lectura.estado === 'sin_sesion') return fail('auth.invitation.errors.unauthenticated')
  const userId = lectura.user.id

  const desde = new Date(`${parsed.data.desde}T00:00:00Z`)
  const hasta = new Date(`${parsed.data.hasta}T00:00:00Z`)
  const fechas: string[] = []
  const cursor = new Date(desde)
  while (cursor.getTime() <= hasta.getTime()) {
    const y = cursor.getUTCFullYear()
    const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
    const d = String(cursor.getUTCDate()).padStart(2, '0')
    fechas.push(`${y}-${m}-${d}`)
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  // Recuperar IDs existentes en una sola query.
  const { data: existentes, error: lookupErr } = await supabase
    .from('dias_centro')
    .select('id, fecha')
    .eq('centro_id', parsed.data.centro_id)
    .in('fecha', fechas)

  if (lookupErr) {
    logger.warn('aplicarTipoARango lookup failed', lookupErr.message)
    return fail('calendario.toasts.error_guardar')
  }

  const fechasExistentes = new Set((existentes ?? []).map((d) => d.fecha))
  const aInsertar = fechas.filter((f) => !fechasExistentes.has(f))
  const aActualizar = fechas.filter((f) => fechasExistentes.has(f))

  // UPDATE en bloque para las que ya existen.
  if (aActualizar.length > 0) {
    const { error: updErr } = await supabase
      .from('dias_centro')
      .update({ tipo: parsed.data.tipo, observaciones: parsed.data.observaciones })
      .eq('centro_id', parsed.data.centro_id)
      .in('fecha', aActualizar)
    if (updErr) {
      logger.warn('aplicarTipoARango update failed', updErr.message)
      return fail('calendario.toasts.error_guardar')
    }
  }

  // INSERT en bloque para las nuevas.
  if (aInsertar.length > 0) {
    const filas = aInsertar.map((f) => ({
      centro_id: parsed.data.centro_id,
      fecha: f,
      tipo: parsed.data.tipo,
      observaciones: parsed.data.observaciones,
      creado_por: userId,
    }))
    const { error: insErr } = await supabase.from('dias_centro').insert(filas)
    if (insErr) {
      logger.warn('aplicarTipoARango insert failed', insErr.message)
      return fail('calendario.toasts.error_guardar')
    }
  }

  revalidatePath('/[locale]/admin/calendario', 'page')
  revalidatePath('/[locale]/teacher/calendario', 'page')
  revalidatePath('/[locale]/family/calendario', 'page')
  revalidatePath('/[locale]/family', 'page')
  revalidatePath('/[locale]/teacher', 'page')

  return ok({ dias: fechas.length })
}
