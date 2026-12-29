import { describe, expect, it } from 'vitest'

import { perfilDeLaRuta, perfilElegido, rolActivo } from '../perfil-activo'

/**
 * El perfil activo (decisiones del 2026-12-28, «el perfil activo elige y no autoriza»): la cookie y la cabecera eligen
 * entre los roles que la persona YA tiene en el centro. Lo que no es uno de los suyos no cuenta, y sin elegir manda el
 * rol más alto, como hasta ahora.
 */
describe('el perfil activo elige y no autoriza', () => {
  it('solo cuentan los dos valores; cualquier otro es «sin elegir»', () => {
    expect(perfilElegido('familia')).toBe('familia')
    expect(perfilElegido('profesora')).toBe('profesora')
    for (const v of [null, undefined, '', 'admin', 'direccion', 'Familia', 'tutor_legal'])
      expect(perfilElegido(v)).toBeNull()
  })

  it('entrar en /family elige familia y en /teacher profesora; el resto de la web no elige', () => {
    expect(perfilDeLaRuta('/family')).toBe('familia')
    expect(perfilDeLaRuta('/family/fotos')).toBe('familia')
    expect(perfilDeLaRuta('/teacher')).toBe('profesora')
    expect(perfilDeLaRuta('/teacher/aula/x')).toBe('profesora')
    for (const r of ['/', '/messages', '/citas', '/reminders', '/admin', '/familyx', '/teachers'])
      expect(perfilDeLaRuta(r)).toBeNull()
  })

  it('la profesora-madre: el perfil elegido, y sin elegir el más alto (profe)', () => {
    const roles = ['profe', 'tutor_legal'] as const
    expect(rolActivo(roles, 'familia')).toBe('tutor_legal')
    expect(rolActivo(roles, 'profesora')).toBe('profe')
    expect(rolActivo(roles, null)).toBe('profe')
    expect(rolActivo(['profe', 'autorizado'], 'familia')).toBe('autorizado')
  })

  it('no da un rol que la persona no tiene', () => {
    expect(rolActivo(['tutor_legal'], 'profesora')).toBe('tutor_legal')
    expect(rolActivo(['profe'], 'familia')).toBe('profe')
    expect(rolActivo(['autorizado'], 'profesora')).toBe('autorizado')
  })

  it('Dirección está siempre como Dirección, también con un vínculo de familia', () => {
    expect(rolActivo(['admin', 'tutor_legal'], 'familia')).toBe('admin')
    expect(rolActivo(['admin', 'profe', 'tutor_legal'], 'profesora')).toBe('admin')
  })
})
