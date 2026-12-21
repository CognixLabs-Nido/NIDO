import { describe, expect, it } from 'vitest'

import {
  filasServicios,
  ofreceServicios,
  preciosDelDia,
  respuestaDeValor,
  respuestasDeValores,
  respuestasQueCambian,
  sinContestar,
  valoresIniciales,
  type OpcionServicio,
} from '../peticion'

/**
 * Fase 8b — la petición de servicios en la pantalla: solo las mensuales que existen, una fila por
 * servicio con alguna, y «sin contestar» con la regla de la base. Un servicio no se contrata por
 * días sueltos (2026-12-22): el diario solo da su precio para el aviso.
 */

const C3 = '00000000-0000-4000-8000-000000000003'
const C5 = '00000000-0000-4000-8000-000000000005'
const CD = '00000000-0000-4000-8000-0000000000dd'
const MD = '00000000-0000-4000-8000-0000000000ad'
const VM = '00000000-0000-4000-8000-0000000000be'
const OPCIONES: OpcionServicio[] = [
  {
    conceptoId: MD,
    servicio: 'matinera',
    tipo: 'diario',
    nombre: 'Matinera',
    importeCentimos: 500,
  },
  {
    conceptoId: C3,
    servicio: 'comedor',
    tipo: 'mensual',
    nombre: 'Comedor 3',
    importeCentimos: 15000,
  },
  {
    conceptoId: C5,
    servicio: 'comedor',
    tipo: 'mensual',
    nombre: 'Comedor 5',
    importeCentimos: 17500,
  },
  {
    conceptoId: CD,
    servicio: 'comedor',
    tipo: 'diario',
    nombre: 'Comedor día',
    importeCentimos: 1200,
  },
  {
    conceptoId: VM,
    servicio: 'vespertina',
    tipo: 'mensual',
    nombre: 'Tarde',
    importeCentimos: 4000,
  },
]

describe('la petición de servicios en la pantalla', () => {
  it('un servicio sin mensual no tiene fila: comedor y vespertina, en el orden de la base', () => {
    // Premisa: la matinera SÍ llega en las opciones (con su diario).
    expect(OPCIONES.some((o) => o.servicio === 'matinera')).toBe(true)
    const filas = filasServicios(OPCIONES)
    expect(filas.map((f) => [f.servicio, f.mensuales.map((o) => o.conceptoId)])).toEqual([
      ['comedor', [C3, C5]],
      ['vespertina', [VM]],
    ])
    expect(ofreceServicios(OPCIONES)).toBe(true)
    expect(ofreceServicios(OPCIONES.filter((o) => o.tipo === 'diario'))).toBe(false)
  })

  it('los precios del día, de cada servicio que tiene diario, en el orden de la base', () => {
    expect(preciosDelDia(OPCIONES).map((o) => [o.servicio, o.importeCentimos])).toEqual([
      ['comedor', 1200],
      ['matinera', 500],
    ])
  })

  it('una respuesta solo vale si es «no» o una mensual de su fila', () => {
    const [comedor] = filasServicios(OPCIONES)
    expect(respuestaDeValor(comedor!, `mensual:${C5}`)).toEqual({
      servicio: 'comedor',
      respuesta: 'mensual',
      concepto_id: C5,
    })
    expect(respuestaDeValor(comedor!, 'no')).toEqual({
      servicio: 'comedor',
      respuesta: 'no',
      concepto_id: null,
    })
    // El diario no es una mensual, y un concepto de otra fila tampoco.
    expect(respuestaDeValor(comedor!, `mensual:${CD}`)).toBeNull()
    expect(respuestaDeValor(comedor!, `mensual:${VM}`)).toBeNull()
  })

  it('una respuesta de días sueltos ya no es una opción', () => {
    const [comedor] = filasServicios(OPCIONES)
    expect(respuestaDeValor(comedor!, `dias_sueltos:${CD}`)).toBeNull()
  })

  it('sin contestar: lo que falta y lo que ya no se ofrece; contestado todo, nada', () => {
    const filas = filasServicios(OPCIONES)
    expect(sinContestar(filas, [])).toEqual(['comedor', 'vespertina'])
    const todo = [
      { servicio: 'comedor' as const, respuesta: 'mensual' as const, concepto_id: C3 },
      { servicio: 'vespertina' as const, respuesta: 'no' as const, concepto_id: null },
    ]
    expect(sinContestar(filas, todo)).toEqual([])
    // El centro quita la mensual de 3 días: esa respuesta ya no es una opción.
    const sinC3 = filasServicios(OPCIONES.filter((o) => o.conceptoId !== C3))
    expect(sinContestar(sinC3, todo)).toEqual(['comedor'])
    expect(valoresIniciales(sinC3, todo)).toEqual({ vespertina: 'no' })
  })

  it('de los botones a las respuestas, y solo lo que cambia', () => {
    const filas = filasServicios(OPCIONES)
    const r = respuestasDeValores(filas, {
      comedor: `mensual:${C5}`,
      vespertina: 'no',
    })
    expect(r).toEqual([
      { servicio: 'comedor', respuesta: 'mensual', concepto_id: C5 },
      { servicio: 'vespertina', respuesta: 'no', concepto_id: null },
    ])
    const guardadas = [
      { servicio: 'comedor' as const, respuesta: 'mensual' as const, concepto_id: C3 },
      r[1]!,
    ]
    expect(respuestasQueCambian(guardadas, r)).toEqual([r[0]])
    expect(respuestasQueCambian(r, r)).toEqual([])
  })
})
