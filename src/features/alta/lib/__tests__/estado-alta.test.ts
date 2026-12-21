import { describe, expect, it } from 'vitest'

import { PASOS_ALTA, PASO_MIN_AUTENTICADO, pasosAlta } from '../estado-alta'

/**
 * Modelo del wizard de alta (F11-G). En `/alta` (post-login) el paso `cuenta` ya está hecho, así que
 * el wizard SIEMPRE arranca en el que va detrás (`PASO_MIN_AUTENTICADO`) y recorre todo en orden. El
 * orden es el de la decisión del 2026-12-21; el último paso es `firma` (firmar es finalizar).
 */
const TODO = {
  centroTieneCid: true,
  centroTieneServicios: true,
  cursoTieneGastos: true,
  centroTieneDocumentos: true,
}

describe('modelo de pasos del alta', () => {
  it('el orden es el de la decisión del 2026-12-21', () => {
    expect(PASOS_ALTA).toEqual([
      'cuenta',
      'documentos',
      'menor',
      'pedagogicos',
      'familia',
      'tutor1',
      'tutor2',
      'salud',
      'servicios',
      'gastos',
      'sepa',
      'firma',
    ])
  })

  it('el primer paso post-login es el de detrás de la cuenta: documentos, o el menor si no hay documentos', () => {
    expect(PASOS_ALTA[0]).toBe('cuenta')
    expect(pasosAlta(TODO)[PASO_MIN_AUTENTICADO]).toBe('documentos')
    expect(pasosAlta({ ...TODO, centroTieneDocumentos: false })[PASO_MIN_AUTENTICADO]).toBe('menor')
  })
})

describe('pasos del alta según los documentos, el CID, los servicios y los gastos', () => {
  it('con todo, los doce; sin documentos, sin `documentos` y nada más cambia de orden', () => {
    expect(pasosAlta(TODO)).toEqual(PASOS_ALTA)
    const sin = pasosAlta({ ...TODO, centroTieneDocumentos: false })
    expect(sin).toEqual(PASOS_ALTA.filter((p) => p !== 'documentos'))
  })

  it('sin CID, sin `sepa`; sin servicios, sin `servicios`; sin gastos, sin `gastos`; la firma, la última', () => {
    expect(pasosAlta({ ...TODO, centroTieneCid: false })).not.toContain('sepa')
    expect(pasosAlta({ ...TODO, centroTieneServicios: false })).not.toContain('servicios')
    expect(pasosAlta({ ...TODO, cursoTieneGastos: false })).not.toContain('gastos')
    const nada = pasosAlta({
      centroTieneCid: false,
      centroTieneServicios: false,
      cursoTieneGastos: false,
      centroTieneDocumentos: false,
    })
    expect(nada).toHaveLength(PASOS_ALTA.length - 4)
    expect(nada.slice(-2)).toEqual(['salud', 'firma'])
  })

  it('quitar un paso opcional no cambia el orden de los demás, y `firma` es siempre la última', () => {
    for (const cid of [true, false])
      for (const serv of [true, false])
        for (const gastos of [true, false])
          for (const docs of [true, false]) {
            const pasos = pasosAlta({
              centroTieneCid: cid,
              centroTieneServicios: serv,
              cursoTieneGastos: gastos,
              centroTieneDocumentos: docs,
            })
            const k = `${cid}/${serv}/${gastos}/${docs}`
            expect.soft(pasos[pasos.length - 1], k).toBe('firma')
            expect.soft(pasos, k).toEqual(PASOS_ALTA.filter((p) => pasos.includes(p)))
          }
  })
})
