import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

export interface AvisoPlataforma {
  id: string
  /** Uno de `TIPOS_AVISO_PLATAFORMA`; si la base trae otro, se enseña tal cual (no se descarta). */
  tipo: string
  clave: string
  detalle: string
  veces: number
  primeroEn: string
  ultimoEn: string
}

/**
 * Los avisos de plataforma abiertos (decisión de Jose del 2026-12-03), los más recientes primero. Con la
 * sesión: la RLS de `avisos_plataforma` solo deja leer al superusuario. `null` si la lectura falla, para que
 * el panel lo diga en vez de enseñar «no hay avisos».
 */
export async function getAvisosPlataforma(): Promise<AvisoPlataforma[] | null> {
  const supabase = await createClient()
  // entre-centros: los avisos son de la plataforma, no de un centro; solo los lee el superusuario (su RLS).
  const { data, error } = await supabase
    .from('avisos_plataforma')
    .select('id, tipo, clave, detalle, veces, primero_en, ultimo_en')
    .is('resuelto_en', null)
    .order('ultimo_en', { ascending: false })
  if (error) {
    logger.warn('getAvisosPlataforma', { code: error.code })
    return null
  }
  return (data ?? []).map((f) => ({
    id: f.id,
    tipo: f.tipo,
    clave: f.clave,
    detalle: f.detalle,
    veces: f.veces,
    primeroEn: f.primero_en,
    ultimoEn: f.ultimo_en,
  }))
}
