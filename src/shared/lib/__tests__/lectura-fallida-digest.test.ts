import { describe, expect, it } from 'vitest'

import {
  LecturaFallida,
  PREFIJO_DIGEST_LECTURA,
  seVeComoLectura,
  tieneDigest,
} from '../lectura-fallida'

/**
 * El `digest` de una lectura (decisiones del 2026-12-20, «un crash no se ve como una lectura fallida»): es lo único
 * que llega al navegador de un error del servidor en producción. Que llegue de verdad lo mide Pantallas con las
 * sondas (`scripts/ci/cartel-sondas/`); aquí, su forma.
 */
describe('el digest de LecturaFallida', () => {
  it('lleva el prefijo de las lecturas', () => {
    const e = new LecturaFallida('prueba', { message: 'x' })
    expect(tieneDigest(e), 'premisa: trae digest').toBe(true)
    expect(e.digest.startsWith(PREFIJO_DIGEST_LECTURA)).toBe(true)
  })

  it('dos lecturas, dos digest distintos (Next junta los errores de una petición por su digest)', () => {
    const a = new LecturaFallida('a', null)
    const b = new LecturaFallida('a', null)
    expect(a.digest).not.toBe(b.digest)
  })

  it('se ve como lectura: la del navegador por su tipo, la del servidor por el prefijo', () => {
    expect(seVeComoLectura(new LecturaFallida('a', null))).toBe(true)
    const delServidor = Object.assign(new Error('x'), { digest: `${PREFIJO_DIGEST_LECTURA}zz` })
    expect(seVeComoLectura(delServidor)).toBe(true)
  })

  it('no se ve como lectura: un error sin digest, o con el digest de otro error', () => {
    expect(seVeComoLectura(new TypeError('x'))).toBe(false)
    expect(seVeComoLectura(Object.assign(new Error('x'), { digest: '1234567890' }))).toBe(false)
    expect(seVeComoLectura(Object.assign(new Error('x'), { digest: 'NIDO_LECTURA_FALLIDA' }))).toBe(
      false
    )
    expect(seVeComoLectura(null)).toBe(false)
  })
})
