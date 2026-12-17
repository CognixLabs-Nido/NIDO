#!/usr/bin/env node
// Guard: ningún `apellidos` se interpola, se concatena ni se le llama un método sin mirar el NULL.
//
// `ninos.apellidos` (y `lista_espera.apellidos_nino`) es una columna generada de los dos apellidos,
// NULL cuando no hay primer apellido (20270112120000). Un tipo escrito a mano `apellidos: string` lo
// esconde, y aunque el tipo sea honesto (`string | null`), una plantilla lo compila igual:
// `${n.nombre} ${n.apellidos}` imprime «Ana null», y `n.apellidos.charAt(0)` lanza. Así salió
// «Nombre null» en el PDF del informe (#577). En JSX (`{n.apellidos}`) un NULL no pinta nada: eso no
// lo mira este guard.
//
// Regla: dentro de `src/` (sin tests ni `src/types/database.ts`), una expresión `apellidos`,
// `nino_apellidos` o `apellidos_nino` (propiedad o variable) es un error si
//   - es un hueco de una plantilla (`${x.apellidos}`),
//   - es un operando de `+`,
//   - o se le accede con `.` (`x.apellidos.charAt(0)`, `.localeCompare`, `.trim()`; con `?.` no),
// salvo que esté dentro de la rama verdadera de un `x.apellidos ? … : …` o a la derecha de un
// `x.apellidos && …` sobre la misma expresión. Lo de siempre es `nombreCompleto(n)` o `iniciales(n)`
// (`src/shared/lib/nombre-completo.ts`), o `x.apellidos ?? ''`. Si un valor no puede ser NULL de
// verdad (un campo de formulario, un texto validado), `// apellidos-no-null: <motivo>` justo encima
// de su sentencia.
//
// Lo que NO ve: el valor con otro nombre (`const { apellidos: ap } = n`, luego `${ap}`), ni otra
// columna anulable con nombre (cada una es su propio caso). El recuento de usos se imprime siempre.
// Uso: `node scripts/check-apellidos-null.mjs` (sale con 1 si hay algo).

import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'

const NOMBRES = new Set(['apellidos', 'nino_apellidos', 'apellidos_nino'])
const MARCA = /\/\/\s*apellidos-no-null:\s*(\S.{9,})/

function ficheros(dir, raiz) {
  const res = []
  for (const nombre of readdirSync(dir)) {
    const abs = path.join(dir, nombre)
    const rel = path.relative(raiz, abs).split(path.sep).join('/')
    if (statSync(abs).isDirectory()) {
      if (nombre === '__tests__' || nombre === 'node_modules' || rel === 'src/test') continue
      res.push(...ficheros(abs, raiz))
    } else if (
      /\.(ts|tsx)$/.test(nombre) &&
      !/\.(test|d)\.(ts|tsx)$/.test(nombre) &&
      rel !== 'src/types/database.ts'
    ) {
      res.push(rel)
    }
  }
  return res
}

/** ¿Es una expresión que LEE un `apellidos` (no una declaración ni un nombre de propiedad)? */
function esApellidos(n) {
  if (ts.isPropertyAccessExpression(n)) return NOMBRES.has(n.name.text)
  if (ts.isIdentifier(n) && NOMBRES.has(n.text)) {
    const p = n.parent
    if (!p) return false
    if (ts.isPropertyAccessExpression(p) && p.name === n) return false
    if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p)) && p.name === n) return false
    if (ts.isShorthandPropertyAssignment(p)) return false
    if (ts.isBindingElement(p) || ts.isVariableDeclaration(p) || ts.isParameter(p)) return false
    if (ts.isPropertyDeclaration(p) || ts.isJsxAttribute(p)) return false
    return true
  }
  return false
}

/** Sube por paréntesis y `!`. */
function subir(n) {
  let e = n
  while (e.parent && (ts.isParenthesizedExpression(e.parent) || ts.isNonNullExpression(e.parent)))
    e = e.parent
  return e
}

function sinEnvoltorio(e) {
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression
  return e
}

