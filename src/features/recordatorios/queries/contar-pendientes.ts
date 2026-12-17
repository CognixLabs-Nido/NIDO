import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Cuenta los recordatorios PENDIENTES donde el usuario actual es DESTINATARIO
 * DIRECTO (no por mera visibilidad RLS: un admin ve todo el centro pero no es
 * destinatario). Delega en la RPC `contar_recordatorios_pendientes`
 * (`SECURITY DEFINER STABLE`, usa `auth.uid()`), que replica la matriz D7 sin
 * duplicar el predicado en JS. Devuelve 0 ante cualquier fallo (el badge no
 * debe romper el layout). Solo los del centro de la página: un usuario con rol en
 * varios centros no ve en el badge de uno lo del otro.
 */
export async function contarRecordatoriosPendientes(centroId: string): Promise<number> {
  const supabase = await createClient()
  const userData = {
    user: await usuarioOLanza(supabase, 'recordatorios/queries/contar-pendientes'),
  }
  if (!userData.user) return 0

  const { data, error } = await supabase.rpc('contar_recordatorios_pendientes', {
    p_centro_id: centroId,
  })
  if (error) {
    logger.warn('contarRecordatoriosPendientes', error.message)
    throw new LecturaFallida('contarRecordatoriosPendientes', error)
  }
  return data ?? 0
}
