/**
 * Las cookies de la sesión de Supabase en este navegador (2026-12-17, el cierre de sesión que no contesta). La clave
 * es la de supabase-js por defecto, `sb-<primera etiqueta del host>-auth-token` (el cliente del servidor no la
 * cambia); @supabase/ssr la parte en trozos `<clave>.0`, `<clave>.1`… si no cabe en una, y guarda aparte el
 * `<clave>-code-verifier` del flujo PKCE. Solo esas: el idioma, el centro activo y las demás no son la sesión.
 */
export function claveDeSesion(url: string = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''): string {
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
}

export function esCookieDeSesion(nombre: string, clave: string = claveDeSesion()): boolean {
  const escapada = clave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${escapada}(-code-verifier)?(\\.(0|[1-9][0-9]*))?$`).test(nombre)
}
