import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { derivarSeguimiento, type MatriculaSeed } from '@/features/informes/lib/seguimiento'

vi.mock('next-intl/server', () => ({ getTranslations: async () => (k: string) => k }))
vi.mock('@/features/informes/components/PublicarLoteButton', () => ({
  PublicarLoteButton: () => null,
}))

const { SeguimientoCampana } = await import('@/features/informes/components/SeguimientoCampana')

/**
 * Un niño sin primer apellido llega con `ninos.apellidos` NULL (columna generada,
 * 20270112120000). El seguimiento de la campaña lo tiene que pintar y ordenar por su nombre,
 * sin un «null» en ningún sitio: ni en pantalla ni en la clave de orden.
 */
const SIN_APELLIDO = { id: 'n-sin', nombre: 'Ana', apellidos: null }
const MATRICULAS: MatriculaSeed[] = [
  { aula_id: 'aula-a', nino: { id: 'n-z', nombre: 'Ana', apellidos: 'Zapata' } },
  { aula_id: 'aula-a', nino: SIN_APELLIDO },
  { aula_id: 'aula-a', nino: { id: 'n-m', nombre: 'Ana', apellidos: 'Martínez' } },
]

describe('seguimiento de campaña · niño sin primer apellido', () => {
  it('lo ordena primero, como «Ana» a secas', () => {
    const [aula] = derivarSeguimiento([{ id: 'aula-a', nombre: 'Aula A' }], MATRICULAS, new Set())
    // Premisa: el niño sin apellido llega a los pendientes, con apellidos NULL.
    expect(aula.pendientes.find((n) => n.id === 'n-sin')?.apellidos).toBeNull()
    expect(aula.pendientes.map((n) => n.id)).toEqual(['n-sin', 'n-m', 'n-z'])
  })

  it('lo pinta sin «null»', async () => {
    const seguimiento = derivarSeguimiento(
      [{ id: 'aula-a', nombre: 'Aula A' }],
      MATRICULAS,
      new Set()
    )
    render(await SeguimientoCampana({ seguimiento, campanaId: 'c1', abierta: false }))
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    // Premisa: los tres pendientes están pintados.
    expect(items.filter((t) => t?.startsWith('Ana'))).toHaveLength(3)
    expect(items.join('|')).not.toContain('null')
  })
})
