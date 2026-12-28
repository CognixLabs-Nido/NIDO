import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

/**
 * La entrada del superusuario en un centro queda en `audit_log` (`registrar_entrada_superusuario`, Fase 3,
 * ADR-0061) ANTES de entrar: si no se puede registrar, no entra. Quien no es superusuario entra sin registro.
 *
 * La usan la web (`elegirCentro`, antes de escribir la cookie) y la app móvil (`/api/app/v1/centro`, decisión del
 * 2026-12-27: «la entrada del superusuario en un centro caduca al cerrar la app, igual que hoy con la sesión del
 * navegador»): una sola regla para las dos.
 */
export async function registrarEntradaEnCentro(contexto: {
  centroId: string
  esSuperusuario: boolean
}): Promise<'registrada' | 'sin_registro' | 'no_registrada'> {
  if (!contexto.esSuperusuario) return 'sin_registro'
  const supabase = await createClient()
  const { error } = await supabase.rpc('registrar_entrada_superusuario', {
    p_centro_id: contexto.centroId,
  })
  if (error) {
    logger.warn('elegirCentro: no se pudo registrar la entrada del superusuario', {
      code: error.code,
    })
    return 'no_registrada'
  }
  return 'registrada'
}
