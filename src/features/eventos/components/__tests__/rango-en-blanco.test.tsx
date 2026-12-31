import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Forma 4 del censo C (PR del 2026-12-03): marcar un rango de días en el calendario del centro arrancaba en
 * «lectivo», y ese tipo abre o cierra el centro en el parte de servicios. Ahora sale sin tipo: hasta que
 * Dirección lo elige, no se aplica.
 */
const h = vi.hoisted(() => ({ aplicar: vi.fn() }))
vi.mock('next-intl', () => ({
  useTranslations: () => (k: string, v?: Record<string, unknown>) =>
    v ? `${k}:${JSON.stringify(v)}` : k,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => '/es/admin/calendario',
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('@/features/calendario-centro/actions/aplicar-tipo-a-rango', () => ({
  aplicarTipoARango: h.aplicar,
}))
vi.mock('@/features/calendario-centro/actions/eliminar-dia-centro', () => ({
  eliminarDiaCentro: vi.fn(),
}))
vi.mock('@/features/calendario-centro/actions/upsert-dia-centro', () => ({
  upsertDiaCentro: vi.fn(),
}))
vi.mock('../../actions/get-evento-detalle', () => ({ getEventoDetalleAction: vi.fn() }))
vi.mock('../EventoDetalleDialog', () => ({ EventoDetalleDialog: () => null }))
vi.mock('../EventoFormDialog', () => ({ EventoFormDialog: () => null }))
// El calendario real se sustituye por un botón que selecciona un rango de tres días.
vi.mock('@/shared/components/calendario/CalendarioMensual', () => ({
  CalendarioMensual: ({ onSeleccionRango }: { onSeleccionRango?: (d: Date, h: Date) => void }) => (
    <button
      type="button"
      onClick={() =>
        onSeleccionRango?.(new Date('2026-12-21T00:00:00'), new Date('2026-12-23T00:00:00'))
      }
    >
      elegir-rango
    </button>
  ),
}))

const { CalendarioConEventos } = await import('../CalendarioConEventos')

beforeEach(() => {
  h.aplicar.mockReset().mockResolvedValue({ success: true, data: { dias: 3 } })
  const props = {
    mes: 12,
    anio: 2026,
    overrides: [],
    eventos: [],
    locale: 'es',
    esAdmin: true,
    esFamilia: false,
    centroId: 'c-1',
  } as unknown as Parameters<typeof CalendarioConEventos>[0]
  render(<CalendarioConEventos {...props} />)
  fireEvent.click(screen.getByText('elegir-rango'))
})

describe('el tipo de un rango de días', () => {
  it('sale sin elegir: no confirma ningún tipo y no se puede aplicar', () => {
    expect((screen.getByTestId('select-tipo-rango') as HTMLSelectElement).value).toBe('')
    expect(screen.getByTestId('dialog-rango-confirmacion').textContent).toContain(
      'dialog_rango.elige_tipo'
    )
    expect((screen.getByTestId('btn-aplicar-rango') as HTMLButtonElement).disabled).toBe(true)
  })

  it('elegido «festivo», aplica ese', async () => {
    fireEvent.change(screen.getByTestId('select-tipo-rango'), { target: { value: 'festivo' } })
    fireEvent.click(screen.getByTestId('btn-aplicar-rango'))
    await waitFor(() => expect(h.aplicar).toHaveBeenCalledTimes(1))
    expect(h.aplicar.mock.calls[0]![0]).toMatchObject({
      tipo: 'festivo',
      desde: '2026-12-21',
      hasta: '2026-12-23',
    })
  })
})
