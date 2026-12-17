import type { SupabaseClient, User } from '@supabase/supabase-js'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { logger } from '@/shared/lib/logger'

import { authNoContesta } from './auth-no-contesta'

/**
 * Quién es la persona, con las TRES salidas que `auth.getUser()` mezclaba en dos (decisión del usuario del
 * 2026-12-17, `docs/specs/fallos-leidos-c/decisiones/2026-12-17-leerusuario-…`).
 *
 * Medido con el cliente real (`auth-caido-getuser.test.ts`): con Auth caído (red, 5xx, 429) `getUser`
 * devuelve `{ user: null, error }` sin lanzar y SIN borrar la sesión; 162 de los 168 sitios lo leían como
 * «sin sesión» y hacían otra cosa que mandar al login: «no tienes permiso», una lista vacía, un 404, una
 * escritura con el autor a NULL.
 *
 * - `ok`: el usuario.
 * - `sin_sesion`: Auth contestó que no hay sesión (o no había cookie). Es la única que manda al login.
 * - `auth_no_contesta`: no se sabe quién es; la sesión puede estar viva. «No se ha podido leer», nunca
 *   «no eres tú», «no hay» ni «no tienes permiso».
 *
 * Es el ÚNICO sitio que llama a `auth.getUser()` (regla `nido/lectura-mira-el-error`).
 */
export type LecturaUsuario =
  | { estado: 'ok'; user: User }
  | { estado: 'sin_sesion' }
  | { estado: 'auth_no_contesta'; error: unknown }

type ConAuth = { auth: Pick<SupabaseClient['auth'], 'getUser'> }

export async function leerUsuario(supabase: ConAuth): Promise<LecturaUsuario> {
  let r: Awaited<ReturnType<ConAuth['auth']['getUser']>>
  try {
    r = await supabase.auth.getUser()
  } catch (e) {
    logger.warn('leerUsuario: getUser lanzó', e instanceof Error ? e.name : String(e))
    return { estado: 'auth_no_contesta', error: e }
  }
  const { data, error } = r
  if (authNoContesta(error)) {
    logger.warn('leerUsuario: Auth no contestó', error?.name, error?.status)
    return { estado: 'auth_no_contesta', error }
  }
  if (data.user) return { estado: 'ok', user: data.user }
  return { estado: 'sin_sesion' }
}

/**
 * Lo mismo, con la forma de la casa para lecturas: el usuario, `null` si NO HAY SESIÓN, y `LecturaFallida`
 * si Auth no contestó. La página la pinta su `error.tsx` («No se ha podido leer»); la acción, su
 * `falloDeLectura` (`common.lectura_fallida`). Así la rama `if (!user)` de cada sitio vuelve a decir la
 * verdad: solo corre cuando de verdad no hay sesión.
 */
export async function usuarioOLanza(supabase: ConAuth, donde: string): Promise<User | null> {
  const u = await leerUsuario(supabase)
  if (u.estado === 'auth_no_contesta') {
    throw new LecturaFallida(`usuario:${donde}`, { message: 'Auth no contestó' })
  }
  return u.estado === 'ok' ? u.user : null
}
