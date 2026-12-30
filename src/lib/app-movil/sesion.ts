import 'server-only'

import { AsyncLocalStorage } from 'node:async_hooks'

import type { PerfilElegido } from '@/features/centros/contexto/perfil-activo'

/**
 * La sesión de una petición de la app móvil (decisión del 2026-12-27, «La app va contra una API nueva dentro de
 * la web»: docs/specs/app-movil/decisiones/2026-12-27-la-app-va-contra-una-api-nueva-dentro-de-la-web.md).
 *
 * La web sabe quién es y en qué centro está por sus cookies; la app no tiene cookies: manda el token de Supabase
 * en `Authorization: Bearer …`, el centro en `X-Nido-Centro` y el perfil en `X-Nido-Perfil`. Esta sesión vive solo mientras corre una ruta de
 * `src/app/api/app/` (`rutaDeLaApp`), y con ella `createClient()` y `getEstadoCentro()` leen el token y el centro
 * de aquí en vez de las cookies. Así las lecturas y las acciones de `src/` son las MISMAS para la web y la app: lo
 * que ya está medido sigue siendo lo que corre.
 *
 * Fuera de una ruta de la app no hay sesión (`null`), y la web sigue exactamente como estaba.
 */
export interface SesionDeLaApp {
  /** El token de acceso de Supabase de la persona, o `null` (solo `entrar`, que todavía no lo tiene). */
  token: string | null
  /** El centro que la app dice tener elegido (`X-Nido-Centro`), o `null`. No autoriza nada: lo vale la RLS. */
  centroId: string | null
  /**
   * El perfil que la app dice llevar puesto (`X-Nido-Perfil`: `familia` o `profesora`), o `null`. Elige entre los roles
   * de la persona en el centro, no autoriza nada (`perfil-activo.ts`).
   */
  perfil: PerfilElegido | null
  /**
   * El almacén de la sesión de Supabase de ESTA petición: lo comparten todos los clientes que se crean mientras
   * dura (`createClient`). Lo siembra el token; y en `entrar`, donde aún no hay token, es donde `signIn` deja la
   * sesión que abre, y de donde la ruta la lee para dársela a la app (que no tiene cookies).
   */
  memoria: Map<string, string>
}

/** La clave de la sesión en `memoria`. */
export const CLAVE_SESION_APP = 'nido-app'

const almacen = new AsyncLocalStorage<SesionDeLaApp>()

export function sesionDeLaApp(): SesionDeLaApp | null {
  return almacen.getStore() ?? null
}

export function conSesionDeLaApp<T>(sesion: SesionDeLaApp, fn: () => Promise<T>): Promise<T> {
  return almacen.run(sesion, fn)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** El token de `Authorization: Bearer …`, o `null` si no viene o no tiene esa forma. */
export function tokenDeLaCabecera(valor: string | null): string | null {
  const m = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(valor ?? '')
  return m ? m[1]! : null
}

/** El centro de `X-Nido-Centro`, o `null` si no viene; un valor que no es un uuid tampoco cuenta. */
export function centroDeLaCabecera(valor: string | null): string | null {
  return valor && UUID.test(valor) ? valor.toLowerCase() : null
}

/**
 * La caducidad del token (`exp`, en segundos), leída sin verificar la firma: solo sirve para que el cliente de
 * Supabase sepa que la sesión está vigente. Quién es lo dice Auth al leer el usuario (`leerUsuario`), que sí lo
 * verifica. `null` si el token no se puede leer.
 */
export function caducidadDelToken(token: string): number | null {
  const partes = token.split('.')
  if (partes.length !== 3) return null
  try {
    const carga = JSON.parse(Buffer.from(partes[1]!, 'base64url').toString('utf8')) as {
      exp?: unknown
    }
    return typeof carga.exp === 'number' ? carga.exp : null
  } catch {
    return null
  }
}
