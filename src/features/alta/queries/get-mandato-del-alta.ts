import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { titularesDeMandatos } from '@/shared/lib/titular-mandatos'
import type { Database } from '@/types/db'

/** El mandato activo que firmó quien hace el alta, para el paso SEPA (sin el IBAN, que va cifrado). */
export interface MandatoDelAlta {
  id: string
  /** NULL si el mandato está cerrado (`titular_mandatos`); con quien firma vivo, no pasa. */
  titular: string | null
  identificador_mandato: string
  documento_path: string | null
}

/**
 * El mandato activo de este niño firmado por `usuarioId`, o NULL si no hay. Hasta `20270221120000` esta lectura
 * estaba escrita dentro de la página del alta; sacada aquí (decisión del 2026-12-02: «una lectura escrita dentro de
 * una página es una lectura sin defensa posible») devuelve lo mismo, con el nombre del titular por
 * `titular_mandatos`. Si no se puede leer, lanza: el paso diría que no hay mandato y pediría firmar otro.
 */
export async function getMandatoDelAlta(
  supabase: SupabaseClient<Database>,
  ninoId: string,
  usuarioId: string
): Promise<MandatoDelAlta | null> {
  const { data, error } = await supabase
    .from('mandatos_sepa')
    .select('id, identificador_mandato, documento_path')
    .eq('nino_id', ninoId)
    .eq('usuario_id', usuarioId)
    .eq('estado', 'activo')
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw new LecturaFallida('alta: mandato', error)
  if (!data) return null
  const titulares = await titularesDeMandatos(supabase, [data.id])
  return { ...data, titular: titulares.get(data.id) ?? null }
}
