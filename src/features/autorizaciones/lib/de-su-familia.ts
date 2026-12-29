import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import {
  esDeSuFamilia,
  type AlcanceComoFamilia,
} from '@/features/centros/contexto/alcance-como-familia'
import type { Database } from '@/types/db'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

type FilaAutorizacion = {
  tipo: string
  ambito: string | null
  aula_id: string | null
  nino_id: string | null
  evento_id: string | null
}

/**
 * Las autorizaciones que son de su familia, con el perfil de familia de alguien del personal (decisión del 2026-12-28,
 * «las 8 consultas de familia se cierran en el mismo PR»). Por su ámbito (`esDeSuFamilia`); la de una salida, por el
 * del evento, como la audiencia de la base (`usuario_es_audiencia_autorizacion_row` delega en la del evento). Sin
 * alcance, todas: para una familia no cambia nada.
 */
export async function deSuFamilia<T extends FilaAutorizacion>(
  supabase: SupabaseClient<Database>,
  alcance: AlcanceComoFamilia | null,
  filas: T[]
): Promise<T[]> {
  if (!alcance) return filas
  const eventoIds = [
    ...new Set(filas.filter((f) => f.tipo === 'salida' && f.evento_id).map((f) => f.evento_id!)),
  ]
  const eventos = new Map<
    string,
    { ambito: string; aula_id: string | null; nino_id: string | null }
  >()
  if (eventoIds.length > 0) {
    const { data, error } = await supabase
      .from('eventos')
      .select('id, ambito, aula_id, nino_id')
      .in('id', eventoIds)
    // Sin los eventos no se sabe de quién es la salida: no se pinta como «no hay».
    if (error) throw new LecturaFallida('deSuFamilia: eventos', error)
    for (const e of data ?? []) eventos.set(e.id, e)
  }
  return filas.filter((f) => {
    if (f.tipo !== 'salida') return esDeSuFamilia(alcance, f)
    const evento = f.evento_id ? eventos.get(f.evento_id) : undefined
    return evento ? esDeSuFamilia(alcance, evento) : false
  })
}
