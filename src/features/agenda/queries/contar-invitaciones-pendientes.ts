import 'server-only'

import {
  alcanceSiVaComoFamilia,
  esCitaDeSuFamilia,
} from '@/features/centros/contexto/alcance-como-familia'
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

  // Con el perfil de familia de alguien del personal, la RPC cuenta también sus invitaciones de profe (el claustro, las
  // de sus alumnos): se cuentan solo las de su familia, con la regla de su lista (`esCitaDeSuFamilia`, decisión del
  // 2026-12-28) y la ventana de la RPC (programada, sin responder, sin empezar).
  const alcance = await alcanceSiVaComoFamilia(centroId)
  if (alcance) {
    const userId = userData.user.id
    const { data, error } = await supabase
      .from('citas')
      .select(
        'tipo, aula_id, nino_id, organizador_id, fecha, hora_inicio, cita_invitados!inner(usuario_id, estado)'
      )
      .eq('centro_id', centroId)
      .eq('estado', 'programada')
      .eq('cita_invitados.usuario_id', userId)
      .eq('cita_invitados.estado', 'pendiente')
      .gte('fecha', ahoraEnMadrid().slice(0, 10))
    if (error) throw new LecturaFallida('contarInvitacionesPendientes: como familia', error)
    const ahora = ahoraEnMadrid()
    return (data ?? []).filter(
      (c) =>
        `${c.fecha}T${c.hora_inicio}` > ahora &&
        esCitaDeSuFamilia(alcance, { ...c, es_organizador: c.organizador_id === userId })
    ).length
  }

  const { data, error } = await supabase.rpc('contar_invitaciones_pendientes', {
    p_centro_id: centroId,
  })
  if (error) {
    logger.warn('contarInvitacionesPendientes', error.message)
    throw new LecturaFallida('contarInvitacionesPendientes', error)
  }
  return data ?? 0
}

/** La fecha y la hora de ahora en Madrid, `YYYY-MM-DDTHH:MM:SS`: se compara como texto con la de la cita. */
function ahoraEnMadrid(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const v = (t: string) => partes.find((p) => p.type === t)!.value
  return `${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}:${v('second')}`
}
