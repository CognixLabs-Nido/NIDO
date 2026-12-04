import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La forma (d) en el personal del aula (decisión de Jose del 2026-12-03): el rol en el aula sale SIN ELEGIR. Antes
 * salía «profesora» y la columna lo rellenaba si no llegaba. Sin elegirlo, no se añade a nadie.
 */
const h = vi.hoisted(() => ({ asignar: vi.fn() }))
vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('../../actions/asignar-profe-aula', () => ({ asignarProfeAula: h.asignar }))
vi.mock('../../actions/terminar-asignacion', () => ({ terminarAsignacion: vi.fn() }))
vi.mock('../../actions/cambiar-tipo-personal', () => ({ cambiarTipoPersonal: vi.fn() }))
vi.mock('../../actions/sustituir-coordinadora', () => ({ sustituirCoordinadora: vi.fn() }))
vi.mock('../../actions/mover-profe-aula', () => ({ moverProfeAula: vi.fn() }))

const { GestionarPersonalDialog } = await import('../GestionarPersonalDialog')

const sel = (id: string) => screen.getByTestId(id) as HTMLSelectElement
const boton = () => screen.getByTestId('personal-dialog-add-button') as HTMLButtonElement

beforeEach(() => {
  h.asignar.mockReset().mockResolvedValue({ success: true, data: { id: 'a-1' } })
  render(
    <GestionarPersonalDialog
      aula={{ id: 'aula-1', nombre: 'Aula 1-2' }}
      personal={[]}
      candidatos={[{ id: 'c-1', nombre_completo: 'Candidata Uno' }]}
      aulasDestino={[]}
    />
  )
  fireEvent.click(screen.getByTestId('admin-aula-gestionar-aula-1'))
})

describe('añadir personal: el rol, en blanco', () => {
  it('el rol sale sin elegir, con su «elige», y sin persona ni rol no se añade', () => {
    expect(sel('personal-dialog-add-tipo').value).toBe('')
    expect(sel('personal-dialog-add-tipo').selectedOptions[0]?.textContent).toBe('placeholder_tipo')
    expect(boton().disabled).toBe(true)
  })

  it('con la persona y sin el rol, tampoco', () => {
    fireEvent.change(sel('personal-dialog-add-persona'), { target: { value: 'c-1' } })
    expect(boton().disabled).toBe(true)
  })

  it('con los dos, añade con el rol elegido', async () => {
    fireEvent.change(sel('personal-dialog-add-persona'), { target: { value: 'c-1' } })
    fireEvent.change(sel('personal-dialog-add-tipo'), { target: { value: 'apoyo' } })
    expect(boton().disabled).toBe(false)
    fireEvent.click(boton())
    await waitFor(() => expect(h.asignar).toHaveBeenCalledTimes(1))
    expect(h.asignar.mock.calls[0]![1]).toMatchObject({
      profe_id: 'c-1',
      tipo_personal_aula: 'apoyo',
    })
  })
})
