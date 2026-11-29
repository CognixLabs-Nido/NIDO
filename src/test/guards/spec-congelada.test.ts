// @vitest-environment node
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * La spec del censo C se partió el 2026-11-28 (docs/specs/fallos-leidos-c/README.md): cada PR añadía su trozo
 * al final del mismo fichero, dos PRs en paralelo chocaban siempre ahí, y un PR en conflicto no tiene CI.
 * Desde entonces, cada decisión va en su propio fichero de `decisiones/`.
 *
 * El md5 fijado NO es un «no se toca nunca»; es un «no se toca sin que se vea» (el responsable, 2026-11-28):
 * si una decisión del fichero congelado hay que tacharla o corregirla (norma 12 de CLAUDE.md), el PR cambia
 * el texto y este md5 en el mismo commit, y se ve en el diff. Lo que impide es que crezca por abajo con
 * decisiones nuevas.
 */

const RAIZ = path.resolve(__dirname, '../../..')
const CONGELADO = 'docs/specs/fallos-leidos-c.md'
const CARPETA = 'docs/specs/fallos-leidos-c/decisiones'
const MD5_CONGELADO = 'a117f14e0be5860e3196b24674b61d61'

const RE_NOMBRE = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(-[a-z0-9]+)*\.md$/

/** El fallo de un fichero de `decisiones/`, o null si está bien. */
export function fallaDecision(nombre: string, texto: string): string | null {
  const m = RE_NOMBRE.exec(nombre)
  if (!m) return 'el nombre no es AAAA-MM-DD-<tema>.md (minúsculas, sin acentos, con guiones)'
  const primera = texto.split('\n')[0]
  if (!primera.startsWith(`# ${m[1]} · `)) return `la primera línea no es «# ${m[1]} · <título>»`
  if (!texto.includes('«')) return 'no lleva la decisión literal entre «»'
  return null
}

describe('la spec del censo C: el fichero congelado no crece, cada decisión en su fichero', () => {
  it(`${CONGELADO} tiene el md5 fijado (si corriges o tachas una decisión, cambia el md5 en el mismo commit)`, () => {
    const texto = readFileSync(path.join(RAIZ, CONGELADO), 'utf8')
    // Premisa: es el fichero de verdad, con su aviso de congelado arriba.
    expect(texto).toContain('**Congelado desde el 2026-11-28.**')
    expect(
      createHash('md5').update(texto).digest('hex'),
      `${CONGELADO} ha cambiado. Una decisión nueva va en ${CARPETA}/; si corriges o tachas una de aquí, ` +
        'pon su md5 nuevo en este test en el mismo commit'
    ).toBe(MD5_CONGELADO)
  })

  it(`cada fichero de ${CARPETA}/ tiene su fecha en el nombre y en la cabecera, y la decisión literal`, () => {
    const nombres = readdirSync(path.join(RAIZ, CARPETA))
    // Premisa: la carpeta tiene al menos la decisión que la creó.
    expect(nombres).toContain('2026-11-28-la-spec-se-parte.md')
    const fallos = nombres
      .map((n) => [n, fallaDecision(n, readFileSync(path.join(RAIZ, CARPETA, n), 'utf8'))])
      .filter(([, f]) => f !== null)
    expect(fallos).toEqual([])
  })

  it('el formato caza lo que debe', () => {
    const bien = '# 2026-11-28 · algo\n\n«literal»\n'
    expect(fallaDecision('2026-11-28-algo.md', bien)).toBeNull()
    expect(fallaDecision('2026-11-28-Algo.md', bien)).toMatch(/nombre/)
    expect(fallaDecision('indice.md', bien)).toMatch(/nombre/)
    expect(fallaDecision('2026-11-29-algo.md', bien)).toMatch(/primera línea/)
    expect(fallaDecision('2026-11-28-algo.md', '# 2026-11-28 · algo\n\nsin comillas\n')).toMatch(
      /literal/
    )
  })
})
