import { formatear } from '../formatear'
import { texto } from '../idioma'

describe('los valores de un texto de la web (ICU, como next-intl)', () => {
  it('un valor por su nombre; sin valores, el texto tal cual', () => {
    expect(formatear('Aula {nombre}', { nombre: 'Girasoles' })).toBe('Aula Girasoles')
    expect(formatear('Aula {nombre}')).toBe('Aula {nombre}')
  })

  it('el plural: «one» es exactamente 1, «=0» gana a todo, y # es el número', () => {
    const p = '{n, plural, =0 {nada} one {# foto} other {# fotos}}'
    expect([0, 1, 2, 21].map((n) => formatear(p, { n }))).toEqual([
      'nada',
      '1 foto',
      '2 fotos',
      '21 fotos',
    ])
  })

  it('un texto real de la web, en los tres idiomas, con el número dentro y sin llaves sueltas', () => {
    for (const idioma of ['es', 'en', 'va'] as const) {
      const clave = 'notificaciones.avisos.fotos_nuevas'
      const plantilla = texto(idioma, clave)
      expect(plantilla).not.toBe(clave)
      const uno = formatear(plantilla, { n: 1 })
      const tres = formatear(plantilla, { n: 3 })
      expect(uno).toContain('1')
      expect(tres).toContain('3')
      expect(uno).not.toBe(tres)
      expect(`${uno}${tres}`).not.toMatch(/[{}#]/)
    }
  })

  it('el select, y un valor que no llega deja el hueco a la vista', () => {
    const s = '{rol, select, profe {Profe} other {Familia}}'
    expect(formatear(s, { rol: 'profe' })).toBe('Profe')
    expect(formatear(s, { rol: 'tutor' })).toBe('Familia')
    expect(formatear('Hola {nombre} {n}', { n: 2 })).toBe('Hola {nombre} 2')
  })
})
