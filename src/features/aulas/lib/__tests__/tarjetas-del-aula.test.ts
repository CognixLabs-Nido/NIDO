import { describe, expect, it } from 'vitest'

import {
  fichaDelNinoDesdeElAula,
  rolDelPersonalDelAula,
  tarjetasDelAula,
} from '../tarjetas-del-aula'

describe('quién entra en las páginas del aula: el rol en el centro del aula, sin rol por defecto', () => {
  it('Dirección y profe, con su rol', () => {
    expect(rolDelPersonalDelAula({ rol: 'admin' })).toBe('admin')
    expect(rolDelPersonalDelAula({ rol: 'profe' })).toBe('profe')
  })

  it('sin rol en el centro del aula, nadie: no se le trata como profe', () => {
    expect(rolDelPersonalDelAula(null)).toBeNull()
  })

  it('con un rol de familia en ese centro, tampoco', () => {
    expect(rolDelPersonalDelAula({ rol: 'tutor_legal' })).toBeNull()
    expect(rolDelPersonalDelAula({ rol: 'autorizado' })).toBeNull()
    expect(rolDelPersonalDelAula({ rol: '' })).toBeNull()
  })
})

describe('a qué ficha del niño lleva Familias', () => {
  it('Dirección, a la suya; la profesora, a la suya', () => {
    expect(fichaDelNinoDesdeElAula('admin')).toBe('admin/ninos')
    expect(fichaDelNinoDesdeElAula('profe')).toBe('teacher/ninos')
  })
})

describe('las tarjetas del aula (decisiones del 2026-12-18)', () => {
  it('seis, en el orden decidido, cada una a su página del aula («Comida» es ya «Pase rápido», decisión 7)', () => {
    expect(tarjetasDelAula('/es/teacher/aula/A', true)).toEqual([
      { clave: 'asistencia', href: '/es/teacher/aula/A/asistencia' },
      { clave: 'servicios', href: '/es/teacher/aula/A/servicios' },
      { clave: 'familias', href: '/es/teacher/aula/A/familias' },
      { clave: 'autorizaciones', href: '/es/teacher/aula/A/autorizaciones' },
      { clave: 'pase-rapido', href: '/es/teacher/aula/A/pase-rapido' },
      { clave: 'fotos', href: '/es/teacher/aula/A/fotos' },
    ])
  })

  it('sin Familias para quien no la puede leer; el resto, igual', () => {
    expect(tarjetasDelAula('/es/teacher/aula/A', false).map((t) => t.clave)).toEqual([
      'asistencia',
      'servicios',
      'autorizaciones',
      'pase-rapido',
      'fotos',
    ])
  })
})
