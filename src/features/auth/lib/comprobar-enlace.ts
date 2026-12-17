import type { SupabaseClient } from '@supabase/supabase-js'

import { logger } from '@/shared/lib/logger'

import { authNoContesta } from './auth-no-contesta'

export type EstadoEnlace = 'lista' | 'no_sirve' | 'no_comprobado'

/**
 * Qué pasa con el enlace de «nueva contraseña» al abrirlo (`/reset-password`).
 *
 * `initialize()` devuelve el error del canje del enlace (el `?code=` de PKCE o el `#error=` que pone
 * GoTrue si caducó); `getSession()`, la sesión que dejó. Antes solo se miraba la sesión: sin ella, la
 * pantalla se quedaba en «Cargando...» para siempre, también con un enlace caducado de verdad (medido en
 * producción el 2026-12-17).
 *
 * - `lista`: hay sesión de recuperación; se pinta el formulario.
 * - `no_sirve`: Auth contestó que no (caducado, ya usado, abierto en otro navegador: sin el verificador
 *   PKCE no hay canje) o no había enlace.
 * - `no_comprobado`: Auth no contestó. Reintentar no sirve: auth-js borra el verificador también cuando
 *   el canje falla por la red (medido en local: al recargar, `no_sirve`).
 */
export async function comprobarEnlace(
  auth: Pick<SupabaseClient['auth'], 'initialize' | 'getSession'>
): Promise<EstadoEnlace> {
  try {
    const { error: alCanjear } = await auth.initialize()
    if (authNoContesta(alCanjear)) {
      logger.warn('comprobarEnlace: Auth no contestó al canjear', alCanjear?.name)
      return 'no_comprobado'
    }
    const { data, error } = await auth.getSession()
    if (error) {
      if (authNoContesta(error)) {
        logger.warn('comprobarEnlace: Auth no contestó al leer la sesión', error.name)
        return 'no_comprobado'
      }
      return 'no_sirve'
    }
    return data.session ? 'lista' : 'no_sirve'
  } catch (e) {
    logger.warn('comprobarEnlace lanzó', e instanceof Error ? e.name : String(e))
    return 'no_comprobado'
  }
}
