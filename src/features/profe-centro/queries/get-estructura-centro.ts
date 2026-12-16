import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

type TipoPersonalAula = Database['public']['Enums']['tipo_personal_aula']

export interface AulaDeLaEstructura {
  id: string
  nombre: string
  /** Vacío: el aula no tiene a nadie asignado, y la pantalla lo dice. */
  personas: Array<{ nombre: string; tipo: TipoPersonalAula }>
}

/**
 * La estructura del centro (2026-12-16): todas las aulas del curso activo, con quién está en cada una y su
 * categoría. Lo decide `estructura_del_centro` (la profesora y la Dirección del centro). Un aula sin nadie
 * llega como una fila con la persona a NULL. Un fallo de lectura LANZA: no es «el centro no tiene aulas».
 */
export async function getEstructuraCentro(centroId: string): Promise<AulaDeLaEstructura[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('estructura_del_centro', { p_centro_id: centroId })
  if (error) throw new LecturaFallida('getEstructuraCentro', error)

  const aulas = new Map<string, AulaDeLaEstructura>()
  for (const fila of data ?? []) {
    if (!fila.aula_id) continue
    let aula = aulas.get(fila.aula_id)
    if (!aula) {
      aula = { id: fila.aula_id, nombre: fila.aula_nombre ?? '', personas: [] }
      aulas.set(fila.aula_id, aula)
    }
    if (fila.persona_nombre && fila.tipo_personal_aula) {
      aula.personas.push({ nombre: fila.persona_nombre, tipo: fila.tipo_personal_aula })
    }
  }
  return [...aulas.values()]
}
