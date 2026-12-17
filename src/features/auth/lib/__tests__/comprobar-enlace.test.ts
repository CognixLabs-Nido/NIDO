import {
  AuthApiError,
  AuthImplicitGrantRedirectError,
  AuthPKCECodeVerifierMissingError,
  AuthRetryableFetchError,
  AuthUnknownError,
  type Session,
} from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const { comprobarEnlace } = await import('../comprobar-enlace')

/**
 * El «Cargando...» eterno de /reset-password (medido en producción el 2026-12-17 con un enlace caducado).
 * Medido también en la app (next dev, Auth interceptado): ~/nido-logs/20/leer-usuario/reset-local-*.log.
 * Aquí, la tabla de errores con las clases de auth-js de verdad.
 */
const SESION = { access_token: 't' } as Session

function auth(alCanjear: unknown, sesion: Session | null, errSesion: unknown = null) {
  return {
    initialize: vi.fn(async () => ({ error: alCanjear })),
    getSession: vi.fn(async () => ({ data: { session: sesion }, error: errSesion })),
  } as unknown as Parameters<typeof comprobarEnlace>[0]
}

describe('comprobarEnlace', () => {
  it('premisa: con sesión de recuperación y canje limpio, el formulario', async () => {
    expect(await comprobarEnlace(auth(null, SESION))).toBe('lista')
  })

  it.each([
    ['sin enlace ni sesión', null],
    [
      'GoTrue lo rechazó (#error=otp_expired)',
      new AuthImplicitGrantRedirectError('Email link is invalid or has expired'),
    ],
    ['abierto en otro navegador (sin verificador PKCE)', new AuthPKCECodeVerifierMissingError()],
    [
      'canje con 4xx (código caducado o usado)',
      new AuthApiError('invalid flow state', 400, 'flow_state_expired'),
    ],
  ])('%s → «ya no sirve», nunca «Cargando...»', async (_n, err) => {
    expect(await comprobarEnlace(auth(err, null))).toBe('no_sirve')
  })

  it.each([
    ['red caída / 503', new AuthRetryableFetchError('Service Unavailable', 503)],
    ['500', new AuthApiError('boom', 500, undefined)],
    ['429', new AuthApiError('too many', 429, 'over_request_rate_limit')],
    ['fetch lanzó sin forma de Auth', new AuthUnknownError('x', new TypeError('fetch failed'))],
  ])('Auth no contestó al canjear (%s) → «no se ha podido comprobar»', async (_n, err) => {
    expect(await comprobarEnlace(auth(err, null))).toBe('no_comprobado')
  })

  it('Auth no contestó al leer la sesión → «no se ha podido comprobar»', async () => {
    expect(await comprobarEnlace(auth(null, null, new AuthRetryableFetchError('x', 0)))).toBe(
      'no_comprobado'
    )
  })

  it('si algo lanza, tampoco se queda colgado', async () => {
    const a = {
      initialize: vi.fn(async () => {
        throw new Error('x')
      }),
      getSession: vi.fn(),
    }
    expect(await comprobarEnlace(a as unknown as Parameters<typeof comprobarEnlace>[0])).toBe(
      'no_comprobado'
    )
  })
})
