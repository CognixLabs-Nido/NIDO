import { isAuthApiError, isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js'

/**
 * ¿Este error de Auth es que Auth NO HA CONTESTADO, y no un «no» suyo?
 *
 * Medido con el cliente real (`auth-caido-getuser.test.ts`): con la red caída o un 502-504 auth-js
 * devuelve `AuthRetryableFetchError`; con un 500, `AuthApiError` de status 500; con 429, `AuthApiError`
 * de status 429. Ninguno de esos es «no hay sesión»: la sesión sigue viva y lo que toca es «no se ha
 * podido leer». Lo que sí es un «no» de Auth (sesión inexistente, token inválido, enlace caducado, el
 * verificador PKCE que falta) llega como otro `AuthError` o como un 4xx, y eso devuelve `false`.
 */
export function authNoContesta(error: unknown): boolean {
  if (!error) return false
  if (isAuthRetryableFetchError(error)) return true
  if (isAuthApiError(error)) return error.status >= 500 || error.status === 429
  // Lo que no tiene forma de Auth (o AuthUnknownError: fetch lanzó algo sin respuesta) tampoco es un «no».
  return !isAuthError(error) || error.name === 'AuthUnknownError'
}
