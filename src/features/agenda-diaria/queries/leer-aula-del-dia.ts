import 'server-only'

import { aplicarMatriculaActiva } from '@/features/matriculas/lib/matricula-activa'
import type { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/db'

type Cliente = Awaited<ReturnType<typeof createClient>>
export type TipoDia = Database['public']['Enums']['tipo_dia_centro']

export interface NinoDelDia {
  id: string
  nombre: string
  apellidos: string | null
  foto_url: string | null
}

export interface ValorApuntado<C> {
  cantidad: C
  comentario: string | null
}

/** Lo que tienen en común Comedor y Siesta: el centro del aula, si abre ese día, y los niños del aula con su día. */
export interface NinosDelDia {
  ninos: NinoDelDia[]
  alergia: Map<string, boolean>
  /** Marcados ausentes hoy en Asistencia: salen al final y atenuados (decisión 10 del 2026-12-18). */
  ausentes: Set<string>
  /** La agenda de cada niño ese día, si la tiene: de ella cuelgan las comidas y la siesta. */
  ninoDeAgenda: Map<string, string>
}

const ABIERTOS: TipoDia[] = ['lectivo', 'escuela_verano', 'escuela_navidad', 'jornada_reducida']

/**
 * El centro del aula y si abre ese día. Una lectura que falla LANZA, con `pantalla` delante: nunca se pinta como «no
 * hay nada apuntado».
 */
export async function centroDelDia(
  supabase: Cliente,
  pantalla: string,
  aulaId: string,
  fecha: string
): Promise<{ kind: 'centro_cerrado'; tipo: TipoDia } | { kind: 'abierto'; centroId: string }> {
  const { data: aula, error: errAula } = await supabase
    .from('aulas')
    .select('centro_id')
    .eq('id', aulaId)
    .maybeSingle()
  if (errAula) throw new Error(`${pantalla}, aula: ${errAula.message}`)
  if (!aula) throw new Error(`${pantalla}, aula: no se ve`)

  const { data: tipoDia, error: errTipoDia } = await supabase.rpc('tipo_de_dia', {
    p_centro_id: aula.centro_id,
    p_fecha: fecha,
  })
  if (errTipoDia) throw new Error(`${pantalla}, tipo de día: ${errTipoDia.message}`)
  if (tipoDia && !ABIERTOS.includes(tipoDia)) return { kind: 'centro_cerrado', tipo: tipoDia }
  return { kind: 'abierto', centroId: aula.centro_id }
}

/**
 * Los niños con matrícula activa en el aula, sus alertas, quién está ausente y su agenda del día. Una lectura que
 * falla LANZA: nunca se pinta como «sin alergia», «presente» ni «nada apuntado» (se pasaría encima de lo que hay).
 */
export async function ninosDelDia(
  supabase: Cliente,
  pantalla: string,
  aulaId: string,
  fecha: string
): Promise<NinosDelDia> {
  const { data: matriculas, error: errMatriculas } = await aplicarMatriculaActiva(
    supabase
      .from('matriculas')
      .select('ninos(id, nombre, apellidos, foto_url)')
      .eq('aula_id', aulaId)
  )
  if (errMatriculas) throw new Error(`${pantalla}, matrículas: ${errMatriculas.message}`)
  const ninos = ((matriculas ?? []) as Array<{ ninos: NinoDelDia | null }>)
    .map((m) => m.ninos)
    .filter((n): n is NinoDelDia => n !== null)
  if (ninos.length === 0)
    return { ninos, alergia: new Map(), ausentes: new Set(), ninoDeAgenda: new Map() }
  const ids = ninos.map((n) => n.id)

  const [medicas, agendas, asistencias] = await Promise.all([
    supabase.rpc('alertas_medicas', { p_nino_ids: ids }),
    supabase.from('agendas_diarias').select('id, nino_id').in('nino_id', ids).eq('fecha', fecha),
    supabase.from('asistencias').select('nino_id, estado').in('nino_id', ids).eq('fecha', fecha),
  ])
  if (medicas.error) throw new Error(`alertas médicas: ${medicas.error.message}`)
  if (agendas.error) throw new Error(`${pantalla}, agendas: ${agendas.error.message}`)
  if (asistencias.error) throw new Error(`${pantalla}, asistencias: ${asistencias.error.message}`)

  return {
    ninos,
    alergia: new Map((medicas.data ?? []).map((m) => [m.nino_id, m.alergia_grave])),
    ausentes: new Set(
      (asistencias.data ?? []).filter((a) => a.estado === 'ausente').map((a) => a.nino_id)
    ),
    ninoDeAgenda: new Map((agendas.data ?? []).map((a) => [a.id, a.nino_id])),
  }
}

/** Los presentes primero, por nombre; los ausentes al final, por nombre. */
export function presentesPrimero<F extends { ausente: boolean; nino: NinoDelDia }>(a: F, b: F) {
  return Number(a.ausente) - Number(b.ausente) || a.nino.nombre.localeCompare(b.nino.nombre)
}
