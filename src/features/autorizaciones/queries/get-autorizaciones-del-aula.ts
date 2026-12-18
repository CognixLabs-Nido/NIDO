import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { aplicarMatriculaActiva } from '@/features/matriculas/lib/matricula-activa'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

import type { RosterFirmaNino, TipoAutorizacion } from '../types'
import { construirRoster } from './get-autorizacion-detalle'

type Client = SupabaseClient<Database>

/** Una autorización que afecta a niños del aula, con la firma de esos niños y de ninguno más. */
export interface AutorizacionDelAula {
  id: string
  tipo: TipoAutorizacion
  titulo: string
  roster: RosterFirmaNino[]
}

/**
 * Las autorizaciones de UN aula (decisión del 2026-12-18): el criterio es de quién es la firma. Entra todo lo que
 * afecte a un niño de esta aula, venga la autorización del niño, del aula o del centro, y las recogidas de esos niños;
 * de cada una, la firma solo de los niños de esta aula.
 *
 * La consulta trae solo eso: las instancias publicadas y sin archivar del centro del aula cuyo niño es del aula, cuyo
 * ámbito es el aula o el centro, o (salida) cuyo evento es del aula, del centro o de un niño del aula. Una de otra
 * aula o de un niño de otra aula no se lee. El alcance de cada una se calcula con los ids del aula, sin leer los niños
 * del centro. Todo con la sesión (RLS); un fallo LANZA. Recibe el cliente: la página pasa el de la sesión y el test de
 * RLS el suyo.
 */
export async function leerAutorizacionesDelAula(
  supabase: Client,
  aulaId: string,
  centroId: string
): Promise<AutorizacionDelAula[]> {
  const { data: mats, error: errMats } = await aplicarMatriculaActiva(
    supabase.from('matriculas').select('nino_id').eq('aula_id', aulaId)
  )
  if (errMats) throw new LecturaFallida('leerAutorizacionesDelAula: niños', errMats)
  const ninos = [...new Set((mats ?? []).map((m) => m.nino_id))]
  if (ninos.length === 0) return []
  const delAula = new Set(ninos)
  const lista = ninos.join(',')

  const { data: eventos, error: errEv } = await supabase
    .from('eventos')
    .select('id, ambito, aula_id, nino_id')
    .eq('centro_id', centroId)
    .or(
      `and(ambito.eq.aula,aula_id.eq.${aulaId}),ambito.eq.centro,and(ambito.eq.nino,nino_id.in.(${lista}))`
    )
  if (errEv) throw new LecturaFallida('leerAutorizacionesDelAula: eventos', errEv)
  const eventoPorId = new Map((eventos ?? []).map((e) => [e.id, e]))

  const directas = `or(nino_id.in.(${lista}),and(ambito.eq.aula,aula_id.eq.${aulaId}),ambito.eq.centro)`
  const filtro =
    eventoPorId.size > 0
      ? `and(tipo.neq.salida,${directas}),and(tipo.eq.salida,evento_id.in.(${[...eventoPorId.keys()].join(',')}))`
      : `and(tipo.neq.salida,${directas})`
  const { data: auts, error: errAut } = await supabase
    .from('autorizaciones')
    .select(
      'id, tipo, titulo, firmantes_requeridos, evento_id, nino_id, aula_id, ambito, created_at'
    )
    .eq('centro_id', centroId)
    .eq('es_plantilla', false)
    .eq('estado', 'publicada')
    .is('archivada_at', null)
    .or(filtro)
    .order('created_at', { ascending: false })
  if (errAut) throw new LecturaFallida('leerAutorizacionesDelAula: autorizaciones', errAut)

  const conAlcance = (auts ?? [])
    .map((a) => ({ a, alcance: alcanceEnElAula(a, eventoPorId, aulaId, ninos, delAula) }))
    .filter((x) => x.alcance.length > 0)

  return Promise.all(
    conAlcance.map(async ({ a, alcance }) => ({
      id: a.id,
      tipo: a.tipo,
      titulo: a.titulo,
      roster: await construirRoster(supabase, a.id, a.tipo, a.firmantes_requeridos, alcance),
    }))
  )
}

/** Los niños de esta aula a los que afecta la autorización (la regla de `resolverNinosEnAlcance`, acotada al aula). */
function alcanceEnElAula(
  a: {
    tipo: TipoAutorizacion
    evento_id: string | null
    nino_id: string | null
    aula_id: string | null
    ambito: string | null
  },
  eventoPorId: Map<string, { ambito: string; aula_id: string | null; nino_id: string | null }>,
  aulaId: string,
  ninos: string[],
  delAula: Set<string>
): string[] {
  const porAmbito = (ambito: string | null, aula: string | null, nino: string | null) => {
    if (ambito === 'centro') return ninos
    if (ambito === 'aula') return aula === aulaId ? ninos : []
    return nino && delAula.has(nino) ? [nino] : []
  }
  if (a.tipo === 'salida') {
    const ev = a.evento_id ? eventoPorId.get(a.evento_id) : undefined
    return ev ? porAmbito(ev.ambito, ev.aula_id, ev.nino_id) : []
  }
  // Ámbito niño (A/B2) o legacy sin ámbito: el niño directo.
  return porAmbito(a.ambito ?? 'nino', a.aula_id, a.nino_id)
}

/** La de la página: con la sesión. */
export async function getAutorizacionesDelAula(
  aulaId: string,
  centroId: string
): Promise<AutorizacionDelAula[]> {
  return leerAutorizacionesDelAula(await createClient(), aulaId, centroId)
}
