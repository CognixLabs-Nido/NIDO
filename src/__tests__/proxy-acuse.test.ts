// @vitest-environment node
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La puerta del acuse al entrar (decisión de Jose del 2026-12-03, opción B): a quien le faltan los términos o la
 * privacidad en su versión vigente, el proxy lo manda a `/aceptar-terminos` con la ruta a la que iba, antes que
 * nada (también al superusuario, antes de `is_superadmin`). Con la lectura caída, «no se ha podido leer»: ni se le
 * pide lo que quizá ya aceptó ni se le deja pasar. Con la lectura REAL (`acusesQueFaltan`) sobre un cliente falso.
 */

const VIGENTE = {
  consentimiento_terminos_version: 'v1.0',
  consentimiento_privacidad_version: 'v1.0',
}
const estado = vi.hoisted(() => ({
  user: { id: 'u-1' } as { id: string } | null,
  usuario: { data: null as unknown, error: null as unknown },
  leidos: [] as string[],
  rpcs: [] as string[],
}))

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: estado.user }, error: null }) },
    rpc: async (nombre: string) => {
      estado.rpcs.push(nombre)
      return { data: true, error: null }
    },
    from: (tabla: string) => ({
      select: () => ({
        eq: (_c: string, v: string) => {
          if (tabla === 'usuarios') {
            estado.leidos.push(v)
            return { maybeSingle: async () => estado.usuario }
          }
          return { is: async () => ({ data: [{ rol: 'admin' }], error: null }) }
        },
      }),
    }),
  }),
}))

vi.mock('next-intl/middleware', async () => {
  const { NextResponse } = await import('next/server')
  return {
    default: () => (request: NextRequest) =>
      NextResponse.next({ request: { headers: request.headers } }),
  }
})

const { default: proxy } = await import('../proxy')

const peticion = (ruta: string) => new NextRequest(`http://localhost:3000${ruta}`)

beforeEach(() => {
  estado.user = { id: 'u-1' }
  estado.usuario = { data: VIGENTE, error: null }
  estado.leidos = []
  estado.rpcs = []
})

describe('proxy — la puerta del acuse', () => {
  it('premisa: con el acuse vigente pasa, y se lee el de la cuenta de la sesión', async () => {
    const res = await proxy(peticion('/es/admin'))
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.get('x-middleware-rewrite')).toBeNull()
    expect(estado.leidos).toEqual(['u-1'])
  })

  it('sin acuse (la cuenta hecha a mano): a /aceptar-terminos, con la ruta a la que iba', async () => {
    estado.usuario = {
      data: { consentimiento_terminos_version: null, consentimiento_privacidad_version: null },
      error: null,
    }
    const res = await proxy(peticion('/es/admin/ninos?aula=a-1'))
    const destino = new URL(res.headers.get('location') ?? 'http://x/')
    expect(destino.pathname).toBe('/es/aceptar-terminos')
    expect(destino.searchParams.get('returnTo')).toBe('/es/admin/ninos?aula=a-1')
  })

  it('con una versión vieja de uno solo (el día que suba): también', async () => {
    estado.usuario = {
      data: { consentimiento_terminos_version: 'v1.0', consentimiento_privacidad_version: 'v0.9' },
      error: null,
    }
    const res = await proxy(peticion('/es/family'))
    expect(res.headers.get('location')).toContain('/es/aceptar-terminos')
  })

  it('el superusuario también, antes de preguntar is_superadmin', async () => {
    estado.usuario = {
      data: { consentimiento_terminos_version: null, consentimiento_privacidad_version: null },
      error: null,
    }
    const res = await proxy(peticion('/es/plataforma'))
    expect(res.headers.get('location')).toContain('/es/aceptar-terminos')
    expect(estado.rpcs).toEqual([])
  })

  it('la propia página del acuse no se gatea (si no, no habría salida)', async () => {
    estado.usuario = {
      data: { consentimiento_terminos_version: null, consentimiento_privacidad_version: null },
      error: null,
    }
    const res = await proxy(peticion('/es/aceptar-terminos?returnTo=%2Fes%2Fadmin'))
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.get('x-middleware-rewrite')).toBeNull()
    expect(estado.leidos).toEqual([])
  })

  it('una ruta pública no lo lee: /login, /terms', async () => {
    for (const r of ['/es/login', '/es/terms']) {
      const res = await proxy(peticion(r))
      expect(res.headers.get('location')).toBeNull()
    }
    expect(estado.leidos).toEqual([])
  })

  it('con la lectura caída: «no se ha podido leer», ni el acuse ni pasar', async () => {
    estado.usuario = { data: null, error: { code: '57014', message: 'caída' } }
    const res = await proxy(peticion('/va/teacher'))
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.get('x-middleware-rewrite')).toBe('http://localhost:3000/va/no-se-pudo-leer')
  })

  it('sin fila en usuarios: tampoco se pide (registrar no podría ponerla), «no se ha podido leer»', async () => {
    estado.usuario = { data: null, error: null }
    const res = await proxy(peticion('/es/admin'))
    expect(res.headers.get('x-middleware-rewrite')).toBe('http://localhost:3000/es/no-se-pudo-leer')
  })
})
