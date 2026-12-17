// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

/**
 * El correo del olvido cuando no se puede leer la CUENTA de un destinatario (`auth.admin.getUserById`),
 * decisión del 2026-12-17. Antes: `const { data: cuenta } = …` sin mirar el `error` y `continue`; el correo
 * de esa persona no existía, nada iba a Sentry, y en la purga (`purgarYAvisar`, que solo para con `null`)
 * se purgaba igual: después ya no hay dirección, y esa persona no sabría nunca que sus datos se borraron.
 * Ahora es «no se sabe a quién avisar»: `null`, a Sentry, y la purga no corre y se reintenta.
 * Fixtures ficticios. Corre `purgarYAvisar` con el `prepararAvisoFamilia` de verdad (sin mock).
 */
vi.mock('server-only', () => ({}))
const { estado, logError } = vi.hoisted(() => ({
  estado: { cuentaCaida: null as string | null },
  logError: vi.fn(),
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: logError, warn: vi.fn(), info: vi.fn() },
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (k: string) => k,
}))
vi.mock('@/features/push/lib/audiencia', () => ({ idiomasDeUsuarios: async () => new Map() }))
vi.mock('@/shared/lib/app-url', () => ({ getAppUrl: () => 'https://nido.example' }))
vi.mock('@/lib/supabase/admin', () => ({ createServiceRoleClient: vi.fn() }))
const { envio } = vi.hoisted(() => ({
  envio: { resultado: { enviado: true } as { enviado: true } | { enviado: false; motivo: string } },
}))
vi.mock('@/shared/lib/correo/enviar-correo', () => ({ enviarCorreo: async () => envio.resultado }))

const service = {
  rpc: async () => ({ data: [{ usuario_id: 'u-1' }, { usuario_id: 'u-2' }], error: null }),
  from: (tabla: string) => {
    const c: Record<string, unknown> = {}
    for (const m of ['select', 'eq']) c[m] = () => c
    c.maybeSingle = async () => ({
      data: tabla === 'centros' ? { nombre: 'CEI Ejemplo' } : { centro_id: 'c-1' },
      error: null,
    })
    return c
  },
  auth: {
    admin: {
      getUserById: async (id: string) =>
        id === estado.cuentaCaida
          ? { data: { user: null }, error: { status: 500, message: 'caída' } }
          : { data: { user: { email: `${id}@example.test` } }, error: null },
    },
  },
} as unknown as SupabaseClient<Database>

const { prepararAvisoFamilia, enviarAvisos } = await import('../avisar')
const { purgarYAvisar } = await import('../../actions/purgar-vencidos')
const pendiente = {
  solicitud_id: 'sol-1',
  sujeto_tipo: 'nino',
  sujeto_id: 'n-1',
  centro_id: 'c-1',
} as Parameters<typeof purgarYAvisar>[1]
const enSentry = () => logError.mock.calls.map((c) => String(c[0]))

beforeEach(() => {
  estado.cuentaCaida = null
  envio.resultado = { enviado: true }
  logError.mockClear()
})

describe('el aviso del olvido con la cuenta de un destinatario sin leer', () => {
  it('premisa: con las dos cuentas leídas, dos correos y nada en Sentry', async () => {
    const correos = await prepararAvisoFamilia(service, 'sol-1', 'confirmada')
    expect(correos?.map((c) => c.para)).toEqual(['u-1@example.test', 'u-2@example.test'])
    expect(enSentry()).toEqual([])
  })

  it('sin poder leer una cuenta: null (no «uno menos»), y va a Sentry', async () => {
    estado.cuentaCaida = 'u-2'
    const correos = await prepararAvisoFamilia(service, 'sol-1', 'confirmada')
    expect.soft(correos).toBeNull()
    expect.soft(enSentry()).toContainEqual(expect.stringContaining('cuenta del destinatario'))
  })

  it('en la purga: sin poder leer una cuenta, no se purga y el error llega al bucle', async () => {
    estado.cuentaCaida = 'u-2'
    const purgar = vi.fn(async () => {})
    await expect.soft(purgarYAvisar(service, pendiente, purgar)).rejects.toThrow(/no se purga/)
    expect.soft(purgar).not.toHaveBeenCalled()
  })

  it('premisa de la purga: con las cuentas leídas, sí purga', async () => {
    const purgar = vi.fn(async () => {})
    await purgarYAvisar(service, pendiente, purgar)
    expect(purgar).toHaveBeenCalledOnce()
  })

  it('un correo que no sale (Resend caído) va a Sentry, sin la dirección', async () => {
    const correo = { para: 'u-1@example.test', asunto: 'a', texto: 't', html: '' }
    expect(await enviarAvisos([correo]), 'premisa: con el envío bien, sale').toBe(1)
    expect(enSentry()).toEqual([])
    envio.resultado = { enviado: false, motivo: 'fallo' }
    expect(await enviarAvisos([correo])).toBe(0)
    expect(enSentry()).toEqual(['olvido: el aviso a la familia no salió'])
    expect(JSON.stringify(logError.mock.calls)).not.toContain('example.test')
  })
})
