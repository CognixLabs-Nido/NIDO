'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { fail, ok, type ActionResult } from '@/features/centros/types'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

/**
 * El superusuario cierra un aviso de plataforma cuando lo ha resuelto (`resolver_aviso_plataforma`: la base
 * vuelve a mirar que es el superusuario, 42501 si no). Si vuelve a pasar, se abre uno nuevo.
 */
export async function resolverAvisoPlataforma(id: string): Promise<ActionResult<void>> {
  if (!z.string().uuid().safeParse(id).success) return fail('plataforma.avisos.errores.invalido')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('resolver_aviso_plataforma', { p_id: id })
  if (error) {
    logger.warn('resolverAvisoPlataforma', { code: error.code })
    if (error.code === '42501') return fail('plataforma.avisos.errores.no_autorizado')
    return fail('plataforma.avisos.errores.guardado')
  }
  // FALSE: ya estaba resuelto (otra pestaña) o no existe.
  if (!data) return fail('plataforma.avisos.errores.ya_resuelto')
  revalidatePath('/[locale]/plataforma', 'page')
  return ok(undefined)
}
