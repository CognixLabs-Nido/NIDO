import { describe, expect, it, vi } from 'vitest'

import { esLecturaFallida } from '@/shared/lib/lectura-fallida'

/**
 * `modoFirmaDocumento` con la lectura del vínculo caída (2026-12-03, censo C): antes devolvía `null`, que es
 * «no puede firmar», y sus seis llamadores contestaban «no autorizado» a una madre que sí podía. Ahora lanza.
 */
vi.mock('server-only', () => ({}))
vi.mock('@/features/alta/lib/authz-tutor', () => ({
  esAdminDeCentroDeNino: vi.fn(async () => false),
}))

const { modoFirmaDocumento } = await import('../firmar-documentos')

function sesion(vinculo: { data: unknown; error: unknown }) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'is']) c[m] = () => c
  c.maybeSingle = async () => vinculo
  return { from: () => c } as unknown as Parameters<typeof modoFirmaDocumento>[0]
}

describe('modoFirmaDocumento', () => {
  it('premisa: con vínculo vivo, firma con el dedo', async () => {
    expect(await modoFirmaDocumento(sesion({ data: { id: 'v-1' }, error: null }), 'n', 'u')).toBe(
      'digital'
    )
  })

  it('sin vínculo y sin ser Dirección: no firma (null)', async () => {
    expect(await modoFirmaDocumento(sesion({ data: null, error: null }), 'n', 'u')).toBeNull()
  })

  it('con la lectura del vínculo caída: lanza LecturaFallida, no «no puede firmar»', async () => {
    const e = await modoFirmaDocumento(
      sesion({ data: null, error: { code: 'XX000', message: 'caída' } }),
      'n',
      'u'
    ).then(
      () => null,
      (err: unknown) => err
    )
    expect(esLecturaFallida(e)).toBe(true)
  })
})
