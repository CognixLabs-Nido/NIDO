'use server'

import { revalidatePath } from 'next/cache'

import { leerUsuario } from '@/features/auth/lib/leer-usuario'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { crearPlantillaMensualSchema, type CrearPlantillaMensualInput } from '../schemas/menu'
import { fail, ok, type ActionResult } from '../types'

/**
 * Crea una plantilla mensual en estado `borrador`. Si ya existe un
 * borrador para (centro, mes, anio), devuelve la existente (idempotente).
 *
 * Si existe una `publicada` o `archivada` para esa combinación, el
 * INSERT no choca con el índice único parcial (que solo cubre estado
 * `publicada`) — admin puede tener múltiples borradores históricos.
 */
export async function crearPlantillaMensual(
  input: CrearPlantillaMensualInput
): Promise<ActionResult<{ id: string }>> {
  const parsed = crearPlantillaMensualSchema.safeParse(input)
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'menus.toasts.error_guardar')
  }

  const supabase = await createClient()
  // Sin saber quién es, NO se escribe (2026-12-17): con Auth caído, `getUser` daba `user: null` sin borrar la
  // sesión, PostgREST aceptaba el token y la fila entraba con `creada_por` a NULL (medido: autor-vacio.rls.test.ts).
  const lectura = await leerUsuario(supabase)
  if (lectura.estado === 'auth_no_contesta') return fail('common.lectura_fallida')
  if (lectura.estado === 'sin_sesion') return fail('auth.invitation.errors.unauthenticated')
  const userId = lectura.user.id

  // Idempotencia: si ya hay un borrador, devolverlo.
  const { data: existente, error: errorLectura } = await supabase
    .from('plantillas_menu_mensual')
    .select('id')
    .eq('centro_id', parsed.data.centro_id)
    .eq('mes', parsed.data.mes)
    .eq('anio', parsed.data.anio)
    .eq('estado', 'borrador')
    .is('deleted_at', null)
    .maybeSingle()
  if (errorLectura) return fail('common.lectura_fallida')

  if (existente?.id) {
    return ok({ id: existente.id })
  }

  const { data, error } = await supabase
    .from('plantillas_menu_mensual')
    .insert({
      centro_id: parsed.data.centro_id,
      mes: parsed.data.mes,
      anio: parsed.data.anio,
      estado: 'borrador',
      creada_por: userId,
    })
    .select('id')
    .single()

  if (error || !data) {
    logger.warn('crearPlantillaMensual failed', error?.message)
    return fail('menus.toasts.error_guardar')
  }

  revalidatePath('/[locale]/admin/menus', 'page')
  return ok({ id: data.id })
}
