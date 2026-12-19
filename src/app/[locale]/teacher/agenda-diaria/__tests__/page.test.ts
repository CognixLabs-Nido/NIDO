import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { AulaDeLaProfe } from '@/features/profe-centro/queries/get-aulas-de-la-profe'

/**
 * «Agenda diaria» en el menú de la profesora (2026-12-16): con una sola aula lleva directa a ella; con
 * varias, las lista; sin ninguna, lo dice. Las aulas salen de la misma lectura que Inicio.
 */

const estado = vi.hoisted(() => ({ aulas: [] as AulaDeLaProfe[], centros: [] as string[] }))

vi.mock('@/features/centros/contexto/get-contexto-centro', () => ({
  requireContextoCentro: async () => ({ centroId: 'centro-demo', rol: 'profe' }),
}))
vi.mock('@/features/profe-centro/queries/get-aulas-de-la-profe', () => ({
  getAulasDeLaProfe: async (centroId: string) => {
    estado.centros.push(centroId)
    return estado.aulas
  },
}))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (k: string) => k }))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`)
  },
}))

const { default: TeacherAgendaDiariaPage } = await import('../page')

const aula = (id: string, nombre: string): AulaDeLaProfe => ({ id, nombre })
const abrir = () => TeacherAgendaDiariaPage({ params: Promise.resolve({ locale: 'es' }) })

/** Los `href` de los enlaces del árbol que devuelve la página. */
function enlaces(nodo: unknown): string[] {
  if (!nodo || typeof nodo !== 'object') return []
  if (Array.isArray(nodo)) return nodo.flatMap(enlaces)
  const props = (nodo as { props?: { href?: unknown; children?: unknown } }).props
  if (!props) return []
  return [...(typeof props.href === 'string' ? [props.href] : []), ...enlaces(props.children)]
}

/** Los textos sueltos del árbol. */
function textos(nodo: unknown): string[] {
  if (typeof nodo === 'string') return [nodo]
  if (!nodo || typeof nodo !== 'object') return []
  if (Array.isArray(nodo)) return nodo.flatMap(textos)
  const props = (nodo as { props?: Record<string, unknown> }).props
  if (!props) return []
  return Object.values(props).flatMap(textos)
}

beforeEach(() => {
  estado.aulas = []
  estado.centros = []
})

describe('agenda diaria de la profesora', () => {
  it('con una sola aula, lleva directa a ella', async () => {
    estado.aulas = [aula('aula-1', 'Aula Demo 1')]
    await expect(abrir()).rejects.toThrow(/^REDIRECT:\/es\/teacher\/aula\/aula-1\/agenda$/)
    // Premisa: la lectura es la de sus aulas en el centro activo.
    expect(estado.centros).toEqual(['centro-demo'])
  })

  it('con dos, las lista, cada una con su enlace, y no redirige', async () => {
    estado.aulas = [aula('aula-1', 'Aula Demo 1'), aula('aula-2', 'Aula Demo 2')]
    const arbol = await abrir()
    expect(enlaces(arbol)).toEqual([
      '/es/teacher/aula/aula-1/agenda',
      '/es/teacher/aula/aula-2/agenda',
    ])
    expect(textos(arbol)).not.toContain('ningun_aula')
  })

  it('sin ninguna, lo dice y no enlaza a ninguna aula', async () => {
    const arbol = await abrir()
    expect(textos(arbol)).toContain('ningun_aula')
    expect(enlaces(arbol)).toEqual([])
  })
})
