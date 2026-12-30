import { describe, expect, it } from 'vitest'

import { rolActivo } from '@/features/centros/contexto/perfil-activo'
import type { Rol } from '@/features/centros/contexto/resolver'

import { areaDeLaApp, areasDeLaApp } from '../perfiles'

describe('el área de la app en un centro: la que la web abre a esa persona (decisión del 2026-12-27)', () => {
  const ctx = (
    rol: 'admin' | 'profe' | 'tutor_legal' | 'autorizado',
    esResponsable = false,
    esSuperusuario = false
  ) => ({
    rol,
    roles: [rol],
    rolActivo: rol,
    esResponsable,
    esSuperusuario,
  })
  /** La profesora-madre (o Dirección con vínculo): varios roles, de más a menos, y el perfil elegido. */
  const varios = (roles: Rol[], elegido: 'familia' | 'profesora' | null) => ({
    rol: roles[0]!,
    roles,
    rolActivo: rolActivo(roles, elegido),
    esResponsable: false,
    esSuperusuario: false,
  })

  it('cada rol a su área, también la directora y el superusuario', () => {
    expect(areaDeLaApp(ctx('admin', true))).toBe('direccion') // la admin del centro
    expect(areaDeLaApp(ctx('admin'))).toBe('direccion') // la directora: Dirección sin ser responsable
    expect(areaDeLaApp(ctx('admin', true, true))).toBe('direccion') // el superusuario
    expect(areaDeLaApp(ctx('profe'))).toBe('profesora')
    expect(areaDeLaApp(ctx('tutor_legal'))).toBe('familia')
    expect(areaDeLaApp(ctx('autorizado'))).toBe('familia')
  })

  it('la profesora que es madre en su centro tiene dos perfiles, y está en el que eligió (decisión del 2026-12-28)', () => {
    expect(areasDeLaApp(varios(['profe', 'tutor_legal'], null))).toEqual(['profesora', 'familia'])
    expect(areaDeLaApp(varios(['profe', 'tutor_legal'], null))).toBe('profesora')
    expect(areaDeLaApp(varios(['profe', 'tutor_legal'], 'familia'))).toBe('familia')
    expect(areaDeLaApp(varios(['profe', 'tutor_legal'], 'profesora'))).toBe('profesora')
  })

  it('Dirección con un vínculo de familia tiene un solo perfil, el suyo', () => {
    expect(areasDeLaApp(varios(['admin', 'tutor_legal'], 'familia'))).toEqual(['direccion'])
    expect(areaDeLaApp(varios(['admin', 'tutor_legal'], 'familia'))).toBe('direccion')
  })

  it('sin contexto, ningún área', () => {
    expect(areaDeLaApp(null)).toBeNull()
  })
})
