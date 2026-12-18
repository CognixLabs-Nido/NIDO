// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { revisar } from '../../../scripts/check-apellidos-null.mjs'

import { TOPE_DEL_ARBOL } from './tope-del-arbol'

/**
 * El guard de `apellidos` NULL (decisión del 2026-12-17, «los 37 apellidos: string… ciérralos todos»).
 * `ninos.apellidos` es NULL sin primer apellido; en una plantilla imprime «Ana null», y `.charAt`
 * lanza. El primer bloque mira el árbol de verdad; el segundo demuestra que caza, con un árbol de
 * mentira donde cada forma tiene que ponerse roja y cada control, pasar.
 */

const RAIZ = path.resolve(__dirname, '../../..')

describe('el árbol real cumple', () => {
  it(
    'ningún apellidos sin mirar el NULL, y los recuentos exactos',
    { timeout: TOPE_DEL_ARBOL },
    () => {
      const { problemas, recuento, marcas } = revisar(RAIZ)
      // Premisa: ha leído el árbol y ha visto usos (sin eso, 0 problemas no dice nada).
      expect(recuento.ficherosRevisados).toBeGreaterThan(500)
      expect(recuento.usos).toBeGreaterThan(50)
      expect(problemas).toEqual([])
      // En plantilla, suma o método: los protegidos por su propia condición (`x.apellidos ? … : ''`) y
      // los marcados. El 2026-12-17 eran 41 con 34 problemas; quedan 7 protegidos y 4 marcados (remesas,
      // que pasa por `limpio()`, y la casilla del formulario de la lista de espera). Uno nuevo mueve el
      // número a propósito.
      expect(recuento.protegidos).toBe(7)
      expect(recuento.marcados).toBe(4)
      expect(marcas.map((m) => m.donde.split(':')[0])).toEqual([
        'src/features/lista-espera/components/ListaEsperaPanel.tsx',
        'src/features/remesas/lib/concepto-adeudo.ts',
        'src/features/remesas/lib/concepto-adeudo.ts',
        'src/features/remesas/lib/concepto-adeudo.ts',
      ])
    }
  )
})

describe('caza cada forma (árbol de mentira)', () => {
  let dir: string | null = null
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = null
  })
  function arbol(codigo: string) {
    dir = mkdtempSync(path.join(tmpdir(), 'apellidos-'))
    mkdirSync(path.join(dir, 'src'), { recursive: true })
    writeFileSync(path.join(dir, 'src', 'a.tsx'), codigo)
    return revisar(dir)
  }

  it.each([
    ['plantilla', 'const s = `${n.nombre} ${n.apellidos}`'],
    ['plantilla con el prefijo', 'const s = `${c.nino_nombre} ${c.nino_apellidos}`'],
    ['método', "const i = n.apellidos.charAt(0) || ''"],
    ['orden', 'xs.sort((a, b) => a.apellidos.localeCompare(b.apellidos))'],
    ['suma', "const s = n.nombre + ' ' + n.apellidos"],
    ['variable', 'const apellidos = leer(); const s = `${apellidos}`'],
    ['marca sin motivo', '// apellidos-no-null: sí\nconst s = `${n.apellidos}`'],
  ])('%s: rojo', (_forma, codigo) => {
    const { problemas, recuento } = arbol(codigo)
    expect(recuento.usos).toBeGreaterThan(0)
    expect(problemas).toHaveLength(1)
  })

  it.each([
    [
      'el helper',
      'const s = nombreCompleto({ nombre: c.nino_nombre, apellidos: c.nino_apellidos })',
    ],
    ['?? vacío', "const s = `${n.nombre} ${n.apellidos ?? ''}`"],
    ['?.', 'const i = n.apellidos?.charAt(0)'],
    ['su propia condición', "const s = `${n.nombre}${n.apellidos ? ` ${n.apellidos}` : ''}`"],
    ['un &&', 'const s = n.apellidos && n.apellidos.trim()'],
    ['JSX, que no pinta nada con NULL', 'const e = <p>{n.nombre} {n.apellidos}</p>'],
    ['un objeto que la pasa', 'const o = { apellidos: n.apellidos }'],
    [
      'la marca con su motivo',
      '// apellidos-no-null: es la casilla de un formulario, siempre texto\nconst s = `${apellidos}`',
    ],
  ])('%s: pasa', (_forma, codigo) => {
    const { problemas, recuento } = arbol(codigo)
    // Premisa: el guard vio el `apellidos` del control (si no, pasar no dice nada).
    expect(recuento.usos).toBeGreaterThan(0)
    expect(problemas).toEqual([])
  })
})
