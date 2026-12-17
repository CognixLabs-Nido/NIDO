// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Qué ve el código cuando Auth (GoTrue) no contesta a `auth.getUser()` (2026-12-17, la medida de los 168).
 *
 * Con el cliente REAL (`createClient` de `@/lib/supabase/server`, es decir `@supabase/ssr` + `supabase-js`), la
 * sesión guardada por la propia librería en las cookies, y lo único simulado: el `fetch` (lo que contesta GoTrue
 * y PostgREST). Mide cuatro cosas, porque de ellas depende qué hacen los 168 sitios:
 *  1. que un fallo de red o un 5xx de GoTrue se DEVUELVE como `{ user: null, error }`: no lanza;
 *  2. que por eso `llamarGoTrue('getUser', …)` da `indisponible: false` y el sitio va a su rama de «sin usuario»;
 *  3. que la sesión NO se borra (el contraste: «sesión inexistente» sí la borra, así que el aserto puede fallar);
 *  4. que la consulta de después sigue yendo a PostgREST con el token de la persona: lo que escriba, lo escribe
 *     como ella.
 * Fixtures ficticios.
 */
const h = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  gotrue: 'ok' as 'ok' | 'red' | '503' | '500' | 'sin-sesion',
  peticiones: [] as Array<{ url: string; auth: string | null }>,
}))

const URL_SB = 'https://abcdproyecto.supabase.co'
const U = '00000000-0000-4000-8000-0000000000aa'

vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL_SB)
vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-ficticia')
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...h.jar].map(([name, value]) => ({ name, value })),
    set: (n: string, v: string) => (v === '' ? h.jar.delete(n) : h.jar.set(n, v)),
  }),
}))
vi.mock('@/shared/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const ahora = Math.floor(Date.now() / 1000)
const JWT = [
  b64({ alg: 'HS256', typ: 'JWT' }),
  b64({
    sub: U,
    role: 'authenticated',
    aud: 'authenticated',
    exp: ahora + 3600,
    iat: ahora,
    session_id: 's1',
  }),
  'firma-ficticia',
].join('.')
const USUARIO = {
  id: U,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'p@ejemplo.test',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function fetchFalso(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input)
  const cab = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  h.peticiones.push({ url, auth: cab.get('authorization') })
  if (url.startsWith(`${URL_SB}/auth/v1/user`)) {
    if (h.gotrue === 'red') throw new TypeError('fetch failed')
    if (h.gotrue === '503') return json(503, { message: 'upstream' })
    if (h.gotrue === '500') return json(500, { message: 'interno' })
    if (h.gotrue === 'sin-sesion')
      return json(403, {
        code: 'session_not_found',
        error_code: 'session_not_found',
        message: 'Session from session_id claim in JWT does not exist',
      })
    return json(200, USUARIO)
  }
  if (url.startsWith(`${URL_SB}/rest/v1/`)) return json(200, [])
  return json(404, {})
}

const { createClient } = await import('@/lib/supabase/server')
const { llamarGoTrue } = await import('../llamar-gotrue')

const cookiesDeSesion = () =>
  [...h.jar.keys()].filter((n) => /^sb-abcdproyecto-auth-token(\.\d+)?$/.test(n))

beforeEach(async () => {
  h.jar = new Map([['NEXT_LOCALE', 'es']])
  h.gotrue = 'ok'
  h.peticiones = []
  vi.stubGlobal('fetch', vi.fn(fetchFalso))
  // La sesión la guarda la librería, como tras un login: así el formato de la cookie es el suyo.
  const s = await createClient()
  const { error } = await s.auth.setSession({
    access_token: JWT,
    refresh_token: 'refresco-ficticio',
  })
  expect(error).toBeNull()
  h.peticiones = []
})
afterEach(() => vi.unstubAllGlobals())

describe('getUser() con GoTrue caído, con el cliente real', () => {
  it('premisa y control positivo: con GoTrue bien, hay cookie de sesión y getUser da la persona', async () => {
    expect(cookiesDeSesion().length).toBeGreaterThan(0)
    const s = await createClient()
    const { data, error } = await s.auth.getUser()
    expect(error).toBeNull()
    expect(data.user?.id).toBe(U)
  })

  it.each(['red', '503', '500'] as const)(
    'GoTrue «%s»: DEVUELVE { user: null, error } sin lanzar, y llamarGoTrue da indisponible: false',
    async (modo) => {
      h.gotrue = modo
      const s = await createClient()
      const r = await s.auth.getUser() // si lanzara, el test caería aquí
      expect(r.data.user).toBeNull()
      expect(r.error).not.toBeNull()
      expect(r.error?.name).toBe(modo === '500' ? 'AuthApiError' : 'AuthRetryableFetchError')

      const s2 = await createClient()
      const envuelto = await llamarGoTrue('getUser', () => s2.auth.getUser())
      expect(envuelto.indisponible).toBe(false)
      expect(envuelto.data?.user ?? null).toBeNull()
    }
  )

  it('GoTrue caído NO borra la sesión, y la consulta de después va a PostgREST con el token de la persona', async () => {
    const antes = cookiesDeSesion()
    h.gotrue = 'red'
    const s = await createClient()
    const { data } = await s.auth.getUser()
    expect(data.user).toBeNull()
    expect(cookiesDeSesion()).toEqual(antes)

    await s.from('asistencias').select('id')
    const rest = h.peticiones.filter((p) => p.url.startsWith(`${URL_SB}/rest/v1/asistencias`))
    expect(rest).toHaveLength(1)
    expect(rest[0]!.auth).toBe(`Bearer ${JWT}`)
  })

  it('contraste: «sesión inexistente» SÍ borra la sesión (el aserto de arriba puede ponerse rojo)', async () => {
    expect(cookiesDeSesion().length).toBeGreaterThan(0)
    h.gotrue = 'sin-sesion'
    const s = await createClient()
    const { data, error } = await s.auth.getUser()
    expect(data.user).toBeNull()
    expect(error?.name).toBe('AuthSessionMissingError')
    expect(cookiesDeSesion()).toEqual([])
  })
})
