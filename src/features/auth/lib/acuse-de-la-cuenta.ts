import type { SupabaseClient } from '@supabase/supabase-js'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import {
  CONSENT_OBLIGATORIOS,
  necesitaReconsentimiento,
  type ConsentTipo,
} from '@/shared/lib/consent-versions'
import type { Database } from '@/types/db'

type Client = SupabaseClient<Database>

/** La página donde la cuenta acepta los términos y la privacidad que le faltan (sin prefijo de idioma). */
export const RUTA_DEL_ACUSE = '/aceptar-terminos'

/**
 * Los acuses de la cuenta (términos, privacidad) que le faltan en su versión VIGENTE (decisión de Jose del
 * 2026-12-03, opción B: «quien le falte el acuse lo acepta al entrar», y es la misma pantalla el día que suba una
 * versión). Lee la caché de `usuarios` (`consentimiento_*_version`), que `registrar_consentimiento` escribe en la
 * MISMA transacción que la fila de `consentimientos` y que su revocación vacía. Medido el 2026-12-03 en producción:
 * 7 cuentas con fila y las mismas 7 con la caché en `v1.0`; las 3 sin fila, con la caché a NULL.
 *
 * Si no se puede leer (o la cuenta no tiene fila en `usuarios`, que la crea `handle_new_user`), lanza
 * `LecturaFallida`: ni «le falta» (le pediría lo que quizá ya aceptó y, sin fila, `registrar_consentimiento` no
 * podría poner la caché y se lo pediría siempre) ni «no le falta» (dejaría pasar sin acuse).
 */
export async function acusesQueFaltan(supabase: Client, usuarioId: string): Promise<ConsentTipo[]> {
  const { data, error } = await supabase
    .from('usuarios')
    .select('consentimiento_terminos_version, consentimiento_privacidad_version')
    .eq('id', usuarioId)
    .maybeSingle()
  if (error) throw new LecturaFallida('acusesQueFaltan', error)
  if (!data) throw new LecturaFallida('acusesQueFaltan: la cuenta no tiene fila en usuarios', null)
  const aceptada: Partial<Record<ConsentTipo, string | null>> = {
    terminos: data.consentimiento_terminos_version,
    privacidad: data.consentimiento_privacidad_version,
  }
  return CONSENT_OBLIGATORIOS.filter((tipo) =>
    necesitaReconsentimiento(tipo, aceptada[tipo] ?? null)
  )
}
