import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La forma (3) de los 168 (2026-12-17): «marcar como visto» lanzado sin esperar. Medido: el componente NO
 * mueve nada en pantalla (no pinta nada; el aviso lo cuenta el servidor en la siguiente navegación), así que
 * si la escritura falla, el aviso sigue: «no pasó nada». Lo que faltaba: que el fallo quede registrado.
 */
const h = vi.hoisted(() => ({
  resultado: { success: false, error: 'common.lectura_fallida' } as {
    success: boolean
    error?: string
  },
}))
const warn = vi.hoisted(() => vi.fn())
vi.mock('@/shared/lib/logger', () => ({ logger: { warn, error: vi.fn(), info: vi.fn() } }))
const accion = () => vi.fn(async () => h.resultado)
vi.mock('../../actions/marcar-domiciliacion-vista', () => ({ marcarDomiciliacionVista: accion() }))
vi.mock('../../actions/marcar-firma-vista', () => ({ marcarFirmaVista: accion() }))
vi.mock('../../actions/marcar-fotos-vistas', () => ({ marcarFotosVistas: accion() }))
vi.mock('../../actions/marcar-informe-visto', () => ({ marcarInformeVisto: accion() }))
vi.mock('../../actions/marcar-recibos-vistos', () => ({ marcarRecibosVistos: accion() }))

const { MarcarDomiciliacionVistaOnMount } = await import('../MarcarDomiciliacionVistaOnMount')
const { MarcarFirmaVistaOnMount } = await import('../MarcarFirmaVistaOnMount')
const { MarcarFotosVistasOnMount } = await import('../MarcarFotosVistasOnMount')
const { MarcarInformeVistoOnMount } = await import('../MarcarInformeVistoOnMount')
const { MarcarRecibosVistosOnMount } = await import('../MarcarRecibosVistosOnMount')

const CASOS: Array<[string, () => React.ReactElement]> = [
  ['marcarDomiciliacionVista', () => <MarcarDomiciliacionVistaOnMount familiaId="f1" />],
  ['marcarFirmaVista', () => <MarcarFirmaVistaOnMount autorizacionId="a1" />],
  ['marcarFotosVistas', () => <MarcarFotosVistasOnMount ids={['p1']} />],
  ['marcarInformeVisto', () => <MarcarInformeVistoOnMount informeId="i1" />],
  ['marcarRecibosVistos', () => <MarcarRecibosVistosOnMount reciboIds={['r1']} />],
]

beforeEach(() => warn.mockClear())

describe.each(CASOS)('%s al abrir', (etiqueta, elemento) => {
  it('premisa: si se guarda, no registra nada', async () => {
    h.resultado = { success: true }
    const { container } = render(elemento())
    await new Promise((r) => setTimeout(r, 0))
    expect(warn).not.toHaveBeenCalled()
    expect(container.innerHTML).toBe('')
  })

  it('si NO se guarda: la pantalla no cambia (no pinta nada) y el fallo queda registrado', async () => {
    h.resultado = { success: false, error: 'common.lectura_fallida' }
    const { container } = render(elemento())
    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith(`${etiqueta}: no se guardó`, 'common.lectura_fallida')
    )
    expect(container.innerHTML).toBe('')
  })
})
