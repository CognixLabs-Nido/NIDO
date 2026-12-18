import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import { agruparFamilias, type AulaConSusFamilias } from '../lib/familias'

export type { AulaConSusFamilias, NinoConSusTutores, TutorDeLaFamilia } from '../lib/familias'

/**
 * Las familias de las aulas de la profesora (2026-12-16): agrupado por aula, cada niño con sus tutores
 * legales (nombre, parentesco y teléfono). Lo decide `familias_de_mis_aulas`. Un niño sin tutores llega
 * como una fila con el tutor a NULL. Un fallo de lectura LANZA: no es «no tienes familias».
 */
export async function getFamiliasDeMisAulas(centroId: string): Promise<AulaConSusFamilias[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('familias_de_mis_aulas', { p_centro_id: centroId })
  if (error) throw new LecturaFallida('getFamiliasDeMisAulas', error)

  return agruparFamilias(data ?? [])
}
