// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Cerrar sesión cuando GoTrue no contesta (2026-12-17, decisión de Jose, opción A). `auth-js` devuelve el error sin
 * quitar la sesión; antes la acción redirigía al login igual y la sesión se quedaba en el dispositivo. Mide que tras
 * el fallo no queda NINGUNA cookie de sesión, que las demás se quedan, que va a Sentry y que el revoke se reintenta
 * una vez después de responder. Fixtures ficticios.
 */
const h = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  gotrueCaido: false,
  reintentoFalla: false,
  despues: [] as Array<() => Promise<void>>,
  logError: vi.fn(),
  revocar: vi.fn(),
}))

vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abcdproyecto.supabase.co')
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: h.logError, warn: vi.fn(), info: vi.fn() },
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...h.jar].map(([name, value]) => ({ name, value })),
    delete: (n: string) => h.jar.delete(n),
    set: (n: string, v: string) => h.jar.set(n, v),
  }),
}))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`)
  },
}))
vi.mock('next/server', () => ({ after: (fn: () => Promise<void>) => h.despues.push(fn) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 'token-ficticio' } },
        error: null,
      }),
      signOut: async () =>
        h.gotrueCaido ? { error: { status: 500, message: 'caída' } } : { error: null },
    },
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleClient: () => ({
    auth: {
      admin: {
        signOut: async (t: string) => {
          h.revocar(t)
          return { error: h.reintentoFalla ? { status: 500, message: 'caída' } : null }
        },
      },
    },
  }),
}))

const { signOut } = await import('../sign-out')
const { esCookieDeSesion } = await import('../../lib/cookies-de-sesion')

const SESION = [
  'sb-abcdproyecto-auth-token.0',
  'sb-abcdproyecto-auth-token.1',
  'sb-abcdproyecto-auth-token-code-verifier',
]
const OTRAS = ['NEXT_LOCALE', 'sb-otroproyecto-auth-token', 'sb-abcdproyecto-auth-token-x']
const enSentry = () => h.logError.mock.calls.map((c) => String(c[0]))
const deSesion = () => [...h.jar.keys()].filter((n) => esCookieDeSesion(n))

beforeEach(() => {
  h.jar = new Map([...SESION, ...OTRAS, 'nido_centro_activo'].map((n) => [n, 'v']))
  h.gotrueCaido = false
  h.reintentoFalla = false
  h.despues = []
  h.logError.mockClear()
  h.revocar.mockClear()
})

describe('signOut con GoTrue caído', () => {
  it('premisa: las tres de sesión se reconocen como tales, y las otras no', () => {
    expect(deSesion()).toEqual(SESION)
    expect(OTRAS.filter((n) => esCookieDeSesion(n))).toEqual([])
  })

  it('no queda ninguna cookie de sesión, las demás se quedan, y va a Sentry', async () => {
    h.gotrueCaido = true
    await expect(signOut('es')).rejects.toThrow('NEXT_REDIRECT /es/login')
    expect(deSesion()).toEqual([])
    expect([...h.jar.keys()].sort()).toEqual([...OTRAS].sort())
    expect(enSentry()).toEqual([
      'escritura secundaria fallida (cerrar sesión: GoTrue no revocó la sesión)',
    ])
  })

  it('el revoke se reintenta una vez después de responder; si tampoco sale, a Sentry', async () => {
    h.gotrueCaido = true
    h.reintentoFalla = true
    await expect(signOut('es')).rejects.toThrow('NEXT_REDIRECT')
    expect(h.revocar, 'nada antes de responder').not.toHaveBeenCalled()
    expect(h.despues).toHaveLength(1)
    await h.despues[0]!()
    expect(h.revocar).toHaveBeenCalledWith('token-ficticio')
    expect(enSentry()).toContain(
      'escritura secundaria fallida (cerrar sesión: el reintento de revocar tampoco)'
    )
  })

  it('con GoTrue bien: no se toca ninguna cookie a mano, ni Sentry, ni reintento', async () => {
    await expect(signOut('es')).rejects.toThrow('NEXT_REDIRECT /es/login')
    expect(deSesion()).toEqual(SESION)
    expect(enSentry()).toEqual([])
    expect(h.despues).toHaveLength(0)
  })
})
