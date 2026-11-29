// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * `scripts/listo.sh` no da LISTO a un check verde que no corrió tests (decisión del 2026-11-29,
 * `docs/specs/fallos-leidos-c/decisiones/2026-11-29-listo-exige-el-recuento.md`). Para eso lee el informe de
 * vitest de cada check que corre tests y lo compara con los ficheros de su proyecto. Este guard se pone rojo
 * si esas piezas se separan:
 *
 *  - los globs de `listo.py` no son los de `vitest.config.ts` (contaría contra otro conjunto de ficheros);
 *  - un workflow deja de escribir o subir el informe con el nombre que `listo.py` busca;
 *  - aparece un job sin clasificar (¿corre tests?) en un workflow de pull_request;
 *  - el autotest de `listo.py` no está en verde (su control: un shard verde con 0 tests da NO LISTO).
 */

const RAIZ = path.resolve(__dirname, '../../..')
const leer = (rel: string) => readFileSync(path.join(RAIZ, rel), 'utf8')
const listo = (arg: string) =>
  spawnSync('python3', [path.join(RAIZ, 'scripts/listo.py'), arg], { encoding: 'utf8' })

/** Las cadenas entre comillas simples de un trozo de código. */
const cadenas = (trozo: string) => [...trozo.matchAll(/'([^']+)'/g)].map((m) => m[1])

describe('listo.sh exige que cada check verde haya corrido tests', () => {
  it('los globs de listo.py son los de vitest.config.ts', () => {
    const vitest = leer('vitest.config.ts')
    const py = leer('scripts/listo.py')
    const remote = cadenas(/const REMOTE_GLOBS = \[([^\]]*)\]/.exec(vitest)?.[1] ?? '')
    const rls = cadenas(/^GLOBS_RLS = \[([^\]]*)\]/m.exec(py)?.[1] ?? '')
    // Premisa: los dos se han leído (si la forma cambia, el regex no casa y esto lo dice).
    expect(remote.length).toBeGreaterThan(0)
    expect(rls).toEqual(remote)
    const unitVitest = cadenas(/name: 'unit',\s*include: \[([^\]]*)\]/.exec(vitest)?.[1] ?? '')
    expect(unitVitest).toEqual(['src/**/*.test.{ts,tsx}'])
    expect(cadenas(/^GLOBS_UNIT = \[([^\]]*)\]/m.exec(py)?.[1] ?? '')).toEqual([
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
    ])
    expect(vitest, 'el proyecto unit excluye los de rls').toMatch(/\.\.\.REMOTE_GLOBS\]/)
  })

  it('los workflows escriben y suben el informe con el nombre que listo.py busca', () => {
    const pr = leer('.github/workflows/ci-pr.yml')
    expect(pr).toMatch(/--reporter=json --outputFile\.json=unit-tests\.json/)
    expect(pr).toMatch(/name: unit-tests\n\s+path: unit-tests\.json/)
    const rls = leer('.github/workflows/rls-local.yml')
    expect(rls).toMatch(
      /--reporter=json --outputFile\.json=rls-shard-\$\{\{ matrix\.shard \}\}\.json/
    )
    expect(rls).toMatch(
      /name: rls-shard-\$\{\{ matrix\.shard \}\}\n\s+path: rls-shard-\$\{\{ matrix\.shard \}\}\.json/
    )
    const py = leer('scripts/listo.py')
    expect(py).toContain("'artefacto': 'unit-tests'")
    expect(py).toContain("f'rls-shard-{m.group(1)}'")
  })

  it('cada job de los workflows de pull_request está clasificado', () => {
    const r = listo('--censo')
    expect(r.stdout, r.stderr).toMatch(/censo: \d+ checks, 0 sin clasificar/)
    expect(r.status).toBe(0)
  })

  it('el autotest de listo.py está en verde, con su control de los 0 tests', () => {
    const r = listo('--autotest')
    expect(r.stdout, r.stderr).toContain(
      '✓ EL CONTROL: shard verde con 0 tests → NO LISTO, nombrándolo'
    )
    expect(r.stdout).toContain('autotest: todo en verde')
    expect(r.status).toBe(0)
  })
})
