import 'server-only'

import { createClient } from '@/lib/supabase/server'

import type { CantidadSueno } from '../schemas/agenda-diaria'

import {
  centroDelDia,
  ninosDelDia,
  presentesPrimero,
  type NinoDelDia,
  type TipoDia,
  type ValorApuntado,
} from './leer-aula-del-dia'

export interface FilaSiesta {
  nino: NinoDelDia
  alergiaGrave: boolean
  ausente: boolean
  siesta: ValorApuntado<CantidadSueno> | null
}

export type SiestaState =
  | { kind: 'centro_cerrado'; tipo: TipoDia }
  /** Los presentes primero, por nombre; los ausentes al final, por nombre. En la siesta salen todos. */
  | { kind: 'listo'; filas: FilaSiesta[] }

/**
 * Todo lo que necesita Siesta de un aula en un día (decisión del 2026-12-19: el pase de antes se parte en Comedor y
 * Siesta): los niños con matrícula activa, su siesta apuntada y quién está ausente. Sin menú ni sólidos. Una lectura
 * que falla LANZA: nunca se pinta como «nada apuntado», «sin alergia» ni «presente».
 */
export async function getSiesta(aulaId: string, fecha: string): Promise<SiestaState> {
  const supabase = await createClient()

  const centro = await centroDelDia(supabase, 'siesta', aulaId, fecha)
  if (centro.kind === 'centro_cerrado') return centro

  const dia = await ninosDelDia(supabase, 'siesta', aulaId, fecha)
  if (dia.ninos.length === 0) return { kind: 'listo', filas: [] }

  const siestaDe = new Map<string, ValorApuntado<CantidadSueno>>()
  const agendaIds = [...dia.ninoDeAgenda.keys()]
  if (agendaIds.length > 0) {
    const suenos = await supabase
      .from('suenos')
      .select('agenda_id, cantidad, observaciones')
      .in('agenda_id', agendaIds)
    if (suenos.error) throw new Error(`siesta, siestas apuntadas: ${suenos.error.message}`)
    for (const s of suenos.data ?? [])
      siestaDe.set(dia.ninoDeAgenda.get(s.agenda_id)!, {
        cantidad: s.cantidad,
        comentario: s.observaciones,
      })
  }

  return {
    kind: 'listo',
    filas: dia.ninos
      .map((n) => ({
        nino: n,
        alergiaGrave: dia.alergia.get(n.id) ?? false,
        ausente: dia.ausentes.has(n.id),
        siesta: siestaDe.get(n.id) ?? null,
      }))
      .sort(presentesPrimero),
  }
}
