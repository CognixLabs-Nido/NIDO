import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Forma 4 del censo C (decisión de Jose del 2026-11-25; PR del 2026-12-03): la recogida sale SIN modalidad.
 * «Habitual» es quién puede llevarse al niño TODOS los días; venía marcada, y una familia que quería autorizar a
 * alguien solo hoy firmaba, sin mirar, una autorización para siempre.
 */
const h = vi.hoisted(() => ({ crear: vi.fn(), toastError: vi.fn() }))
vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: h.toastError } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('@/components/ui/checkbox', () => ({
  Checkbox: ({
    checked,
    onCheckedChange,
  }: {
    checked: boolean
    onCheckedChange: (c: boolean) => void
  }) => (
    <input
      type="checkbox"
      data-testid="confirmo"
      checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
    />
  ),
}))
vi.mock('../../actions/crear-recogida', () => ({ crearRecogida: h.crear }))
vi.mock('../FirmaPad', () => ({
  FirmaPad: ({ onChange }: { onChange: (v: string) => void }) => (
    <button
      type="button"
      data-testid="firmar-pad"
      onClick={() => onChange('data:image/png;base64,x')}
    />
  ),
}))
vi.mock('../PersonasAutorizadasEditor', () => ({
  PersonasAutorizadasEditor: ({ onChange }: { onChange: (v: unknown) => void }) => (
    <button
      type="button"
      data-testid="rellenar-personas"
      onClick={() => onChange([{ nombre: 'Ana Prueba', dni: '12345678Z', parentesco: 'tía' }])}
    />
  ),
}))

const { CrearRecogidaDialog } = await import('../CrearRecogidaDialog')

const sel = (id: string) => screen.getByTestId(id) as HTMLSelectElement

function abrirYRellenarSinModalidad() {
  render(
    <CrearRecogidaDialog
      ninos={[{ id: 'n-1', nombre: 'Niño', apellidos: 'Demo' }] as never}
      prefillPorNino={{}}
      currentUserNombre="Madre Demo"
    />
  )
  fireEvent.click(screen.getByText('recogida.crear'))
  const selects = screen.getAllByRole('combobox') as HTMLSelectElement[]
  fireEvent.change(selects[0]!, { target: { value: 'n-1' } })
  fireEvent.click(screen.getByTestId('rellenar-personas'))
  fireEvent.click(screen.getByTestId('firmar-pad'))
  fireEvent.click(screen.getByTestId('confirmo'))
}

beforeEach(() => {
  h.crear.mockReset().mockResolvedValue({ success: true, data: { autorizacionId: 'a-1' } })
  h.toastError.mockReset()
})

describe('CrearRecogidaDialog — la modalidad', () => {
  it('sale sin elegir, con su «elige»', () => {
    abrirYRellenarSinModalidad()
    expect(sel('recogida-modalidad').value).toBe('')
    expect(sel('recogida-modalidad').selectedOptions[0]?.textContent).toBe(
      'recogida.modalidad_placeholder'
    )
  })

  it('sin elegirla no se firma: lo dice, y nada llega a la acción', () => {
    abrirYRellenarSinModalidad()
    fireEvent.click(screen.getByText('acciones.firmar'))
    expect(h.toastError).toHaveBeenCalledWith('validation.modalidad_requerida')
    expect(h.crear).not.toHaveBeenCalled()
  })

  it('elegida «puntual», se firma con esa', async () => {
    abrirYRellenarSinModalidad()
    fireEvent.change(sel('recogida-modalidad'), { target: { value: 'puntual' } })
    fireEvent.click(screen.getByText('acciones.firmar'))
    await waitFor(() => expect(h.crear).toHaveBeenCalledTimes(1))
    expect(h.crear.mock.calls[0]![0]).toMatchObject({ nino_id: 'n-1', modalidad: 'puntual' })
  })
})
