import 'server-only'

import {
  alcanceSiVaComoFamilia,
  esCitaDeSuFamilia,
} from '@/features/centros/contexto/alcance-como-familia'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import type { CitaAgenda, RsvpEstado } from '../types'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Citas del rango `[desde, hasta]` (fechas 'YYYY-MM-DD') visibles para el usuario
 * (RLS: organizador o invitado). Ordenadas por fecha y hora. Incluye `mi_estado`
 * (RSVP del usuario si es invitado) y `es_organizador`. La lista de invitados
 * embebida la filtra la RLS: un invitado solo recibe su propia fila.
 *
 * Solo las del centro de la página: la RLS deja ver las citas de todos los centros del
 * usuario (multicentro: una familia por centro, o un profe en A que es tutor en B).
 */
export async function getCitasRango(
  centroId: string,
  desde: string,
  hasta: string
): Promise<CitaAgenda[]> {
  const supabase = await createClient()
  const userData = { user: await usuarioOLanza(supabase, 'agenda/queries/get-citas-rango') }
  const userId = userData.user?.id
  if (!userId) return []

  const { data, error } = await supabase
    .from('citas')
    .select(
      'id, tipo, titulo, descripcion, lugar, fecha, hora_inicio, hora_fin, estado, aula_id, nino_id, organizador_id, cita_invitados(usuario_id, estado)'
    )
    .eq('centro_id', centroId)
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: true })
    .order('hora_inicio', { ascending: true })

  if (error) {
    logger.warn('getCitasRango', error.message)
    throw new LecturaFallida('getCitasRango', error)
  }

  // Con el perfil de familia de alguien del personal, la RLS le da también las citas que organizó como profe y las del
  // claustro: solo las de su familia (decisión del 2026-12-28). Para los demás, todas las de siempre.
  const alcance = await alcanceSiVaComoFamilia(centroId)
  const citas = (data ?? []).map((c) => {
    const invitados = (c.cita_invitados ?? []) as {
      usuario_id: string | null
      estado: RsvpEstado
    }[]
    const miFila = invitados.find((i) => i.usuario_id === userId)
    return {
      id: c.id,
      tipo: c.tipo,
      titulo: c.titulo,
      descripcion: c.descripcion,
      lugar: c.lugar,
      fecha: c.fecha,
      hora_inicio: c.hora_inicio,
      hora_fin: c.hora_fin,
      estado: c.estado,
      aula_id: c.aula_id,
      nino_id: c.nino_id,
      es_organizador: c.organizador_id === userId,
      mi_estado: miFila?.estado ?? null,
    }
  })
  return citas.filter((c) => esCitaDeSuFamilia(alcance, c))
}
