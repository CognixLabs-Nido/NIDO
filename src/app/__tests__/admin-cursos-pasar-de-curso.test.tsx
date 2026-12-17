import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * /admin/cursos (decisión del 2026-12-16): «Activar» solo para el primer curso de un centro. Con un
 * curso activo, el curso planificado no ofrece «Activar»: dice que cambiar de curso es pasar de curso y
 * lleva ahí con ese curso. Para la directora y para la admin del centro, igual. Ancla: sin curso
 * activo, «Activar» está.
 */
const m = vi.hoisted(() => ({ requireContextoCentro: vi.fn(), getCursosPorCentro: vi.fn() }))

vi.mock('@/features/centros/contexto/get-contexto-centro', () => ({
  requireContextoCentro: m.requireContextoCentro,
}))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (k: string) => k }))
vi.mock('@/features/cursos/queries/get-cursos', () => ({
  getCursosPorCentro: m.getCursosPorCentro,
}))
vi.mock('@/features/cursos/components/ActivarCursoButton', () => ({
  ActivarCursoButton: ({ cursoId }: { cursoId: string }) => (
    <button type="button">{`activar ${cursoId}`}</button>
  ),
}))
vi.mock('@/features/cursos/components/NuevoCursoDialog', () => ({ NuevoCursoDialog: () => null }))

const CENTRO = '00000000-0000-4000-8000-00000000000a'
const PLANIFICADO = {
  id: 'c-plan',
  nombre: '2027-28',
  fecha_inicio: '2027-09-01',
  fecha_fin: '2028-07-31',
  estado: 'planificado',
}
const ACTIVO = {
  id: 'c-act',
  nombre: '2026-27',
  fecha_inicio: '2026-09-01',
  fecha_fin: '2027-07-31',
  estado: 'activo',
}

async function abrir(esResponsable: boolean, cursos: unknown[]) {
  m.requireContextoCentro.mockResolvedValue({ centroId: CENTRO, rol: 'admin', esResponsable })
  m.getCursosPorCentro.mockResolvedValue(cursos)
  const { default: Page } = await import('../[locale]/admin/cursos/page')
  render(await Page({ params: Promise.resolve({ locale: 'es' }) }))
}

describe('/admin/cursos · cambiar de curso es pasar de curso', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  for (const [quien, esResponsable] of [
    ['la directora', false],
    ['la admin del centro', true],
  ] as const) {
    it(`${quien}, con un curso activo: sin «Activar», con el aviso y el enlace a pasar de curso con ese curso`, async () => {
      await abrir(esResponsable, [ACTIVO, PLANIFICADO])
      expect(screen.getByText('2027-28')).toBeTruthy()
      expect(screen.queryByRole('button', { name: /^activar / })).toBeNull()
      expect(screen.getByText('cambiar_es_pasar_de_curso')).toBeTruthy()
      expect(screen.getByRole('link', { name: 'ir_a_pasar_de_curso' }).getAttribute('href')).toBe(
        '/es/admin/pasar-de-curso?curso=c-plan'
      )
    })
  }

  it('ancla: sin curso activo, el planificado ofrece «Activar» y no el enlace', async () => {
    await abrir(false, [PLANIFICADO])
    expect(screen.getByRole('button', { name: 'activar c-plan' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'ir_a_pasar_de_curso' })).toBeNull()
  })
})
