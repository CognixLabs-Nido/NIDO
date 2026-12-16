import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

type Parentesco = Database['public']['Enums']['parentesco']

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

/**
 * Las familias de las aulas de la profesora (2026-12-16): agrupado por aula, cada niño con sus tutores
 * legales (nombre, parentesco y teléfono). Lo decide `familias_de_mis_aulas`. Un niño sin tutores llega
 * como una fila con el tutor a NULL. Un fallo de lectura LANZA: no es «no tienes familias».
 */
export async function getFamiliasDeMisAulas(centroId: string): Promise<AulaConSusFamilias[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('familias_de_mis_aulas', { p_centro_id: centroId })
  if (error) throw new LecturaFallida('getFamiliasDeMisAulas', error)

  const aulas = new Map<string, AulaConSusFamilias>()
  const ninos = new Map<string, NinoConSusTutores>()
  for (const fila of data ?? []) {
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
