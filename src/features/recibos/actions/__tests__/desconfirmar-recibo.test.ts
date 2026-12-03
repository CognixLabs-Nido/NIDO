import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * `desconfirmarRecibo` con la lectura de remesas caída (2026-12-03, censo C, «otra»): antes contaba como «está
 * en una remesa» (`estaEnRemesa` → true). El candado seguía cerrado, que es lo bueno, pero el motivo era falso y
 * mandaba a Dirección a buscar una remesa que no existía. Ahora: «no se pudo leer», y nada llega a la base.
 */
const RECIBO = '00000000-0000-4000-8000-000000000001'
const h = vi.hoisted(() => ({
  remesasCaida: false,
  enRemesa: false,
  rpc: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (tabla: string) => {
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'is', 'limit']) c[m] = () => c
      c.maybeSingle = async () => ({
        data: {
          id: RECIBO,
          estado: 'pendiente_procesar',
          es_esporadico: false,
          devuelto_de_recibo_id: null,
        },
        error: null,
      })
      c.then = (res: (v: unknown) => unknown) =>
        Promise.resolve(
          tabla === 'recibos_remesa' && h.remesasCaida
            ? { data: null, error: { code: 'XX000', message: 'caída' } }
            : { data: h.enRemesa ? [{ id: 'rr-1' }] : [], error: null }
        ).then(res)
      return c
    },
    rpc: h.rpc,
  }),
}))

const { desconfirmarRecibo } = await import('../desconfirmar-recibo')

beforeEach(() => {
  h.remesasCaida = false
  h.enRemesa = false
  h.rpc.mockReset().mockResolvedValue({ data: false, error: null })
})

describe('desconfirmarRecibo — la remesa', () => {
  it('premisa: fuera de remesa, desconfirma', async () => {
    expect(await desconfirmarRecibo(RECIBO)).toEqual({
      success: true,
      data: { mesReabierto: false },
    })
    expect(h.rpc).toHaveBeenCalledWith('desconfirmar_recibo', { p_recibo_id: RECIBO })
  })

  it('en una remesa: no, con su motivo', async () => {
    h.enRemesa = true
    expect(await desconfirmarRecibo(RECIBO)).toEqual({
      success: false,
      error: 'recibos_panel.errors.recibo_en_remesa',
    })
    expect(h.rpc).not.toHaveBeenCalled()
  })

  it('con la lectura de remesas caída: no, y dice que no se pudo leer (no «está en una remesa»)', async () => {
    h.remesasCaida = true
    expect(await desconfirmarRecibo(RECIBO)).toEqual({
      success: false,
      error: 'common.lectura_fallida',
    })
    expect(h.rpc).not.toHaveBeenCalled()
  })
})
