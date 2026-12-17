import 'server-only'

import { aplicarMatriculaActiva } from '@/features/matriculas/lib/matricula-activa'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import type { NinoAgendaResumen } from '../types'

interface MatriculaJoinNino {
  ninos: {
    id: string
    nombre: string
    apellidos: string | null
    fecha_nacimiento: string
    foto_url: string | null
  } | null
}

/**
 * Lista los niños matriculados activos en un aula con un resumen rápido de su
 * agenda en `fecha`: id de la fila padre (si existe), counts por tipo de
 * evento y badges de alerta médica. Pensado para la vista profe del aula.
 */
export async function getAgendasAulaDelDia(
  aulaId: string,
  fecha: string
): Promise<NinoAgendaResumen[]> {
  const supabase = await createClient()

  // 1. Niños matriculados activos en el aula.
  const { data: matriculas, error: errMatriculas } = await aplicarMatriculaActiva(
    supabase
      .from('matriculas')
      .select('ninos(id, nombre, apellidos, fecha_nacimiento, foto_url)')
      .eq('aula_id', aulaId)
  )
  // Censo C: la lectura principal de la agenda del aula. Sin ella, «no hay niños en el aula» (la regla de
  // lint no la ve: va por un helper que devuelve el builder).
  if (errMatriculas) throw new LecturaFallida('agenda del aula: niños', errMatriculas)

  const ninos = ((matriculas ?? []) as MatriculaJoinNino[])
    .map((m) => m.ninos)
    .filter((n): n is NonNullable<MatriculaJoinNino['ninos']> => n !== null)

  if (ninos.length === 0) return []

  const ninoIds = ninos.map((n) => n.id)

  // 2. Cabeceras del día (sólo las que existen).
  const { data: cabeceras, error: errCabeceras } = await supabase
    .from('agendas_diarias')
    .select('id, nino_id')
    .in('nino_id', ninoIds)
    .eq('fecha', fecha)
  if (errCabeceras) throw new LecturaFallida('agenda del aula: cabeceras', errCabeceras)

  const cabeceraByNino = new Map<string, string>((cabeceras ?? []).map((c) => [c.nino_id, c.id]))
  const agendaIds = Array.from(cabeceraByNino.values())

  // 3. Counts por agenda_id en las 4 tablas hijo.
  const counts = new Map<string, NinoAgendaResumen['counts']>()
  for (const id of agendaIds) {
    counts.set(id, { comidas: 0, biberones: 0, suenos: 0, deposiciones: 0 })
  }

  if (agendaIds.length > 0) {
    const [c, b, s, d] = await Promise.all([
      supabase.from('comidas').select('agenda_id').in('agenda_id', agendaIds),
      supabase.from('biberones').select('agenda_id').in('agenda_id', agendaIds),
      supabase.from('suenos').select('agenda_id').in('agenda_id', agendaIds),
      supabase.from('deposiciones').select('agenda_id').in('agenda_id', agendaIds),
    ])
    // Sin ellas, los contadores salían a 0 («nada apuntado hoy»).
    for (const [donde, r] of [
      ['comidas', c],
      ['biberones', b],
      ['sueños', s],
      ['deposiciones', d],
    ] as const)
      if (r.error) throw new LecturaFallida(`agenda del aula: ${donde}`, r.error)
    for (const row of c.data ?? []) {
      const k = (row as { agenda_id: string }).agenda_id
      const v = counts.get(k)
      if (v) v.comidas++
    }
    for (const row of b.data ?? []) {
      const k = (row as { agenda_id: string }).agenda_id
      const v = counts.get(k)
      if (v) v.biberones++
    }
    for (const row of s.data ?? []) {
      const k = (row as { agenda_id: string }).agenda_id
      const v = counts.get(k)
      if (v) v.suenos++
    }
    for (const row of d.data ?? []) {
      const k = (row as { agenda_id: string }).agenda_id
      const v = counts.get(k)
      if (v) v.deposiciones++
    }
  }

  // 4. Alertas médicas: alergia grave y medicación, sí o no, sin contenido. La ficha no se lee
  //    directamente con sesión (20261128120000); lo dice `alertas_medicas`.
  const { data: medicas, error: errorMedicas } = await supabase.rpc('alertas_medicas', {
    p_nino_ids: ninoIds,
  })
  // Un fallo aquí no puede pintarse como «sin alergia»: sin las alertas, la lista no sale.
  if (errorMedicas) throw new Error(`alertas médicas: ${errorMedicas.message}`)

  const alertasByNino = new Map<string, NinoAgendaResumen['alertas']>()
  for (const row of medicas ?? []) {
    alertasByNino.set(row.nino_id, {
      alergia_grave: row.alergia_grave,
      medicacion: row.medicacion,
    })
  }

  // 5. Componer el resumen ordenado por nombre.
  return ninos
    .map((n) => ({
      nino: n,
      agenda_id: cabeceraByNino.get(n.id) ?? null,
      counts: cabeceraByNino.get(n.id)
        ? (counts.get(cabeceraByNino.get(n.id)!) ?? {
            comidas: 0,
            biberones: 0,
            suenos: 0,
            deposiciones: 0,
          })
        : { comidas: 0, biberones: 0, suenos: 0, deposiciones: 0 },
      alertas: alertasByNino.get(n.id) ?? { alergia_grave: false, medicacion: false },
    }))
    .sort((a, b) => a.nino.nombre.localeCompare(b.nino.nombre))
}
