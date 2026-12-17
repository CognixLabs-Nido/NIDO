// @vitest-environment node
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Una invitación ACEPTADA que se vuelve a abrir (2026-12-17). Antes, quien la abría sin sesión, con otra cuenta
 * o con Auth caído leía «Este enlace ya no es válido… pide una nueva invitación», y la pedía sin necesitarla.
 * Ahora: a «Esta invitación ya se aceptó», salvo el propio invitado con sesión, que va a su panel.
 */
const h = vi.hoisted(() => ({
  aceptada: true,
  expira: '2999-01-01T00:00:00Z',
  auth: 'sin-sesion' as 'yo' | 'otra' | 'sin-sesion' | 'caido',
}))
vi.mock('next/navigation', () => ({
  redirect: (u: string) => {
    throw new Error(`REDIRECT ${u}`)
  },
}))
vi.mock('@/shared/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        if (h.auth === 'caido')
          return { data: { user: null }, error: new AuthRetryableFetchError('x', 503) }
        if (h.auth === 'sin-sesion') return { data: { user: null }, error: null }
        const email = h.auth === 'yo' ? 'Tutora@Example.test' : 'otra@example.test'
        return { data: { user: { id: 'u1', email } }, error: null }
      },
    },
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleClient: () => ({
    from: () => {
      const c: Record<string, unknown> = {}
      c.select = () => c
      c.eq = () => c
      c.maybeSingle = async () => ({
        data: {
          email: 'tutora@example.test',
          rol_objetivo: 'tutor_legal',
          nombre_completo: 'Tutora Demo',
          nino_id: 'nino-1',
          centro_id: 'centro-1',
          expires_at: h.expira,
          accepted_at: h.aceptada ? '2026-12-01T10:00:00Z' : null,
          rejected_at: null,
        },
        error: null,
      })
      return c
    },
  }),
}))

const { default: InvitationPage } = await import('../page')
const TOKEN = '00000000-0000-4000-8000-000000000001'
async function adonde(): Promise<string> {
  try {
    await InvitationPage({ params: Promise.resolve({ locale: 'es', token: TOKEN }) })
    return 'SIN REDIRECT'
  } catch (e) {
    return (e as Error).message
  }
}

beforeEach(() => {
  h.aceptada = true
  h.expira = '2999-01-01T00:00:00Z'
  h.auth = 'sin-sesion'
})

describe('/invitation/[token] aceptada', () => {
  it('premisa: el propio invitado con sesión va a su panel, no a ninguna página de enlace', async () => {
    h.auth = 'yo'
    const r = await adonde()
    expect(r).toMatch(/^REDIRECT \/es\//)
    expect(r).not.toContain('/invitation/expired')
  })

  it.each(['sin-sesion', 'otra', 'caido'] as const)(
    'con %s: «ya se aceptó», no «enlace no válido»',
    async (modo) => {
      h.auth = modo
      expect(await adonde()).toBe('REDIRECT /es/invitation/expired?motivo=aceptada')
    }
  )

  it('aceptada y con la fecha ya pasada: sigue siendo «ya se aceptó»', async () => {
    h.expira = '2020-01-01T00:00:00Z'
    expect(await adonde()).toBe('REDIRECT /es/invitation/expired?motivo=aceptada')
  })

  it('contraste: caducada SIN aceptar → el enlace ya no vale', async () => {
    h.aceptada = false
    h.expira = '2020-01-01T00:00:00Z'
    expect(await adonde()).toBe('REDIRECT /es/invitation/expired')
  })
})
