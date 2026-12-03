// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { infoMedicaDelExport } from '../recolectar'

/**
 * El export del art. 15 y la ficha médica (decisión de Jose del 2026-12-03): «No autorizado» llega con su código
 * (42501, `20270226120000`) y es la nota; cualquier otro fallo es «no se pudo leer» y el export no sale.
 */
const ficha = { alergias_graves: 'Ninguna' }

describe('infoMedicaDelExport', () => {
  it('premisa: sin error, la ficha', () => {
    expect(infoMedicaDelExport({ data: [ficha], error: null }, false)).toEqual(ficha)
  })

  it('sin error y sin fila: la nota de que no hay', () => {
    expect(infoMedicaDelExport({ data: [], error: null }, false)).toEqual({
      _nota: 'Sin información médica registrada.',
    })
  })

  it('42501 (no autorizado): la nota de que existe y no es accesible, sin lanzar', () => {
    expect(
      infoMedicaDelExport({ data: null, error: { code: '42501', message: 'No autorizado' } }, false)
    ).toEqual({ _nota: 'Existe información médica; no accesible con tu rol/permiso actual.' })
  })

  it('el mismo texto con otro código NO es la nota: no se decide por el texto', () => {
    expect(() =>
      infoMedicaDelExport({ data: null, error: { code: 'P0001', message: 'No autorizado' } }, false)
    ).toThrow('export: la ficha médica no se lee')
  })

  it('cualquier otro fallo (un 500, el niño que no se encuentra): lanza, el export no sale', () => {
    expect(() =>
      infoMedicaDelExport({ data: null, error: { code: '57014', message: 'timeout' } }, false)
    ).toThrow('export: la ficha médica no se lee')
    expect(() =>
      infoMedicaDelExport(
        { data: null, error: { code: 'P0002', message: 'Niño no encontrado' } },
        false
      )
    ).toThrow('export: la ficha médica no se lee')
  })

  it('bloqueada (55000 con su fecha): lo bloqueado, no una nota ni un fallo', () => {
    const r = infoMedicaDelExport(
      { data: null, error: { code: '55000', message: 'bloqueada', details: '2026-09-01' } },
      false
    ) as Record<string, unknown>
    expect(JSON.stringify(r)).toContain('2026-09-01')
  })
})