/** ¿Está protegido por un `x ? <aquí> : …` o un `x && <aquí>` sobre la misma expresión? */
function protegido(n, sf) {
  const texto = n.getText(sf)
  let hijo = n
  let p = n.parent
  while (p && !ts.isSourceFile(p) && !ts.isBlock(p)) {
    if (ts.isConditionalExpression(p) && p.whenTrue === hijo) {
      if (sinEnvoltorio(p.condition).getText(sf) === texto) return true
    }
    if (
      ts.isBinaryExpression(p) &&
      p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
      p.right === hijo &&
      sinEnvoltorio(p.left).getText(sf) === texto
    )
      return true
    if (ts.isIfStatement(p) && p.thenStatement === hijo) {
      if (sinEnvoltorio(p.expression).getText(sf) === texto) return true
    }
    hijo = p
    p = p.parent
  }
  return false
}

function marcaDe(nodo, texto) {
  let n = nodo
  while (n.parent) {
    const p = n.parent
    if (
      ts.isBlock(p) ||
      ts.isSourceFile(p) ||
      ts.isArrayLiteralExpression(p) ||
      ts.isObjectLiteralExpression(p)
    ) {
      const comentarios = (ts.getLeadingCommentRanges(texto, n.getFullStart()) ?? [])
        .map((c) => texto.slice(c.pos, c.end))
        .join('\n')
      const m = comentarios.match(MARCA)
      return m ? m[1].trim() : null
    }
    n = p
  }
  return null
}

/**
 * @param {string} raiz
 */
export function revisar(raiz) {
  const problemas = []
  const marcas = []
  const recuento = { ficherosRevisados: 0, usos: 0, peligrosos: 0, protegidos: 0, marcados: 0 }
  for (const rel of ficheros(path.join(raiz, 'src'), raiz)) {
    recuento.ficherosRevisados++
    const texto = readFileSync(path.join(raiz, rel), 'utf8')
    const sf = ts.createSourceFile(
      rel,
      texto,
      ts.ScriptTarget.Latest,
      true,
      rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    )
    const visitar = (n) => {
      if (esApellidos(n)) {
        recuento.usos++
        const e = subir(n)
        const p = e.parent
        let forma = null
        if (p && ts.isTemplateSpan(p) && p.expression === e) forma = 'plantilla'
        else if (p && ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.PlusToken)
          forma = 'suma'
        else if (
          p &&
          (ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) &&
          p.expression === e &&
          !p.questionDotToken
        )
          forma = 'método'
        if (forma) {
          recuento.peligrosos++
          const linea = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
          const donde = `${rel}:${linea}`
          if (protegido(e, sf)) recuento.protegidos++
          else {
            const motivo = marcaDe(e, texto)
            if (motivo) {
              recuento.marcados++
              marcas.push({ donde, motivo })
            } else {
              problemas.push(
                `${donde}: \`${n.getText(sf)}\` en ${forma} sin mirar el NULL. Usa ` +
                  `nombreCompleto(n) / iniciales(n) (src/shared/lib/nombre-completo.ts), ` +
                  `\`?? ''\`, o \`// apellidos-no-null: <motivo>\` si de verdad no puede serlo.`
              )
            }
          }
        }
      }
      ts.forEachChild(n, visitar)
    }
    visitar(sf)
  }
  return { problemas, recuento, marcas }
}

const esCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (esCli) {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const { problemas, recuento, marcas } = revisar(raiz)
  if (recuento.ficherosRevisados === 0 || recuento.usos === 0) {
    problemas.push(
      `el guard no ha medido nada: ${recuento.ficherosRevisados} ficheros, ${recuento.usos} usos.`
    )
  }
  const linea =
    `check-apellidos-null: ${recuento.ficherosRevisados} ficheros, ${recuento.usos} usos de ` +
    `apellidos; ${recuento.peligrosos} en plantilla, suma o método: ${recuento.protegidos} ` +
    `protegidos por su condición, ${recuento.marcados} con su motivo; ${problemas.length} problemas.`
  process.stdout.write(`${linea}\n`)
  for (const m of marcas) process.stdout.write(`  apellidos-no-null ${m.donde}: ${m.motivo}\n`)
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Guard apellidos NULL\n\n${linea}\n\n` +
        (problemas.length > 0 ? problemas.map((p) => `- ✗ ${p}`).join('\n') + '\n' : '')
    )
  }
  for (const p of problemas) process.stderr.write(`✗ ${p}\n`)
  process.exit(problemas.length > 0 ? 1 : 0)
}
