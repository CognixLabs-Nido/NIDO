import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * El aviso del Inicio de la titular (2026-12-03, forma 6 de `nido/lectura-mira-el-error`): con las peticiones
 * sin leer SÍ sale, diciéndolo, con el enlace a Olvido. Antes no salía, que es «no hay ninguna», y es donde la
 * titular se entera de una petición nueva si su push no salió.
 */
const h = vi.hoisted(() => ({ peticiones: null as unknown[] | null }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (k: string, v?: Record<string, unknown>) =>
    v ? `${k}:${JSON.stringify(v)}` : k,
}))
vi.mock('../../queries/get-peticiones', () => ({
  getPeticionesCentro: async () => h.peticiones,
  resumenPorRevisar: (p: unknown[]) => ({ pendientes: p.length, diasMasAntigua: 3 }),
}))

const { AvisoPeticionesOlvido } = await import('../AvisoPeticionesOlvido')
const pintar = async () =>
  render(<>{await AvisoPeticionesOlvido({ centroId: 'c-1', locale: 'es' })}</>)

beforeEach(() => {
  h.peticiones = null
})

describe('AvisoPeticionesOlvido', () => {
  it('premisa: con dos pendientes, sale con el recuento y lleva a Olvido', async () => {
    h.peticiones = [{}, {}]
    await pintar()
    const a = screen.getByTestId('aviso-peticiones-olvido')
    expect(a.getAttribute('href')).toBe('/es/admin/olvido')
    expect(a.textContent).toContain('aviso_inicio')
  })

  it('sin ninguna pendiente, no sale', async () => {
    h.peticiones = []
    await pintar()
    expect(screen.queryByTestId('aviso-peticiones-olvido')).toBeNull()
  })

  it('sin poder leerlas, SÍ sale: dice que no se pudo leer y lleva a Olvido', async () => {
    h.peticiones = null
    await pintar()
    const a = screen.getByTestId('aviso-peticiones-olvido')
    expect(a.textContent).toBe('error_lectura')
    expect(a.getAttribute('href')).toBe('/es/admin/olvido')
  })
})
