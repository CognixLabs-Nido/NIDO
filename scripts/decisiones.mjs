#!/usr/bin/env node
// Las decisiones del censo C, por fecha, para leerlas como lista (docs/specs/fallos-leidos-c/README.md).
// No hay índice commiteado a propósito: sería el siguiente fichero que todos los PRs tocan.
// Primero las del fichero congelado (hasta el 2026-11-28), después una por fichero de decisiones/.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CONGELADO = path.join(RAIZ, 'docs/specs/fallos-leidos-c.md')
const CARPETA = path.join(RAIZ, 'docs/specs/fallos-leidos-c/decisiones')

const congeladas = readFileSync(CONGELADO, 'utf8')
  .split('\n')
  .filter((l) => /^### \d{4}-\d{2}-\d{2}/.test(l))
  .map((l) => l.slice(4))
process.stdout.write(`docs/specs/fallos-leidos-c.md (congelado): ${congeladas.length}` + '\n')
for (const t of congeladas) process.stdout.write(`  ${t}` + '\n')

const ficheros = readdirSync(CARPETA)
  .filter((f) => f.endsWith('.md'))
  .sort()
process.stdout.write(`docs/specs/fallos-leidos-c/decisiones/: ${ficheros.length}` + '\n')
for (const f of ficheros) {
  const titulo = readFileSync(path.join(CARPETA, f), 'utf8').split('\n')[0].replace(/^# /, '')
  process.stdout.write(`  ${titulo}  (${f})` + '\n')
}
