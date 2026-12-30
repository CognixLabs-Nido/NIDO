import type { Rol } from './resolver'

/**
 * El perfil activo (decisiones del 2026-12-28, «la profesora que es madre en su mismo centro entra como familia» y
 * «el perfil activo elige y no autoriza»): con qué sombrero está la persona en las áreas que comparten todos
 * (`/messages`, `/citas`, `/reminders`) y en la app.
 *
 * En la web es una cookie, que pone el proxy al entrar en `/family` (familia) o en `/teacher` (profesora); en la app,
 * la cabecera `X-Nido-Perfil`. Ni una ni otra autorizan nada: `rolActivo` solo elige entre los roles que la persona
 * YA tiene en el centro, y la RLS sigue autorizando cada fila. Sin elegir, o con un valor que no es uno de los suyos,
 * el rol más alto, como hasta ahora: para quien tiene un solo perfil no cambia nada.
 *
 * Dirección no tiene otro sombrero en su centro (decisión del 2026-12-28, «Dirección sigue fuera de /family, y ahora
 * se sostiene sola»): quien tiene `admin` entre los roles del centro (la admin, la directora, el superusuario) está
 * siempre como Dirección.
 */

export type PerfilElegido = 'familia' | 'profesora'

export const COOKIE_PERFIL_ACTIVO = 'nido_perfil'

export const OPCIONES_COOKIE_PERFIL_ACTIVO = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 365,
}

/** La cabecera con la que la app dice su perfil. */
export const CABECERA_PERFIL = 'x-nido-perfil'

/** El valor de la cookie o de la cabecera, si es uno de los dos; cualquier otro no cuenta. */
export function perfilElegido(valor: string | null | undefined): PerfilElegido | null {
  return valor === 'familia' || valor === 'profesora' ? valor : null
}

/** El perfil que elige entrar en un área de la web (`rest` sin el locale), o `null` si esa área no elige. */
export function perfilDeLaRuta(rest: string): PerfilElegido | null {
  if (/^\/family(\/|$)/.test(rest)) return 'familia'
  if (/^\/teacher(\/|$)/.test(rest)) return 'profesora'
  return null
}

/**
 * El rol con el que está la persona en el centro: el elegido, si es uno de los suyos; si no, el más alto. `roles` va
 * de más a menos privilegios (`centrosDelUsuario`), así que `roles[0]` es el de hoy.
 */
export function rolActivo(roles: readonly Rol[], elegido: PerfilElegido | null): Rol {
  const masAlto = roles[0]!
  if (roles.includes('admin')) return 'admin'
  if (elegido === 'familia') {
    if (roles.includes('tutor_legal')) return 'tutor_legal'
    if (roles.includes('autorizado')) return 'autorizado'
  }
  if (elegido === 'profesora' && roles.includes('profe')) return 'profe'
  return masAlto
}
