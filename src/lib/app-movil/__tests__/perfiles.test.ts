import { describe, expect, it } from 'vitest'

import { areaDeLaApp } from '../perfiles'

describe('el área de la app en un centro: la que la web abre a esa persona (decisión del 2026-12-27)', () => {
  const ctx = (
    rol: 'admin' | 'profe' | 'tutor_legal' | 'autorizado',
    esResponsable = false,
    esSuperusuario = false
  ) => ({
    rol,
    esResponsable,
    esSuperusuario,
  })

  it('cada rol a su área, también la directora y el superusuario', () => {
    expect(areaDeLaApp(ctx('admin', true))).toBe('direccion') // la admin del centro
    expect(areaDeLaApp(ctx('admin'))).toBe('direccion') // la directora: Dirección sin ser responsable
    expect(areaDeLaApp(ctx('admin', true, true))).toBe('direccion') // el superusuario
    expect(areaDeLaApp(ctx('profe'))).toBe('profesora')
    expect(areaDeLaApp(ctx('tutor_legal'))).toBe('familia')
    expect(areaDeLaApp(ctx('autorizado'))).toBe('familia')
  })

  it('sin contexto, ningún área', () => {
    expect(areaDeLaApp(null)).toBeNull()
  })
})
