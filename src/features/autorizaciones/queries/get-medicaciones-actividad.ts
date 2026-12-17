import 'server-only'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { createClient } from '@/lib/supabase/server'
import { nombreCompleto } from '@/shared/lib/nombre-completo'

import { hoyMadridYmd } from '../lib/server-helpers'
import type { AutorizacionEstado, EstadoFirmaNino } from '../types'

import { getEstadoFirmaPorInstancia } from './estado-firma-instancias'

/** Una pauta de medicación con su actividad y estado de archivado, para la lista. */
export interface MedicacionActividad {
  id: string
  titulo: string
  nino_id: string | null
  nino_nombre: string | null
  estado: AutorizacionEstado
  /** Estado de firma del niño (revocada = no se debe dar). Ausente si no se pudo calcular. */
  estadoFirma?: EstadoFirmaNino
  /** Fecha de fin de la pauta (vigencia_hasta). null = sin fin marcado. */
  fechaFin: string | null
  /** hoy > fechaFin → ya no hay que darla (candidata a archivar). */
  terminada: boolean
  archivada: boolean
  /** Administraciones registradas (dosis dadas). */
  dadas: number
  /** Administraciones aún sin confirmar por un 2.º staff. */
  pendientesConfirmar: number
}

/**
 * Pautas de medicación (instancias) del ámbito del usuario (RLS: profe→aula,
 * admin→centro, familia→hijos) con la ACTIVIDAD de cada una: dosis dadas y
 * pendientes de confirmar, leídas de `administraciones_medicacion`. `archivadas`
 * elige entre la lista de trabajo (activas) y el HISTÓRICO (archivadas).
 *
 * Solo las del centro de la página (multicentro · Fase 2): la RLS deja ver las de todos los
 * centros del usuario —una familia con hijos en dos centros, un admin de dos centros—.
 */
export async function getMedicacionesConActividad(
  centroId: string,
  archivadas = false
): Promise<MedicacionActividad[]> {
  const supabase = await createClient()

  let q = supabase
    .from('autorizaciones')
    .select(
      'id, titulo, nino_id, estado, vigencia_hasta, archivada_at, created_at, firmantes_requeridos'
    )
    .eq('centro_id', centroId)
    .eq('tipo', 'medicacion')
    .eq('es_plantilla', false)
    .order('created_at', { ascending: false })
  q = archivadas ? q.not('archivada_at', 'is', null) : q.is('archivada_at', null)

  const { data: meds, error } = await q
  if (error) throw new LecturaFallida('getMedicacionesConActividad', error)
  if (!meds || meds.length === 0) return []

  const ids = meds.map((m) => m.id)
  const ninoIds = Array.from(new Set(meds.map((m) => m.nino_id).filter(Boolean) as string[]))

  const [{ data: admins, error: errAdmins }, { data: ninos, error: errNinos }, estados] =
    await Promise.all([
      supabase
        .from('administraciones_medicacion')
        .select('autorizacion_id, confirmado_por')
        .in('autorizacion_id', ids),
      ninoIds.length
        ? supabase.from('ninos').select('id, nombre, apellidos').in('id', ninoIds)
        : Promise.resolve({
            data: [] as { id: string; nombre: string; apellidos: string | null }[],
            error: null,
          }),
      getEstadoFirmaPorInstancia(supabase, meds),
    ])
  // Sin las administraciones, «0 dadas, 0 por confirmar»; sin los niños, filas sin nombre.
  const errLectura = errAdmins ?? errNinos
  if (errLectura) throw new LecturaFallida('getMedicacionesConActividad: actividad', errLectura)

  const dadasPorAut = new Map<string, number>()
  const pendientesPorAut = new Map<string, number>()
  for (const a of admins ?? []) {
    dadasPorAut.set(a.autorizacion_id, (dadasPorAut.get(a.autorizacion_id) ?? 0) + 1)
    if (a.confirmado_por === null) {
      pendientesPorAut.set(a.autorizacion_id, (pendientesPorAut.get(a.autorizacion_id) ?? 0) + 1)
    }
  }
  const nombrePorNino = new Map<string, string>()
  for (const n of ninos ?? []) nombrePorNino.set(n.id, nombreCompleto(n))

  const hoy = hoyMadridYmd()
  return meds.map((m) => ({
    id: m.id,
    titulo: m.titulo,
    nino_id: m.nino_id,
    nino_nombre: m.nino_id ? (nombrePorNino.get(m.nino_id) ?? null) : null,
    estado: m.estado,
    ...(estados.has(m.id) ? { estadoFirma: estados.get(m.id) } : {}),
    fechaFin: m.vigencia_hasta,
    terminada: !!m.vigencia_hasta && hoy > m.vigencia_hasta,
    archivada: m.archivada_at !== null,
    dadas: dadasPorAut.get(m.id) ?? 0,
    pendientesConfirmar: pendientesPorAut.get(m.id) ?? 0,
  }))
}
