import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Tramo 2 de la app (2026-12-31): en la web, las flechas del calendario cambiaban el mes solo en la rejilla. La
 * página había leído un mes, el de la URL, y los demás se pintaban con los tipos de día por defecto y ningún
 * evento: datos que nadie leyó, con cara de verdad. El componente es el mismo en Dirección, profe y familia.
 * Ahora cambiar de mes es navegar a `?anio&mes`, y la rejilla pinta el mes de los datos que tiene.
 */
const h = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next-intl', () => ({
  useTranslations: () => (k: string) => k,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: h.push }),
  usePathname: () => '/es/teacher/calendario',
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/calendario-centro/actions/aplicar-tipo-a-rango', () => ({
  aplicarTipoARango: vi.fn(),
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
// El calendario real se sustituye por uno que enseña el mes que le pasan y una flecha a enero de 2027.
vi.mock('@/shared/components/calendario/CalendarioMensual', () => ({
  CalendarioMensual: ({
    mes,
    anio,
    onCambioMes,
  }: {
    mes: number
    anio: number
    onCambioMes?: (m: number, a: number) => void
  }) => (
    <div>
      <span data-testid="mes-pintado">{`${anio}-${mes}`}</span>
      <button type="button" onClick={() => onCambioMes?.(1, 2027)}>
        siguiente
      </button>
    </div>
  ),
}))

const { CalendarioConEventos } = await import('../CalendarioConEventos')

const props: ComponentProps<typeof CalendarioConEventos> = {
  mes: 12,
  anio: 2026,
  overrides: [],
  eventos: [],
  locale: 'es',
  esAdmin: false,
  esFamilia: false,
  centroId: 'c-1',
}

beforeEach(() => {
  h.push.mockReset()
})

describe('CalendarioConEventos · cambiar de mes', () => {
  it('pinta el mes de sus datos', () => {
    render(<CalendarioConEventos {...props} />)
    expect(screen.getByTestId('mes-pintado').textContent).toBe('2026-12')
  })

  it('la flecha navega a la URL del mes nuevo, para que la página lo lea', () => {
    render(<CalendarioConEventos {...props} />)
    fireEvent.click(screen.getByText('siguiente'))
    expect(h.push).toHaveBeenCalledTimes(1)
    expect(h.push).toHaveBeenCalledWith('/es/teacher/calendario?anio=2027&mes=1', {
      scroll: false,
    })
  })

  it('hasta que llegan los datos del mes nuevo, la rejilla sigue en el mes que tiene leído', () => {
    render(<CalendarioConEventos {...props} />)
    fireEvent.click(screen.getByText('siguiente'))
    expect(h.push).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('mes-pintado').textContent).toBe('2026-12')
  })

  it('cuando la página le da el mes nuevo, lo pinta', () => {
    const { rerender } = render(<CalendarioConEventos {...props} />)
    rerender(<CalendarioConEventos {...props} mes={1} anio={2027} />)
    expect(screen.getByTestId('mes-pintado').textContent).toBe('2027-1')
  })
})
