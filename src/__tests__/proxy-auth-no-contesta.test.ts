// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * El proxy con Auth caído y la sesión VIVA (decisión del usuario del 2026-12-17): «no se ha podido leer» con
 * «Reintentar», en la misma dirección; NUNCA al login («destructivo y además mentira: la sesión está viva y la
 * persona pierde lo que estaba haciendo»). El caso que importa: el intermitente y el 429, la profesora pasando
 * lista en la tablet.
 *
 * El proxy REAL con el cliente REAL (`@supabase/ssr` + supabase-js) y la sesión en la cookie, como la deja la
 * librería; lo único simulado es el `fetch` (lo que contesta GoTrue y PostgREST). Medido también en la app
 * (next dev contra un Supabase falso): ~/nido-logs/20/leer-usuario/proxy-local-*.log.
 * Control negativo: si el proxy vuelve a redirigir con Auth caído, los asertos de «no al login» se ponen rojos.
 */
const h = vi.hoisted(() => ({
  gotrue: 'ok' as 'ok' | 'red' | '503' | '500' | '429' | 'sin-sesion',
  llamadasAuth: 0,
}))

const URL_SB = 'https://abcdproyecto.supabase.co'
const U = '00000000-0000-4000-8000-0000000000aa'
vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', URL_SB)
vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-ficticia')
vi.mock('@/shared/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('next-intl/middleware', async () => {
  const { NextResponse } = await import('next/server')
  return {
    default: () => (request: NextRequest) => {
      const headers = new Headers(request.headers)
      headers.set('X-NEXT-INTL-LOCALE', 'es')
      return NextResponse.next({ request: { headers } })
    },
  }
})

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const ahora = Math.floor(Date.now() / 1000)
const JWT = [
  b64({ alg: 'HS256', typ: 'JWT' }),
  b64({ sub: U, role: 'authenticated', aud: 'authenticated', exp: ahora + 3600, iat: ahora }),
  'firma-ficticia',
].join('.')
const USUARIO = {
  id: U,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'profe@ejemplo.test',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
}
const SESION = {
  access_token: JWT,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: ahora + 3600,
  refresh_token: 'r',
  user: USUARIO,
}
const COOKIE = 'sb-abcdproyecto-auth-token'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function fetchFalso(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input)
  const accept = new Headers(init?.headers).get('accept') ?? ''
  if (url.startsWith(`${URL_SB}/auth/v1/user`)) {
    h.llamadasAuth++
    if (h.gotrue === 'red') throw new TypeError('fetch failed')
    if (h.gotrue === '503') return json(503, { message: 'upstream' })
    if (h.gotrue === '500') return json(500, { message: 'interno' })
    if (h.gotrue === '429') return json(429, { code: 'over_request_rate_limit', message: 'x' })
    if (h.gotrue === 'sin-sesion')
      return json(403, { code: 'session_not_found', error_code: 'session_not_found', message: 'x' })
    return json(200, USUARIO)
  }
  if (url.startsWith(`${URL_SB}/rest/v1/usuarios`)) {
    const fila = {
      consentimiento_terminos_version: 'v1.0',
      consentimiento_privacidad_version: 'v1.0',
    }
    return json(200, accept.includes('object') ? fila : [fila])
  }
  if (url.startsWith(`${URL_SB}/rest/v1/roles_usuario`)) return json(200, [{ rol: 'profe' }])
  if (url.startsWith(`${URL_SB}/rest/v1/rpc/`)) return json(200, false)
  return json(404, {})
}

const { default: proxy } = await import('../proxy')

function peticion(ruta: string) {
  return new NextRequest(`http://localhost:3000${ruta}`, {
    headers: { cookie: `${COOKIE}=base64-${b64(SESION)}; NEXT_LOCALE=es` },
  })
}
const RUTA = '/es/teacher/aula/a1/asistencia'
const reescritaA = (res: Response) => res.headers.get('x-middleware-rewrite')
const aLogin = (res: Response) => (res.headers.get('location') ?? '').includes('/login')

beforeEach(() => {
  h.gotrue = 'ok'
  h.llamadasAuth = 0
  vi.stubGlobal('fetch', vi.fn(fetchFalso))
})
afterEach(() => vi.unstubAllGlobals())

describe('proxy — Auth no contesta con la sesión viva', () => {
  it('premisa: con Auth contestando, la profe pasa a su pantalla (ni login ni «no se ha podido leer»)', async () => {
    const res = await proxy(peticion(RUTA))
    expect(h.llamadasAuth).toBe(1)
    expect(res.status).toBe(200)
    expect(aLogin(res)).toBe(false)
    expect(reescritaA(res)).toBeNull()
  })

  it.each(['503', 'red', '500', '429'] as const)(
    'Auth %s: se queda en la misma dirección con «no se ha podido leer», NO va al login',
    async (modo) => {
      h.gotrue = modo
      const res = await proxy(peticion(RUTA))
      expect(h.llamadasAuth).toBeGreaterThan(0)
      expect(aLogin(res)).toBe(false)
      expect(res.headers.get('location')).toBeNull()
      expect(reescritaA(res)).toContain('/es/no-se-pudo-leer')
      // La sesión no se toca: ninguna cookie de sesión borrada en la respuesta.
      expect(
        res.cookies.getAll().filter((c) => c.name.startsWith(COOKIE) && c.value === '')
      ).toEqual([])
    }
  )

  it('el reintento funciona: la misma petición con Auth de vuelta pasa', async () => {
    h.gotrue = '503'
    expect(reescritaA(await proxy(peticion(RUTA)))).toContain('/es/no-se-pudo-leer')
    h.gotrue = 'ok'
    const res = await proxy(peticion(RUTA))
    expect(aLogin(res)).toBe(false)
    expect(reescritaA(res)).toBeNull()
    expect(res.status).toBe(200)
  })

  it('contraste: Auth dice que la sesión NO existe → al login (la rama del login sigue viva)', async () => {
    h.gotrue = 'sin-sesion'
    const res = await proxy(peticion(RUTA))
    expect(aLogin(res)).toBe(true)
  })
})
