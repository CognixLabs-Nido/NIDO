// @vitest-environment node
import { createHash } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const download = vi.fn()
const from = vi.fn(() => ({ download }))
vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleClient: () => ({ storage: { from } }),
}))

import { FondoNoCoincide, FondoNoDisponible, bajarFondoDeFirma } from '../bajar-fondo-de-firma'

const BYTES = new Uint8Array([37, 80, 68, 70, 1, 2, 3])
const SHA = createHash('sha256').update(BYTES).digest('hex')
const RUTA = 'centro/ficha/fondo.pdf'

describe('bajarFondoDeFirma: el fondo de la firma, del bucket, con su sha256 comprobado', () => {
  beforeEach(() => {
    download.mockReset()
    from.mockClear()
  })

  it('con el sha256 de la firma devuelve los bytes, leídos del bucket plantillas-fondo en la ruta de la firma', async () => {
    download.mockResolvedValue({ data: new Blob([BYTES]), error: null })
    const out = await bajarFondoDeFirma({ ruta: RUTA, sha256: SHA })
    expect(from).toHaveBeenCalledWith('plantillas-fondo')
    expect(download).toHaveBeenCalledWith(RUTA)
    expect(Array.from(out)).toEqual(Array.from(BYTES))
  })

  it('si los bytes no dan el sha256 de la firma, lanza y no devuelve nada', async () => {
    download.mockResolvedValue({ data: new Blob([BYTES, new Uint8Array([9])]), error: null })
    // Premisa: los bytes del bucket existen; lo que falla es solo el sha.
    await expect(bajarFondoDeFirma({ ruta: RUTA, sha256: SHA })).rejects.toBeInstanceOf(
      FondoNoCoincide
    )
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('si Storage da error, lanza', async () => {
    download.mockResolvedValue({ data: null, error: { message: 'caído' } })
    await expect(bajarFondoDeFirma({ ruta: RUTA, sha256: SHA })).rejects.toBeInstanceOf(
      FondoNoDisponible
    )
  })
})
