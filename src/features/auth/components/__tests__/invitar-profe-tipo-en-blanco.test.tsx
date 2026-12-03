import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La forma (d) al invitar a un profe (decisión de Jose del 2026-12-03): el rol en el aula sale SIN ELEGIR (antes,
 * «profesora»). Sin elegirlo, la invitación no sale.
 */
const h = vi.hoisted(() => ({ invitar: vi.fn() }))
vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((k: string) => k, { has: () => true }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('@/features/auth/actions/invitar-profe', () => ({ invitarProfe: h.invitar }))

const { InvitarProfeDialog } = await import('../InvitarProfeDialog')

const AULA = '11111111-1111-4111-8111-111111111111'
const sel = (id: string) => screen.getByTestId(id) as HTMLSelectElement

beforeEach(() => {
  h.invitar.mockReset().mockResolvedValue({ success: true, data: { invitationId: 'i-1' } })
  render(<InvitarProfeDialog locale="es" aulas={[{ id: AULA, nombre: 'Aula 1' }]} />)
  fireEvent.click(screen.getByText('cta'))
  fireEvent.change(screen.getByLabelText('fields.nombre'), { target: { value: 'Profe Pruebas' } })
  fireEvent.change(screen.getByLabelText('fields.email'), { target: { value: 'profe@nido.test' } })
  const aula = screen
    .getAllByRole('combobox')
    .find(
      (s) =>
        (s as HTMLSelectElement).value === '' &&
        [...(s as HTMLSelectElement).options].some((o) => o.value === AULA)
    ) as HTMLSelectElement
  fireEvent.change(aula, { target: { value: AULA } })
})

describe('invitar profe: el rol, en blanco', () => {
  it('el rol sale sin elegir, con su «selecciona un rol»', () => {
    expect(sel('invitar-profe-tipo').value).toBe('')
    expect(sel('invitar-profe-tipo').selectedOptions[0]?.textContent).toBe(
      'fields.tipo_personal_placeholder'
    )
  })

  it('sin el rol, no se invita', async () => {
    fireEvent.click(screen.getByText('enviar'))
    // El rechazo del formulario es asíncrono: se espera a que pinte su mensaje antes de afirmar la ausencia.
    await waitFor(() =>
      expect(screen.getByText('auth.validation.tipo_personal_required')).toBeDefined()
    )
    expect(h.invitar).not.toHaveBeenCalled()
  })

  it('con el rol elegido, invita con ese rol', async () => {
    fireEvent.change(sel('invitar-profe-tipo'), { target: { value: 'tecnico' } })
    fireEvent.click(screen.getByText('enviar'))
    await waitFor(() => expect(h.invitar).toHaveBeenCalledTimes(1))
    expect(h.invitar.mock.calls[0]![0]).toMatchObject({ tipoPersonalAula: 'tecnico', aulaId: AULA })
  })
})
