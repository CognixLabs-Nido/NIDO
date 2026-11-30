// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Una migración no abre ni cierra su propia transacción (`BEGIN;`, `COMMIT;`, `ROLLBACK;` sueltos). Un
 * `COMMIT` propio cierra la transacción del ensayo en el que se mete y la deja aplicada en producción
 * antes de que Jose la aplique a mano (2026-11-30). Las 87 anteriores al cambio de costumbre (la última,
 * 20260831130000) ya están aplicadas y no se editan; el número es EXACTO, para que ni una más entre.
 */

const CARPETA = path.resolve(__dirname, '../../../supabase/migrations')
const SUELTO = /^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im
const ULTIMA_CON_TRANSACCION = '20260831130000'
const ANTERIORES_CON_TRANSACCION = 87

describe('las migraciones no traen BEGIN, COMMIT ni ROLLBACK sueltos', () => {
  const ficheros = readdirSync(CARPETA).filter((f) => f.endsWith('.sql'))
  const conTransaccion = ficheros.filter((f) =>
    SUELTO.test(readFileSync(path.join(CARPETA, f), 'utf8'))
  )

  it('la premisa: el patrón caza lo suelto y no el BEGIN de un bloque plpgsql', () => {
    expect('-- x\nBEGIN;\nSELECT 1;\nCOMMIT;\n').toMatch(SUELTO)
    expect('  commit ;\n').toMatch(SUELTO)
    expect('DO $$\nBEGIN\n  PERFORM 1;\nEND\n$$;\n').not.toMatch(SUELTO)
    expect(ficheros.length).toBeGreaterThan(ANTERIORES_CON_TRANSACCION)
  })

  it(`exactamente las ${ANTERIORES_CON_TRANSACCION} anteriores a ${ULTIMA_CON_TRANSACCION}, y ninguna después`, () => {
    expect(conTransaccion.filter((f) => f.slice(0, 14) > ULTIMA_CON_TRANSACCION)).toEqual([])
    expect(conTransaccion.length).toBe(ANTERIORES_CON_TRANSACCION)
  })
})
