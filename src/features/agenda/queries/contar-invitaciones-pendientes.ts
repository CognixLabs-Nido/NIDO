import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Cuenta las invitaciones PENDIENTES del usuario actual (RSVP sin responder de
 * citas programadas y aún no comenzadas, AG-14). Delega en la RPC
 * `contar_invitaciones_pendientes` (`SECURITY DEFINER STABLE`, usa `auth.uid()`),
 * que replica la ventana AG-11 sin duplicar el predicado en JS. Devuelve 0 ante
 * cualquier fallo (el badge no debe romper el layout). Patrón de
 * `contarRecordatoriosPendientes` (F6-C). Solo las del centro de la página.
 */
export async function contarInvitacionesPendientes(centroId: string): Promise<number> {
  const supabase = await createClient()
  const userData = {
    user: await usuarioOLanza(supabase, 'agenda/queries/contar-invitaciones-pendientes'),
  }
  if (!userData.user) return 0

  const { data, error } = await supabase.rpc('contar_invitaciones_pendientes', {
    p_centro_id: centroId,
  })
  if (error) {
    logger.warn('contarInvitacionesPendientes', error.message)
    throw new LecturaFallida('contarInvitacionesPendientes', error)
  }
  return data ?? 0
}
