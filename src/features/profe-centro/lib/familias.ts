import type { SupabaseClient } from '@supabase/supabase-js'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

type Parentesco = Database['public']['Enums']['parentesco']
type Client = SupabaseClient<Database>

export interface TutorDeLaFamilia {
  nombre: string
  parentesco: Parentesco | null
  telefono: string | null
}

export interface NinoConSusTutores {
  id: string
  nombre: string
  apellidos: string
  /** Solo los tutores legales (decisión del 2026-12-16). Vacío: el niño no tiene ninguno vivo. */
  tutores: TutorDeLaFamilia[]
}

export interface AulaConSusFamilias {
  id: string
  nombre: string
  ninos: NinoConSusTutores[]
}

/** Una fila de `familias_de_mis_aulas` o de `familias_del_aula` (las mismas columnas). */
type FilaFamilia = Database['public']['Functions']['familias_de_mis_aulas']['Returns'][number]

/**
 * Agrupa las filas por aula y, dentro, por niño con sus tutores. Un niño sin tutores llega como una fila con el tutor
 * a NULL y sale con la lista vacía.
 */
export function agruparFamilias(filas: readonly FilaFamilia[]): AulaConSusFamilias[] {
  const aulas = new Map<string, AulaConSusFamilias>()
  const ninos = new Map<string, NinoConSusTutores>()
  for (const fila of filas) {
    if (!fila.aula_id || !fila.nino_id) continue
    let aula = aulas.get(fila.aula_id)
    if (!aula) {
      aula = { id: fila.aula_id, nombre: fila.aula_nombre ?? '', ninos: [] }
      aulas.set(fila.aula_id, aula)
    }
    const clave = `${fila.aula_id}:${fila.nino_id}`
    let nino = ninos.get(clave)
    if (!nino) {
      nino = {
        id: fila.nino_id,
        nombre: fila.nino_nombre ?? '',
        apellidos: fila.nino_apellidos ?? '',
        tutores: [],
      }
      ninos.set(clave, nino)
      aula.ninos.push(nino)
    }
    if (fila.tutor_nombre) {
      nino.tutores.push({
        nombre: fila.tutor_nombre,
        parentesco: fila.parentesco ?? null,
        telefono: fila.telefono ?? null,
      })
    }
  }
  return [...aulas.values()]
}

export type FamiliasDelAula =
  | { estado: 'ok'; ninos: NinoConSusTutores[] }
  | { estado: 'no_autorizado' }

/**
 * Las familias de UN aula (2026-12-18), por `familias_del_aula`: la consulta trae solo ese aula. La lee quien tiene
 * asignación viva en ella, en cualquier categoría, o la Dirección de su centro; a cualquier otro la base le contesta
 * 42501, que aquí es `no_autorizado`. Cualquier otro fallo LANZA: no es «el aula no tiene familias». Recibe el
 * cliente: la página pasa el de la sesión y el test de RLS el suyo.
 */
export async function leerFamiliasDelAula(
  supabase: Client,
  aulaId: string
): Promise<FamiliasDelAula> {
  const { data, error } = await supabase.rpc('familias_del_aula', { p_aula_id: aulaId })
  if (error?.code === '42501') return { estado: 'no_autorizado' }
  if (error) throw new LecturaFallida('leerFamiliasDelAula', error)
  return { estado: 'ok', ninos: agruparFamilias(data ?? [])[0]?.ninos ?? [] }
}
