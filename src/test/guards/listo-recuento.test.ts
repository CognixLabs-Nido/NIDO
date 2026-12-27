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
 *  - un workflow deja de escribir o subir el informe con el nombre que `listo.py` busca (también el de Playwright de
 *    «Pantallas (app real)», y su carpeta de tests);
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

  it('Pantallas: el informe de Playwright y su carpeta son los que listo.py lee', () => {
    const config = leer('playwright.pantallas.config.ts')
    const py = leer('scripts/listo.py')
    const yml = leer('.github/workflows/pantallas.yml')
    // Premisa: se ha leído la carpeta de los tests (si la forma cambia, el regex no casa y esto lo dice).
    const testDir = /testDir: '\.\/([^']+)'/.exec(config)?.[1]
    expect(testDir).toBe('e2e/pantallas')
    expect(cadenas(/^GLOBS_PANTALLAS = \[([^\]]*)\]/m.exec(py)?.[1] ?? '')).toEqual([
      `${testDir}/**/*.spec.ts`,
    ])
    expect(config).toMatch(/\['json', \{ outputFile: 'pantallas-informe\.json' \}\]/)
    expect(yml).toMatch(/name: pantallas-informe\n\s+path: \|\n\s+pantallas-informe\.json/)
    expect(py).toContain("'artefacto': 'pantallas-informe'")
    expect(py).toContain("'fichero': 'pantallas-informe.json'")
  })

  it('App móvil: el informe de jest y su glob son los que listo.py lee', () => {
    // Decisión del 2026-12-27: el check de la app, declarado en listo.py desde su primer commit.
    const jest = leer('apps/mobile/jest.config.js')
    const paquete = JSON.parse(leer('apps/mobile/package.json')) as {
      scripts: Record<string, string>
    }
    const py = leer('scripts/listo.py')
    const yml = leer('.github/workflows/app-movil.yml')
    // Premisa: se ha leído el testMatch de la app (si la forma cambia, el regex no casa y esto lo dice).
    const testMatch = cadenas(/testMatch: \[([^\]]*)\]/.exec(jest)?.[1] ?? '')
    expect(testMatch).toEqual(['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'])
    expect(cadenas(/^GLOBS_APP = \[([^\]]*)\]/m.exec(py)?.[1] ?? '')).toEqual(
      testMatch.map((g) => g.replace('<rootDir>', 'apps/mobile'))
    )
    expect(paquete.scripts['test:ci']).toBe('jest --ci --json --outputFile=app-movil-tests.json')
    expect(yml).toMatch(/run: npm run test:ci/)
    expect(yml).toMatch(/name: app-movil-tests\n\s+path: apps\/mobile\/app-movil-tests\.json/)
    expect(py).toContain("'App móvil': {'artefacto': 'app-movil-tests', 'proyecto': 'app-movil'}")
  })

  it('cada job de los workflows de pull_request está clasificado', () => {
    const r = listo('--censo')
    expect(r.stdout, r.stderr).toMatch(/censo: \d+ checks, 0 sin clasificar/)
    expect(r.status).toBe(0)
  })

  it('lo declarado «sin tests» no arranca vitest ni playwright', () => {
    // Decisión del 2026-12-19: el #586 se juzgó con un verificador que él mismo había cambiado y declaró «sin
    // tests» un check que corría Playwright. `--sin-tests` busca el job de cada nombre de CHECKS_SIN_TESTS y mira sus
    // pasos (directamente, por un script de npm o por un guion del repo); un nombre sin job también es rojo.
    const r = listo('--sin-tests')
    // Premisa: se miraron los declarados, cada uno en su job (si no, el «0 problemas» no diría nada).
    expect(r.stdout, r.stderr).toMatch(/sin tests: (\d+) de \1 declarados mirados/)
    expect(r.stdout).toMatch(/sin tests: [1-9]\d* de/)
    expect(r.stdout).toContain(', 0 problemas')
    expect(r.status).toBe(0)
  })

  it('el autotest de listo.py está en verde, con su control de los 0 tests', () => {
    const r = listo('--autotest')
    expect(r.stdout, r.stderr).toContain(
      '✓ EL CONTROL: shard verde con 0 tests → NO LISTO, nombrándolo'
    )
    expect(r.stdout).toContain('✓ Playwright: verde con 0 tests → NO LISTO')
    expect(r.stdout).toContain('autotest: todo en verde')
    expect(r.status).toBe(0)
  })
})
