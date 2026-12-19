// El recuento de las medidas de pantalla (pantallas.yml), dentro del job: que se ponga rojo. `listo.py` lee además
// el mismo informe del artefacto (decisión del 2026-12-19) con la vara de los demás checks. Este falla si el informe
// no está, si algún test no pasó o se saltó, si no corrió ninguno, o si algún spec de e2e/pantallas/ no aparece con
// al menos un test pasado. Uso: node scripts/ci/recuento-pantallas.mjs <informe.json>
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const informe = process.argv[2]
if (!informe) {
  console.error('uso: recuento-pantallas.mjs <informe.json>')
  process.exit(2)
}
const r = JSON.parse(readFileSync(informe, 'utf8'))
const estados = new Map()
const recorrer = (suite) => {
  for (const spec of suite.specs ?? []) {
    const fichero = path.basename(spec.file ?? suite.file ?? '?')
    for (const t of spec.tests ?? []) {
      const ultimo = (t.results ?? []).at(-1)?.status ?? 'sin_correr'
      if (!estados.has(fichero)) estados.set(fichero, [])
      estados.get(fichero).push(`${spec.title}: ${ultimo}`)
    }
  }
  for (const s of suite.suites ?? []) recorrer(s)
}
for (const s of r.suites ?? []) recorrer(s)

const esperados = readdirSync('e2e/pantallas')
  .filter((f) => f.endsWith('.spec.ts'))
  .sort()
const { expected = 0, unexpected = 0, flaky = 0, skipped = 0 } = r.stats ?? {}
const errores = []
if (expected <= 0) errores.push(`no pasó ningún test (expected=${expected})`)
if (unexpected || flaky || skipped)
  errores.push(`no pasados: ${unexpected} fallidos, ${flaky} inestables, ${skipped} saltados`)
for (const f of esperados) {
  const lista = estados.get(f) ?? []
  console.log(`${f}: ${lista.length} tests`)
  for (const l of lista) console.log(`  ${l}`)
  if (!lista.some((l) => l.endsWith(': passed'))) errores.push(`${f}: ningún test pasado`)
}
for (const f of estados.keys())
  if (!esperados.includes(f)) errores.push(`${f}: en el informe y no en e2e/pantallas/`)
console.log(
  `TOTAL: ${esperados.length} specs, ${expected} pasados, ${unexpected} fallidos, ${skipped} saltados`
)
if (errores.length) {
  console.error('FALLO:\n- ' + errores.join('\n- '))
  process.exit(1)
}
