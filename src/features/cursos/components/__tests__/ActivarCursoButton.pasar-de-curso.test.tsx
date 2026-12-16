import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * «Activar» con otro curso activo (decisión del 2026-12-16): no basta con que no pase nada. El aviso
 * dice que cambiar de curso es pasar de curso y la pantalla la lleva ahí, con este curso. Con otro
 * error, avisa y se queda (control); con éxito, avisa y se queda (ancla).
 */
const m = vi.hoisted(() => ({
  activarCurso: vi.fn(),
  push: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useLocale: () => 'va',
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push, refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: m.toastSuccess, error: m.toastError } }))
vi.mock('../../actions/activar-curso', () => ({ activarCurso: m.activarCurso }))

import { ActivarCursoButton } from '../ActivarCursoButton'

const CURSO = '33333333-3333-4333-8333-333333333333'

async function pulsar() {
  render(<ActivarCursoButton cursoId={CURSO} />)
  fireEvent.click(screen.getByRole('button', { name: 'admin.cursos.activar' }))
  await waitFor(() => expect(m.activarCurso).toHaveBeenCalledWith(CURSO))
}

describe('ActivarCursoButton', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  it('con otro curso activo: dice que es pasar de curso y la lleva ahí con este curso', async () => {
    m.activarCurso.mockResolvedValue({
      success: false,
      error: 'curso.errors.cambiar_activo_pasar_de_curso',
    })
    await pulsar()
    await waitFor(() =>
      expect(m.push).toHaveBeenCalledWith(`/va/admin/pasar-de-curso?curso=${CURSO}`)
    )
    expect(m.toastError).toHaveBeenCalledWith('curso.errors.cambiar_activo_pasar_de_curso')
    expect(m.toastSuccess).not.toHaveBeenCalled()
  })

  it('control: con otro error avisa y no la lleva a ningún sitio', async () => {
    m.activarCurso.mockResolvedValue({ success: false, error: 'curso.errors.activate_failed' })
    await pulsar()
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith('curso.errors.activate_failed'))
    expect(m.push).not.toHaveBeenCalled()
  })

  it('ancla: el primer curso se activa, lo dice y se queda', async () => {
    m.activarCurso.mockResolvedValue({ success: true, data: undefined })
    await pulsar()
    await waitFor(() => expect(m.toastSuccess).toHaveBeenCalledWith('admin.cursos.activated'))
    expect(m.toastError).not.toHaveBeenCalled()
    expect(m.push).not.toHaveBeenCalled()
  })
})
