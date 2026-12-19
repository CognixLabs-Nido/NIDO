import { afterEach, describe, expect, it } from 'vitest'

import { fechaDeNacimiento } from '../fecha-de-nacimiento'

/**
 * La columna «Año de nacimiento» de la lista de espera (decisión 2026-12-19): el año del propio texto y
 * la fecha completa en el formato de cada idioma, sin que el huso de quien mira la mueva un día.
 */
describe('fechaDeNacimiento', () => {
  const tzOriginal = process.env.TZ
  afterEach(() => {
    process.env.TZ = tzOriginal
  })

  it('el año y la fecha completa, en el formato de cada idioma', () => {
    expect(fechaDeNacimiento('2026-01-01', 'es')).toEqual({ anio: '2026', completa: '1 ene 2026' })
    expect(fechaDeNacimiento('2026-01-01', 'en')).toEqual({ anio: '2026', completa: '1 Jan 2026' })
    expect(fechaDeNacimiento('2026-01-01', 'va')).toEqual({
      anio: '2026',
      completa: '1 de gen. 2026',
    })
  })

  it('un huso al oeste de UTC no pasa el 1 de enero al 31 de diciembre del año anterior', () => {
    process.env.TZ = 'America/New_York'
    // Premisa: en este huso, la medianoche UTC del 1 de enero es todavía el 31 de diciembre.
    expect(new Date(Date.UTC(2026, 0, 1)).getDate()).toBe(31)
    expect(fechaDeNacimiento('2026-01-01', 'es')).toEqual({ anio: '2026', completa: '1 ene 2026' })
  })

  it('sin fecha, o con una que no es una fecha, no hay nada que pintar', () => {
    expect(fechaDeNacimiento(null, 'es')).toBeNull()
    expect(fechaDeNacimiento('', 'es')).toBeNull()
    expect(fechaDeNacimiento('2026-13-45', 'es')).toBeNull()
    expect(fechaDeNacimiento('2026-02-30', 'es')).toBeNull()
    expect(fechaDeNacimiento('01/01/2026', 'es')).toBeNull()
  })
})
