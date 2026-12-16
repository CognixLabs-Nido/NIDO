import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

type Funciones = Database['public']['Functions']

export type DomicilioYFamilia = Funciones['ficha_nino_de_mi_aula']['Returns'][number]
export type VinculoDelNino = Funciones['tutores_de_nino_de_mi_aula']['Returns'][number]

export interface FichaNinoProfe {
  domicilio: DomicilioYFamilia
  vinculos: VinculoDelNino[]
}

/**
 * Lo que la ficha de la profesora añade a lo que ya lee (2026-12-16): el domicilio, el estado civil y los
 * hermanos (`ficha_nino_de_mi_aula`), y los tutores y autorizados, con el teléfono y la dirección solo de los
 * tutores legales (`tutores_de_nino_de_mi_aula`). Las dos tienen la misma puerta: el niño es de sus aulas.
 *
 * `null` = la base contesta 42501 (no es un niño de sus aulas, exista o no) o el niño ya no está: la página
 * no existe. Cualquier otro error LANZA: un fallo no es «no es tuyo».
 */
export async function getFichaNinoProfe(ninoId: string): Promise<FichaNinoProfe | null> {
  const supabase = await createClient()
  const ficha = await supabase.rpc('ficha_nino_de_mi_aula', { p_nino_id: ninoId })
  if (ficha.error?.code === '42501') return null
  if (ficha.error) throw new LecturaFallida('getFichaNinoProfe: ficha', ficha.error)
  const domicilio = ficha.data?.[0]
  if (!domicilio) return null

  const tutores = await supabase.rpc('tutores_de_nino_de_mi_aula', { p_nino_id: ninoId })
  if (tutores.error) throw new LecturaFallida('getFichaNinoProfe: tutores', tutores.error)

  return { domicilio, vinculos: tutores.data ?? [] }
}
