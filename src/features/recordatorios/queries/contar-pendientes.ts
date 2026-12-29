import 'server-only'

import {
  alcanceSiVaComoFamilia,
  filtroDeRecordatoriosComoFamilia,
} from '@/features/centros/contexto/alcance-como-familia'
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

  // Con el perfil de familia de alguien del personal, la RPC cuenta también lo que le llega como profe (a ella, al
  // claustro, los suyos): el contador de familia cuenta solo los de su familia, los mismos que su lista (decisión del
  // 2026-12-28). Sin crear ella ninguno: como la RPC, lo que creó no le cuenta como pendiente suyo.
  const alcance = await alcanceSiVaComoFamilia(centroId)
  if (alcance) {
    const { count, error } = await supabase
      .from('recordatorios')
      .select('id', { count: 'exact', head: true })
      .eq('centro_id', centroId)
      .eq('erroneo', false)
      .is('completado_en', null)
      .neq('creado_por', userData.user.id)
      .or(filtroDeRecordatoriosComoFamilia(alcance))
    if (error) throw new LecturaFallida('contarRecordatoriosPendientes: como familia', error)
    return count ?? 0
  }

  const { data, error } = await supabase.rpc('contar_recordatorios_pendientes', {
    p_centro_id: centroId,
  })
  if (error) {
    logger.warn('contarRecordatoriosPendientes', error.message)
    throw new LecturaFallida('contarRecordatoriosPendientes', error)
  }
  return data ?? 0
}
