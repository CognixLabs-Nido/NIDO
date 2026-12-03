// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { barridosConFallos, type RecuentosPasada } from '../pasadas'

/**
 * Qué cuenta como fallo de una pasada de retención (decisión de Jose del 2026-12-03: el fallo va a los avisos de
 * plataforma). Una pasada limpia no avisa; cualquiera de las tres formas de fallo avisa, con la clave del barrido.
 */
function limpia(): RecuentosPasada {
  return {
    olvido: { purgadas: 0, fallidas: 0 } as unknown as RecuentosPasada['olvido'],
    retencion: { borrados: 0, fallidos: 0 } as unknown as RecuentosPasada['retencion'],
    lecturasFichaMedica: { dryRun: false, lecturas: 3 },
    auditLog: { dryRun: false, filas: 0 },
    exportLog: { dryRun: false, filas: 0 },
    listaEspera: { dryRun: false, prospectos: 0 },
    operativa: { dryRun: false, filas: null } as unknown as RecuentosPasada['operativa'],
    expediente: { dryRun: false, vencidos: 0, purgados: 0, fallidos: 0 },
    firmas: { dryRun: false, vencidos: 0, destruidas: {}, fallidos: 0 },
    cuentas: {} as RecuentosPasada['cuentas'],
    fiscal: { dryRun: false, vencidas: 0, destruidas: 0, fallidas: 0 },
    cuentasOlvidadas: {
      dryRun: false,
      candidatas: 0,
      borradas: 0,
      esperan: 0,
      auth: { pendientes: 0, borradas: 0, fallidas: 0 },
    },
    ficherosRemesa: {} as RecuentosPasada['ficherosRemesa'],
    mandatosHuerfanos: {} as RecuentosPasada['mandatosHuerfanos'],
    fotosBlogHuerfanas: {} as RecuentosPasada['fotosBlogHuerfanas'],
    adjuntosHuerfanos: {
      dryRun: false,
      porBucket: {},
    } as unknown as RecuentosPasada['adjuntosHuerfanos'],
  }
}

describe('barridosConFallos', () => {
  it('premisa: con la operativa sin leer (null) la detecta, y solo a ella', () => {
    expect(barridosConFallos(limpia())).toEqual(['operativa'])
  })

  it('una pasada sin ningún fallo no avisa', () => {
    const r = limpia()
    r.operativa = { dryRun: false, filas: null } as unknown as RecuentosPasada['operativa']
    ;(r.operativa as unknown as { filas: unknown }).filas = { copias_huerfanas: 0 }
    expect(barridosConFallos(r)).toEqual([])
  })

  it('las tres formas: fallo: true, un null anidado y fallidas > 0', () => {
    const r = limpia()
    ;(r.operativa as unknown as { filas: unknown }).filas = { copias_huerfanas: 0 }
    r.retencion = { fallo: true }
    r.cuentasOlvidadas.auth.pendientes = null
    r.fiscal.fallidas = 2
    expect(barridosConFallos(r).sort()).toEqual(['cuentasOlvidadas', 'fiscal', 'retencion'])
  })

  it('dryRun true no es un fallo, ni un recuento positivo que no sea de fallidos', () => {
    const r = limpia()
    ;(r.operativa as unknown as { filas: unknown }).filas = { copias_huerfanas: 5 }
    r.auditLog = { dryRun: true, filas: 40 }
    r.expediente.purgados = 3
    expect(barridosConFallos(r)).toEqual([])
  })
})
