import { describe, expect, it } from 'vitest'

import { tarjetasDelAula } from '../tarjetas-del-aula'

describe('las tarjetas del aula (decisiones del 2026-12-18)', () => {
  it('seis, en el orden decidido, cada una a su página del aula', () => {
    expect(tarjetasDelAula('/es/teacher/aula/A', true)).toEqual([
      { clave: 'asistencia', href: '/es/teacher/aula/A/asistencia' },
      { clave: 'servicios', href: '/es/teacher/aula/A/servicios' },
      { clave: 'familias', href: '/es/teacher/aula/A/familias' },
      { clave: 'autorizaciones', href: '/es/teacher/aula/A/autorizaciones' },
      { clave: 'comida', href: '/es/teacher/aula/A/comida' },
      { clave: 'fotos', href: '/es/teacher/aula/A/fotos' },
    ])
  })

  it('sin Familias para quien no la puede leer; el resto, igual', () => {
    expect(tarjetasDelAula('/es/teacher/aula/A', false).map((t) => t.clave)).toEqual([
      'asistencia',
      'servicios',
      'autorizaciones',
      'comida',
      'fotos',
    ])
  })
})
