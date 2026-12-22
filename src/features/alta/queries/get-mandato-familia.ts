import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { titularesDeMandatos } from '@/shared/lib/titular-mandatos'

export interface MandatoFamiliaActivo {
  ultimos4: string | null
  /** NULL si el mandato está cerrado (`titular_mandatos`, `20270221120000`). */
  titular: string | null
  identificador_mandato: string
  fecha_firma: string | null
  metodo_firma: 'digital' | 'presencial'
}

/**
 * F-2c-2 — ¿la FAMILIA tiene un mandato SEPA activo? (camino del TUTOR en el wizard de
 * alta). Resuelve `mandatos_sepa` por `familia_id` (el mandato es de la familia desde
 * F-2c-1) y devuelve solo lo necesario para el INFORMATIVO del paso SEPA: los últimos 4
 * dígitos (enmascarado `****1234`), el titular y el identificador. NUNCA devuelve el IBAN
 * completo ni el cifrado. Devuelve `null` si la familia no tiene mandato activo; si no se pudo leer, lanza
 * `LecturaFallida` (censo C, 2026-11-26): antes era `null` también, «sin mandato», y se pedía firmar otro.
 *
 * RLS: `mandatos_sepa_select` ya autoriza `es_admin(centro) OR es_tutor_de_familia(familia)`,
 * así que el tutor de la familia lo lee con su cliente autenticado (sin service role, sin RPC
 * de descifrado). Patrón hermano de `getAltaDocumentacion` (admin-facing), aquí tutor-facing.
 */
export async function familiaTieneMandatoActivo(
  familiaId: string
): Promise<MandatoFamiliaActivo | null> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('mandatos_sepa')
    .select('id, iban_ultimos4, identificador_mandato, fecha_firma, metodo_firma')
    .eq('familia_id', familiaId)
    .eq('estado', 'activo')
    .is('deleted_at', null)
    .order('fecha_firma', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new LecturaFallida('familiaTieneMandatoActivo', error)

  if (!data) return null
  // El nombre del titular, por su función (la sesión ya no lee la columna); si no se lee, lanza.
  const titulares = await titularesDeMandatos(supabase, [data.id])
  return {
    ultimos4: data.iban_ultimos4,
    titular: titulares.get(data.id) ?? null,
    identificador_mandato: data.identificador_mandato,
    fecha_firma: data.fecha_firma,
    // El mandato SEPA se firma en pantalla (digital) o presencial; nunca por 'checkbox'
    // (ese método es solo del consent de imagen, IU-2). La columna comparte el enum
    // `firma_metodo` ampliado, así que se estrecha al dominio real del mandato.
    metodo_firma: data.metodo_firma as 'digital' | 'presencial',
  }
}
