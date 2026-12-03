import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Forma 4 del censo C en el dinero (decisión de Jose del 2026-11-25: «ningún campo del que dependa algo viene
 * preseleccionado»; PR del 2026-12-03). Los tres diálogos de remesas salen EN BLANCO:
 *  - resolver una devolución: re-girar al banco o cobrar en mano, y la fecha del cobro (venían «banco» y hoy);
 *  - marcar devuelto: la fecha que dice el banco y sus gastos (venían hoy y 0 €: la familia no pagaba los gastos);
 *  - marcar cobrado: la forma y la fecha (venían la forma del método de la familia o «efectivo», y hoy).
 * Sin elegir no llega nada a la acción.
 */
const h = vi.hoisted(() => ({
  resolver: vi.fn(),
  devuelto: vi.fn(),
  cobrado: vi.fn(),
  cheque: vi.fn(),
}))
vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((k: string) => k, { has: () => true }),
  useLocale: () => 'es',
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('../../actions/resolver-devolucion', () => ({ resolverDevolucion: h.resolver }))
vi.mock('../../actions/marcar-recibo-devuelto', () => ({ marcarReciboDevuelto: h.devuelto }))
vi.mock('../../actions/marcar-cobrado-manual', () => ({ marcarCobradoManual: h.cobrado }))
vi.mock('../../actions/cobrar-con-cheque', () => ({ cobrarConCheque: h.cheque }))

const { ResolverDevolucionDialog } = await import('../ResolverDevolucionDialog')
const { MarcarDevueltoDialog } = await import('../MarcarDevueltoDialog')
const { MarcarCobradoDialog } = await import('../MarcarCobradoDialog')

const R = '22222222-2222-4222-8222-222222222222'
const HOY = '2026-12-03'
const campo = (id: string) => screen.getByTestId(id) as HTMLInputElement | HTMLSelectElement
const abrir = () => fireEvent.click(screen.getByText('abrir'))

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset().mockResolvedValue({ success: true, data: {} })
})

describe('resolver una devolución', () => {
  beforeEach(() => {
    render(
      <ResolverDevolucionDialog
        reciboId={R}
        descripcion="Recibo demo"
        totalCentimos={12000}
        gastosCentimos={300}
        fechaDevolucion="2026-11-20"
        permiteSepa
        arrastre={null}
        hoy={HOY}
        trigger={<button type="button">abrir</button>}
      />
    )
    abrir()
  })

  it('la salida sale sin elegir; sin elegirla no llega nada a la acción', async () => {
    expect(campo('devolucion-salida').value).toBe('')
    fireEvent.click(screen.getByText('resolver_dialog.guardar'))
    await waitFor(() =>
      expect(screen.getByText('remesas.validation.salida_requerida')).toBeTruthy()
    )
    expect(h.resolver).not.toHaveBeenCalled()
  })

  it('elegida «efectivo», la fecha también sale en blanco y hay que ponerla', async () => {
    fireEvent.change(campo('devolucion-salida'), { target: { value: 'efectivo' } })
    expect(campo('devolucion-fecha').value).toBe('')
    fireEvent.click(screen.getByText('resolver_dialog.guardar'))
    await waitFor(() =>
      expect(screen.getByText('remesas.validation.fecha_cobro_invalida')).toBeTruthy()
    )
    expect(h.resolver).not.toHaveBeenCalled()
    fireEvent.change(campo('devolucion-fecha'), { target: { value: '2026-12-01' } })
    fireEvent.click(screen.getByText('resolver_dialog.guardar'))
    await waitFor(() => expect(h.resolver).toHaveBeenCalledTimes(1))
    expect(h.resolver.mock.calls[0]![0]).toMatchObject({ salida: 'efectivo', fecha: '2026-12-01' })
  })
})

describe('marcar devuelto', () => {
  beforeEach(() => {
    render(
      <MarcarDevueltoDialog
        reciboId={R}
        descripcion="Recibo demo"
        fechaEnvio="2026-11-01"
        hoy={HOY}
        trigger={<button type="button">abrir</button>}
      />
    )
    abrir()
  })

  it('fecha y gastos salen en blanco; sin ellos no llega nada a la acción', async () => {
    expect(campo('devuelto-fecha').value).toBe('')
    expect(campo('devuelto-gastos').value).toBe('')
    fireEvent.click(screen.getByText('devuelto_dialog.guardar'))
    await waitFor(() =>
      expect(screen.getByText('remesas.validation.gastos_invalidos')).toBeTruthy()
    )
    expect(h.devuelto).not.toHaveBeenCalled()
  })

  it('con 0 € escritos a mano, se guarda con 0', async () => {
    fireEvent.change(campo('devuelto-fecha'), { target: { value: '2026-11-25' } })
    fireEvent.change(campo('devuelto-gastos'), { target: { value: '0' } })
    fireEvent.click(screen.getByText('devuelto_dialog.guardar'))
    await waitFor(() => expect(h.devuelto).toHaveBeenCalledTimes(1))
    expect(h.devuelto.mock.calls[0]![0]).toMatchObject({ fecha: '2026-11-25', gastos_euros: 0 })
  })
})

describe('marcar cobrado', () => {
  beforeEach(() => {
    render(
      <MarcarCobradoDialog
        reciboId={R}
        descripcion="Recibo demo"
        totalCentimos={12000}
        permiteSepa={false}
        hoy={HOY}
        trigger={<button type="button">abrir</button>}
      />
    )
    abrir()
  })

  it('forma y fecha salen en blanco; sin elegirlas no llega nada a la acción', async () => {
    expect(campo('cobro-forma').value).toBe('')
    expect(campo('cobro-fecha').value).toBe('')
    fireEvent.click(screen.getByText('cobro_dialog.guardar'))
    await new Promise((r) => setTimeout(r, 50))
    expect(h.cobrado).not.toHaveBeenCalled()
    expect(h.cheque).not.toHaveBeenCalled()
  })

  it('elegidas a mano, se cobra con esa forma y esa fecha', async () => {
    fireEvent.change(campo('cobro-forma'), { target: { value: 'transferencia' } })
    fireEvent.change(campo('cobro-fecha'), { target: { value: '2026-12-02' } })
    fireEvent.click(screen.getByText('cobro_dialog.guardar'))
    await waitFor(() => expect(h.cobrado).toHaveBeenCalledTimes(1))
    expect(h.cobrado.mock.calls[0]![0]).toMatchObject({
      forma: 'transferencia',
      fecha: '2026-12-02',
    })
  })
})
