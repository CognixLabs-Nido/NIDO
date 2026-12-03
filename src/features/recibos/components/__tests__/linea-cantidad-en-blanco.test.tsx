import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La forma (d) en la línea del recibo (decisión de Jose del 2026-12-03): la cantidad sale EN BLANCO (antes, «1», y la
 * columna lo rellenaba si no llegaba). Sin cantidad, la línea no se añade.
 */
const h = vi.hoisted(() => ({ anadir: vi.fn(), error: vi.fn() }))
vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k, useLocale: () => 'es' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: h.error, warning: vi.fn() } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('../../actions/lineas-recibo', () => ({
  anadirLineaRecibo: h.anadir,
  borrarLineaRecibo: vi.fn(),
  crearReciboConLineaManual: vi.fn(),
  editarLineaRecibo: vi.fn(),
}))

const { EditarReciboDialog } = await import('../EditarReciboDialog')

const cantidad = () => screen.getByTestId('linea-cantidad') as HTMLInputElement

beforeEach(() => {
  h.anadir.mockReset().mockResolvedValue({ success: true, data: undefined })
  h.error.mockReset()
  render(
    <EditarReciboDialog destino={{ tipo: 'recibo', reciboId: 'r-1' }} lineas={[]} hijos={[]} />
  )
  fireEvent.click(screen.getByText('editar'))
  fireEvent.change(screen.getByLabelText('fields.descripcion'), { target: { value: 'Material' } })
  fireEvent.change(screen.getByLabelText('fields.importe'), { target: { value: '12,50' } })
})

describe('añadir una línea: la cantidad, en blanco', () => {
  it('la cantidad sale vacía', () => {
    expect(cantidad().value).toBe('')
  })

  it('sin cantidad, no se añade y se dice', () => {
    fireEvent.click(screen.getByText('anadir'))
    expect(h.error).toHaveBeenCalledWith('errors.linea_invalida')
    expect(h.anadir).not.toHaveBeenCalled()
  })

  it('con la cantidad tecleada, se añade con ella', async () => {
    fireEvent.change(cantidad(), { target: { value: '3' } })
    fireEvent.click(screen.getByText('anadir'))
    await waitFor(() => expect(h.anadir).toHaveBeenCalledTimes(1))
    expect(h.anadir.mock.calls[0]![0]).toMatchObject({ reciboId: 'r-1', cantidad: 3 })
  })
})
