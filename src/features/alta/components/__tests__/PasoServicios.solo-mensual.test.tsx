import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { OpcionServicio } from '@/features/peticion-servicios/lib/peticion'

import { PasoServicios } from '../PasoServicios'

/**
 * Decisión del 2026-12-22 (Jose y el responsable): un servicio se contrata o no; si un día el niño se
 * queda, se pasa lista y se cobra suelto. La pantalla ofrece solo «No» y «Todos los meses», en los tres
 * servicios, y el aviso dice lo que cuesta ese día con el importe del centro: la familia que firma el
 * alta tiene derecho a saber el precio de lo que puede acabar pagando.
 */

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, v?: Record<string, string>) =>
    v ? `${key}(${Object.values(v).join('|')})` : key,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/peticion-servicios/actions/guardar-peticion-servicios', () => ({
  guardarPeticionServicios: vi.fn(),
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const opcion = (
  n: number,
  servicio: OpcionServicio['servicio'],
  tipo: OpcionServicio['tipo'],
  importeCentimos: number | null
): OpcionServicio => ({
  conceptoId: id(n),
  servicio,
  tipo,
  nombre: `${servicio} ${tipo}`,
  importeCentimos,
})

// Lo de producción el 2026-12-22: un mensual y un diario de cada uno de los tres servicios.
const OPCIONES = [
  opcion(1, 'comedor', 'mensual', 12000),
  opcion(2, 'comedor', 'diario', 750),
  opcion(3, 'matinera', 'mensual', 3000),
  opcion(4, 'matinera', 'diario', 300),
  opcion(5, 'vespertina', 'mensual', 4000),
  opcion(6, 'vespertina', 'diario', 400),
]

function montar(opciones: OpcionServicio[]) {
  return render(
    <PasoServicios
      locale="es"
      ninoId={id(99)}
      peticion={{ opciones, respuestas: [] }}
      esUltimo={false}
      onNext={vi.fn()}
      onBack={vi.fn()}
    />
  )
}

describe('Servicios del alta: solo «No» o «Todos los meses»', () => {
  it('cada uno de los tres servicios ofrece «No» y «Todos los meses», y ninguno «Días sueltos»', () => {
    montar(OPCIONES)
    for (const s of ['comedor', 'matinera', 'vespertina']) {
      const fila = screen.getByTestId(`servicio-${s}`)
      const radios = within(fila).getAllByRole('radio') as HTMLInputElement[]
      expect(radios.map((r) => r.value)).toEqual(['no', expect.stringMatching(/^mensual:/)])
    }
    expect(screen.queryByText('opcion.dias_sueltos')).toBeNull()
  })

  it('el aviso dice el precio del día de cada servicio, con el importe del centro', () => {
    montar(OPCIONES)
    const aviso = screen.getByTestId('aviso-dia-suelto').textContent ?? ''
    expect(aviso).toMatch(/^aviso_dia_suelto\(/)
    for (const [s, euros] of [
      ['comedor', '7,50'],
      ['matinera', '3,00'],
      ['vespertina', '4,00'],
    ] as const) {
      expect(aviso).toMatch(new RegExp(`servicio\\.${s}: precio_dia\\(${euros}\\s€\\)`))
    }
  })

  it('un servicio con solo el diario no se pregunta, pero su precio sale en el aviso', () => {
    montar(OPCIONES.filter((o) => !(o.servicio === 'matinera' && o.tipo === 'mensual')))
    expect(screen.getByTestId('servicio-comedor')).toBeTruthy()
    expect(screen.queryByTestId('servicio-matinera')).toBeNull()
    expect(screen.getByTestId('aviso-dia-suelto').textContent).toMatch(
      /servicio\.matinera: precio_dia\(3,00\s€\)/
    )
  })

  it('sin ningún diario, no hay aviso de precio (no se inventa)', () => {
    montar(OPCIONES.filter((o) => o.tipo === 'mensual'))
    expect(screen.getByTestId('servicio-comedor')).toBeTruthy()
    expect(screen.queryByTestId('aviso-dia-suelto')).toBeNull()
  })
})
