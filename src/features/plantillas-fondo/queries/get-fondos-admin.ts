import 'server-only'

import { z } from 'zod'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

const fondoSchema = z.object({
  id: z.string().uuid(),
  tipo: z.enum(['ficha', 'mandato']),
  plantilla_version: z.number().int(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int(),
  paginas: z.number().int(),
  subida_at: z.string(),
})
export type FondoAdmin = z.infer<typeof fondoSchema>

/**
 * Los fondos del centro para su pantalla, con la sesión de la admin (`plantillas_fondo_admin`, que pasa por la
 * puerta de la admin del centro). Vienen el más reciente de cada tipo primero: ese es el vigente. Si la lectura
 * falla o no tiene la forma, no hay pantalla (`null`): una lista vacía diría «no ha subido ninguno».
 */
export async function getFondosAdmin(centroId: string): Promise<FondoAdmin[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('plantillas_fondo_admin', { p_centro_id: centroId })
  if (error) {
    logger.warn('fondos de plantilla: la pantalla', error.message)
    return null
  }
  // `plantillas_fondo_admin` devuelve jsonb (`Json`): zod comprueba la forma antes de usarla, sin cast.
  const r = z.array(fondoSchema).safeParse(data)
  if (!r.success) {
    logger.warn('fondos de plantilla: la pantalla no tiene la forma', r.error.message)
    return null
  }
  return r.data
}
