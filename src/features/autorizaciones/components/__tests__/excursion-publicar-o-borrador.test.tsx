import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { crearAutorizacionExcursionSchema } from '../../schemas/autorizaciones'

/**
 * Forma 4 del censo C (PR del 2026-12-03): crear una salida la PUBLICABA a las familias si nadie marcaba
 * «guardar como borrador» (casilla sin marcar en la pantalla y `borrador.default(false)` en el esquema). Ahora
 * se elige, en la pantalla y en el esquema: sin elegir, no se crea.
 */
const h = vi.hoisted(() => ({ excursion: vi.fn(), toastError: vi.fn() }))
vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: h.toastError } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('../../actions/gestionar-autorizacion', () => ({
  crearAutorizacionExcursion: h.excursion,
  crearPlantilla: vi.fn(),
}))

const { CrearPlantillaDialog } = await import('../CrearPlantillaDialog')

function abrirSalidaSinElegir() {
  render(
    <CrearPlantillaDialog
      centroId="c-1"
      eventos={[{ id: 'e-1', titulo: 'Granja', fecha: '2026-12-15' }] as never}
      aulas={[]}
      conPlantillasLegales={false}
    />
  )
  fireEvent.click(screen.getByText('acciones.nueva'))
  const [tipo] = screen.getAllByRole('combobox') as HTMLSelectElement[]
  fireEvent.change(tipo!, { target: { value: 'excursion' } })
  const [, evento] = screen.getAllByRole('combobox') as HTMLSelectElement[]
  fireEvent.change(evento!, { target: { value: 'e-1' } })
  fireEvent.change(screen.getByLabelText('excursion.texto'), {
    target: { value: 'Texto de la salida' },
  })
  fireEvent.change(screen.getByLabelText('form.titulo'), {
    target: { value: 'Salida a la granja' },
  })
}

beforeEach(() => {
  h.excursion.mockReset().mockResolvedValue({ success: true, data: {} })
  h.toastError.mockReset()
})

describe('crear una salida: publicar o borrador', () => {
  it('sale sin elegir; sin elegir no se crea, y lo dice', () => {
    abrirSalidaSinElegir()
    expect((screen.getByTestId('excursion-al-crear') as HTMLSelectElement).value).toBe('')
    fireEvent.click(screen.getByText('acciones.crear'))
    expect(h.toastError).toHaveBeenCalledWith('validation.publicar_o_borrador')
    expect(h.excursion).not.toHaveBeenCalled()
  })

  it('elegido «borrador», se crea como borrador', async () => {
    abrirSalidaSinElegir()
    fireEvent.change(screen.getByTestId('excursion-al-crear'), { target: { value: 'borrador' } })
    fireEvent.click(screen.getByText('acciones.crear'))
    await waitFor(() => expect(h.excursion).toHaveBeenCalledTimes(1))
    expect(h.excursion.mock.calls[0]![0]).toMatchObject({ borrador: true, evento_id: 'e-1' })
  })

  it('el esquema tampoco lo supone: sin `borrador`, no valida', () => {
    const r = crearAutorizacionExcursionSchema.safeParse({
      titulo: 'Salida',
      texto: 'Texto de la salida',
      evento_id: '00000000-0000-4000-8000-000000000001',
    })
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.message)).toContain(
      'autorizaciones.validation.publicar_o_borrador'
    )
  })
})
