import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Forma 4 del censo C (decisión de Jose del 2026-11-25: «ningún campo del que dependa algo viene
 * preseleccionado»; PR del 2026-12-03). La comida y el pañal de la agenda salen EN BLANCO: «comió todo» o una
 * deposición «normal» los elige la profe, no el formulario. Sin elegir, no se guarda.
 */
const h = vi.hoisted(() => ({ upsertComida: vi.fn(), upsertDeposicion: vi.fn() }))
vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('../../actions/upsert-comida', () => ({ upsertComida: h.upsertComida }))
vi.mock('../../actions/upsert-deposicion', () => ({ upsertDeposicion: h.upsertDeposicion }))
vi.mock('../BotonMarcarErroneo', () => ({ BotonMarcarErroneo: () => null }))

const { SeccionComidas } = await import('../SeccionComidas')
const { SeccionDeposiciones } = await import('../SeccionDeposiciones')

const sel = (id: string) => screen.getByTestId(id) as HTMLSelectElement
const elegir = (id: string, v: string) => fireEvent.change(sel(id), { target: { value: v } })

beforeEach(() => {
  h.upsertComida.mockReset().mockResolvedValue({ success: true, data: undefined })
  h.upsertDeposicion.mockReset().mockResolvedValue({ success: true, data: undefined })
})

describe('la comida, en blanco', () => {
  beforeEach(() => {
    render(<SeccionComidas ninoId="n-1" fecha="2026-12-03" comidas={[]} diaCerrado={false} />)
    fireEvent.click(screen.getByTestId('anadir-comida'))
  })

  it('momento y cantidad salen sin elegir, con «elige», y no se puede guardar', () => {
    expect(sel('comida-momento').value).toBe('')
    expect(sel('comida-cantidad').value).toBe('')
    expect(sel('comida-cantidad').selectedOptions[0]?.textContent).toBe('campos.elige')
    expect((screen.getByTestId('guardar-comida') as HTMLButtonElement).disabled).toBe(true)
  })

  it('con solo el momento, tampoco', () => {
    elegir('comida-momento', 'comida')
    expect((screen.getByTestId('guardar-comida') as HTMLButtonElement).disabled).toBe(true)
  })

  it('con las dos elegidas, guarda lo elegido', async () => {
    elegir('comida-momento', 'merienda')
    elegir('comida-cantidad', 'poco')
    fireEvent.click(screen.getByTestId('guardar-comida'))
    await waitFor(() => expect(h.upsertComida).toHaveBeenCalledTimes(1))
    expect(h.upsertComida.mock.calls[0]![2]).toMatchObject({
      momento: 'merienda',
      cantidad: 'poco',
    })
  })
})

describe('el pañal, en blanco', () => {
  beforeEach(() => {
    render(
      <SeccionDeposiciones ninoId="n-1" fecha="2026-12-03" deposiciones={[]} diaCerrado={false} />
    )
    fireEvent.click(screen.getByTestId('anadir-deposicion'))
  })

  it('tipo y cantidad salen sin elegir, y no se puede guardar', () => {
    expect(sel('deposicion-tipo').value).toBe('')
    expect(sel('deposicion-cantidad').value).toBe('')
    expect((screen.getByTestId('guardar-deposicion') as HTMLButtonElement).disabled).toBe(true)
  })

  it('caca sin consistencia elegida: no se guarda (no se apunta «normal» que nadie miró)', () => {
    elegir('deposicion-tipo', 'caca')
    elegir('deposicion-cantidad', 'poca')
    expect(sel('deposicion-consistencia').value).toBe('')
    expect((screen.getByTestId('guardar-deposicion') as HTMLButtonElement).disabled).toBe(true)
  })

  it('con todo elegido, guarda lo elegido', async () => {
    elegir('deposicion-tipo', 'caca')
    elegir('deposicion-consistencia', 'diarrea')
    elegir('deposicion-cantidad', 'mucha')
    fireEvent.click(screen.getByTestId('guardar-deposicion'))
    await waitFor(() => expect(h.upsertDeposicion).toHaveBeenCalledTimes(1))
    expect(h.upsertDeposicion.mock.calls[0]![2]).toMatchObject({
      tipo: 'caca',
      consistencia: 'diarrea',
      cantidad: 'mucha',
    })
  })

  it('solo pipí: sin consistencia, se guarda', async () => {
    elegir('deposicion-tipo', 'pipi')
    elegir('deposicion-cantidad', 'normal')
    fireEvent.click(screen.getByTestId('guardar-deposicion'))
    await waitFor(() => expect(h.upsertDeposicion).toHaveBeenCalledTimes(1))
    expect(h.upsertDeposicion.mock.calls[0]![2]).toMatchObject({ tipo: 'pipi', consistencia: null })
  })
})
