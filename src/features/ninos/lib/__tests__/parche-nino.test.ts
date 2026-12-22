import { describe, expect, it } from 'vitest'

import {
  CAMPOS_FAMILIA_NINO,
  CAMPOS_IDENTIDAD_NINO,
  type ActualizarNinoTutorInput,
  type PartesNinoTutor,
} from '../../schemas/nino'
import { parcheNinoDireccion as parcheDePartes } from '../parche-nino'

/**
 * El parche que escribe la Dirección (fase 5b) aplica la MISMA regla que
 * `actualizar_identidad_nino_tutor` aplica a la tutora: NULL deja lo que hay, vacío borra, el DNI
 * normalizado, los apellidos en pareja y el texto de «otro» solo con «otro».
 */
const BASE = {
  nino_id: '11111111-1111-4111-8111-111111111111',
  nombre: 'Niño Demo 1',
  primer_apellido: ' Demo ',
  segundo_apellido: '',
  fecha_nacimiento: '2024-03-15',
  sexo: null,
  nacionalidad: ' española ',
  idioma_principal: 'es' as const,
  lugar_nacimiento: ' Valencia ',
  dni: null,
  sip: ' 1234.5678 ',
  hermanos_total: 2,
  hermanos_lugar: 1,
  observaciones_familia: null,
  como_nos_conocio: null,
  como_nos_conocio_otro: null,
}

/** Las tres partes de una entrada completa, sin pasar por el esquema: se prueba el parche solo. */
function partes(x: ActualizarNinoTutorInput): PartesNinoTutor {
  const de = (campos: readonly string[]) =>
    Object.fromEntries(campos.map((c) => [c, x[c as keyof ActualizarNinoTutorInput]]))
  return {
    nino_id: x.nino_id,
    identidad: de(CAMPOS_IDENTIDAD_NINO) as PartesNinoTutor['identidad'],
    idioma_principal: x.idioma_principal,
    familia: de(CAMPOS_FAMILIA_NINO) as PartesNinoTutor['familia'],
  }
}
const parcheNinoDireccion = (x: ActualizarNinoTutorInput) => parcheDePartes(partes(x))

describe('parcheNinoDireccion — la regla de la función de la tutora', () => {
  it('recorta y pone en pareja los apellidos; el segundo vacío es «no tiene»', () => {
    const p = parcheNinoDireccion(BASE)
    expect(p).toMatchObject({
      primer_apellido: 'Demo',
      segundo_apellido: null,
      nacionalidad: 'española',
      lugar_nacimiento: 'Valencia',
    })
  })

  it('NULL es «dejar lo que hay»: sexo, DNI, observaciones y «cómo nos conoció» no van en el parche', () => {
    const p = parcheNinoDireccion(BASE)
    for (const k of [
      'sexo',
      'dni',
      'observaciones_familia',
      'como_nos_conocio',
      'como_nos_conocio_otro',
    ])
      expect.soft(k in p, k).toBe(false)
  })

  it('vacío borra; el DNI va normalizado', () => {
    const p = parcheNinoDireccion({
      ...BASE,
      dni: '12.345.678-z',
      observaciones_familia: '  ',
      como_nos_conocio: '',
    })
    expect(p).toMatchObject({
      dni: '12345678Z',
      // Fase 7: la tarjeta, obligatoria, siempre en el parche y normalizada como la deja la función.
      sip: '12345678',
      observaciones_familia: null,
      como_nos_conocio: null,
      como_nos_conocio_otro: null,
    })
    expect(parcheNinoDireccion({ ...BASE, dni: '' }).dni).toBeNull()
  })

  it('el texto de «otro» solo viaja con «otro»', () => {
    expect(
      parcheNinoDireccion({
        ...BASE,
        como_nos_conocio: 'otro',
        como_nos_conocio_otro: ' Un cartel ',
      })
    ).toMatchObject({ como_nos_conocio: 'otro', como_nos_conocio_otro: 'Un cartel' })
    expect(
      parcheNinoDireccion({ ...BASE, como_nos_conocio: 'internet', como_nos_conocio_otro: 'no' })
    ).toMatchObject({ como_nos_conocio: 'internet', como_nos_conocio_otro: null })
  })

  it('una parte que no llega no entra en el parche: cada pantalla guarda solo la suya (2026-12-21)', () => {
    const todo = partes({ ...BASE, observaciones_familia: 'x', como_nos_conocio: 'internet' })
    const soloFamilia = parcheDePartes({ ...todo, identidad: null, idioma_principal: null })
    expect(Object.keys(soloFamilia).sort()).toEqual(
      [
        'como_nos_conocio',
        'como_nos_conocio_otro',
        'hermanos_lugar',
        'hermanos_total',
        'observaciones_familia',
      ].sort()
    )
    expect(parcheDePartes({ ...todo, identidad: null, familia: null })).toEqual({
      idioma_principal: 'es',
    })
    const soloIdentidad = parcheDePartes({ ...todo, idioma_principal: null, familia: null })
    for (const k of [
      'idioma_principal',
      'hermanos_total',
      'hermanos_lugar',
      'observaciones_familia',
    ])
      expect.soft(k in soloIdentidad, k).toBe(false)
    expect(soloIdentidad).toMatchObject({ primer_apellido: 'Demo', sip: '12345678' })
  })
})
