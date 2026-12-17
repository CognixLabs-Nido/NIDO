#!/usr/bin/env node
// Guard: ningún doble cast (`as unknown as T`) sobre el resultado de una lectura de la base.
//
// El tipo de una lectura de Supabase sale del `select`: si el `select` pide un embebido que no
// existe (una FK que no hay), el tipo es un `SelectQueryError` y el typecheck se pone rojo en
// quien lo use. `as T` lo sigue viendo (TS2352: los tipos no se solapan); `as unknown as T` lo
// apaga: compila siempre, y el fallo sale en producción. Así se cayó la ficha del niño de la
// profesora (#576: `aula:aulas(nombre)` sobre `matriculas`, que no tiene FK a `aulas`; 400
// PGRST200), con el typecheck en verde. Medido en un fichero de 20 líneas: sin cast, TS2339;
// con `as T`, TS2352; con `as unknown as T`, nada.
//
// Regla: dentro de `src/` (sin tests), un `as unknown as` cuyo operando sale de una lectura es un
// error. Sale de una lectura:
//   - el `data` de `await <cadena con .from(...)>` (no la de Storage) o `await <... .rpc(...)>`,
//     desestructurado (`{ data }`, `{ data: x }`) o como `r.data`;
//   - lo mismo con la cadena guardada antes en una variable (`let q = s.from(..).select(..)`,
//     luego `await q`), y en los elementos de `await Promise.all([...])`;
//   - lo que cuelga de eso (`data.x`, `data?.[0]`, `data ?? []`, `data!`), los parámetros de un
//     callback de `map`/`flatMap`/`filter`/`forEach`/`find`/`some`/`every`/`reduce` sobre ello, y
//     la variable de un `for … of` sobre ello.
// Si es legítimo, lleva justo encima `// doble-cast: <motivo>` (en su sentencia o en su elemento
// de array). Una marca sobre un doble cast que no es de una lectura es un error: el motivo ya no
// es verdad.
//
// Lo que este guard NO ve (por eso el test cuenta también los `as unknown as` que no clasifica
// como lectura, con su número exacto): una lectura que llega por un parámetro de otra función o
// por una forma que no está en la lista de arriba. Un `as unknown as` nuevo en cualquier sitio
// mueve ese número y obliga a mirarlo. Tampoco ve un cast simple desde `unknown` (`r.data` tipado
// `unknown` en una interfaz, luego `as T`): eso es otra forma de apagar el tipo, fuera de esta regla.
// Uso: `node scripts/check-doble-cast-lecturas.mjs` (sale con 1 si hay algo).

import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'

const MARCA = /\/\/\s*doble-cast:\s*(\S.{9,})/
const CALLBACKS = new Set([
  'map',
  'flatMap',
  'filter',
  'forEach',
  'find',
  'some',
  'every',
  'reduce',
])

function ficheros(dir, raiz) {
  const res = []
  for (const nombre of readdirSync(dir)) {
    const abs = path.join(dir, nombre)
    const rel = path.relative(raiz, abs).split(path.sep).join('/')
    if (statSync(abs).isDirectory()) {
      if (nombre === '__tests__' || nombre === 'node_modules' || rel === 'src/test') continue
      res.push(...ficheros(abs, raiz))
    } else if (/\.(ts|tsx)$/.test(nombre) && !/\.(test|d)\.(ts|tsx)$/.test(nombre)) {
      res.push(rel)
    }
  }
  return res
}

/** Quita `await`, paréntesis y `!`. */
function desnudo(e) {
  while (
    e &&
    (ts.isAwaitExpression(e) || ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e))
  ) {
    e = e.expression
  }
  return e
}

/** ¿Esta cadena llama a `.from(...)` (no de Storage) o a `.rpc(...)`? Devuelve cuál, o null. */
function origenDeCadena(e) {
  let n = desnudo(e)
  while (n) {
    if (ts.isCallExpression(n)) {
      const callee = n.expression
      if (ts.isPropertyAccessExpression(callee) || ts.isPropertyAccessChain?.(callee)) {
        const nombre = callee.name.text
        if (nombre === 'rpc') return 'rpc'
        if (nombre === 'from') {
          const receptor = callee.expression
          const esStorage =
            ts.isPropertyAccessExpression(receptor) && receptor.name.text === 'storage'
          // `Array.from`, `Buffer.from`, `Object.fromEntries`…: un identificador con mayúscula.
          const esGlobal = ts.isIdentifier(receptor) && /^[A-Z]/.test(receptor.text)
          if (!esStorage && !esGlobal && n.arguments.length > 0) return 'from'
        }
        n = callee.expression
        continue
      }
      n = callee
      continue
    }
    if (ts.isPropertyAccessExpression(n)) {
      n = n.expression
      continue
    }
    if (ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n) || ts.isAwaitExpression(n)) {
      n = n.expression
      continue
    }
    return null
  }
  return null
}

/** Las marcas `doble-cast` encima del cast: en su elemento de array o en su sentencia. */
function marcaDe(nodo, texto) {
  let n = nodo
  while (n.parent) {
    const p = n.parent
    const tope = ts.isArrayLiteralExpression(p) || ts.isBlock(p) || ts.isSourceFile(p)
    if (tope) {
      const comentarios = (ts.getLeadingCommentRanges(texto, n.getFullStart()) ?? [])
        .map((c) => texto.slice(c.pos, c.end))
        .join('\n')
      const desde = comentarios.search(MARCA)
      if (desde < 0) return null
      return comentarios
        .slice(desde)
        .split('\n')
        .map((l) => l.replace(/^\s*\/\/\s*/, ''))
        .join(' ')
        .replace(/^doble-cast:\s*/, '')
        .trim()
    }
    n = p
  }
  return null
}

/**
 * Revisa el árbol `src/` bajo `raiz`. Devuelve los problemas, el recuento (se imprime siempre,
 * también cuando pasa), las marcas y los demás dobles casts (los que no son de una lectura).
 *
 * @param {string} raiz
 */
export function revisar(raiz) {
  const problemas = []
  const recuento = { ficherosRevisados: 0, lecturas: 0, dobles: 0, marcadas: 0, otros: 0 }
  const marcas = []
  const otros = []

  for (const rel of ficheros(path.join(raiz, 'src'), raiz)) {
    recuento.ficherosRevisados++
    const texto = readFileSync(path.join(raiz, rel), 'utf8')
    const sf = ts.createSourceFile(rel, texto, ts.ScriptTarget.Latest, true)
    const lineaDe = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1

    // 1. Las cadenas guardadas en una variable sin `await` (`let q = s.from(..).select(..)`).
    const cadenas = new Map()
    const verCadenas = (n) => {
      if (
        ts.isVariableDeclaration(n) &&
        ts.isIdentifier(n.name) &&
        n.initializer &&
        !ts.isAwaitExpression(n.initializer)
      ) {
        const o = origenDeCadena(n.initializer)
        if (o) cadenas.set(n.name.text, o)
      }
      ts.forEachChild(n, verCadenas)
    }
    verCadenas(sf)

    /** De dónde sale lo que se espera: una cadena escrita ahí o una variable de cadena. */
    const origenDeEspera = (e) => {
      const d = desnudo(e)
      if (d && ts.isIdentifier(d) && cadenas.has(d.text)) return cadenas.get(d.text)
      return origenDeCadena(e)
    }

    // 2. Los nombres que llevan el resultado. `x` es el `data` mismo; `x.data`, un resultado entero.
    // Por fichero (no por ámbito): un nombre repetido en otra función también cuenta. Conservador:
    // un falso positivo se pone rojo y se mira; uno que se escape, no.
    const tintados = new Map()
    const atarResultado = (nombre, o) => {
      if (ts.isIdentifier(nombre)) {
        tintados.set(`${nombre.text}.data`, o)
        recuento.lecturas++
      } else if (ts.isObjectBindingPattern(nombre)) {
        for (const el of nombre.elements) {
          const prop = el.propertyName ? el.propertyName.getText(sf) : el.name.getText(sf)
          if (prop === 'data' && ts.isIdentifier(el.name)) {
            tintados.set(el.name.text, o)
            recuento.lecturas++
          }
        }
      }
    }
    const verResultados = (n) => {
      if (ts.isVariableDeclaration(n) && n.initializer && ts.isAwaitExpression(n.initializer)) {
        const espera = desnudo(n.initializer)
        const esPromiseAll =
          ts.isCallExpression(espera) &&
          ts.isPropertyAccessExpression(espera.expression) &&
          espera.expression.getText(sf) === 'Promise.all'
        if (esPromiseAll && ts.isArrayBindingPattern(n.name)) {
          const lista = espera.arguments[0]
          const elementos = lista && ts.isArrayLiteralExpression(lista) ? lista.elements : []
          n.name.elements.forEach((el, i) => {
            if (!ts.isBindingElement(el) || !elementos[i]) return
            const o = origenDeEspera(elementos[i])
            if (o) atarResultado(el.name, o)
          })
        } else {
          const o = origenDeEspera(n.initializer)
          if (o) atarResultado(n.name, o)
        }
      }
      ts.forEachChild(n, verResultados)
    }
    verResultados(sf)

    /** ¿Esta expresión cuelga de algo tintado? Devuelve su origen, o null. */
    const raizDe = (e) => {
      for (;;) {
        if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression
        else if (
          ts.isBinaryExpression(e) &&
          (e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
            e.operatorToken.kind === ts.SyntaxKind.BarBarToken)
        )
          e = e.left
        else if (ts.isAsExpression(e) || ts.isSatisfiesExpression?.(e)) e = e.expression
        else break
      }
      const t = e
        .getText(sf)
        .replace(/\s+/g, '')
        .replace(/\?\./g, '.')
        .replace(/!(?=[.[])/g, '')
      for (const [k, o] of tintados) {
        if (t === k || t.startsWith(`${k}.`) || t.startsWith(`${k}[`)) return o
      }
      return null
    }

    // 3. Lo que hereda: parámetros de callbacks y variables de `for … of`. Tres pasadas para las
    // cadenas (`data.filter(..).map((r) => ..)`, y un callback dentro de otro).
    const verHerencia = (n) => {
      if (ts.isForOfStatement(n) && ts.isVariableDeclarationList(n.initializer)) {
        const o = raizDe(n.expression)
        if (o) {
          for (const v of n.initializer.declarations) {
            if (ts.isIdentifier(v.name)) tintados.set(v.name.text, o)
          }
        }
      }
      if (
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        CALLBACKS.has(n.expression.name.text)
      ) {
        const o = raizDe(n.expression.expression)
        if (o) {
          for (const a of n.arguments) {
            if (!ts.isArrowFunction(a) && !ts.isFunctionExpression(a)) continue
            for (const p of a.parameters) if (ts.isIdentifier(p.name)) tintados.set(p.name.text, o)
          }
        }
      }
      ts.forEachChild(n, verHerencia)
    }
    for (let i = 0; i < 3; i++) verHerencia(sf)

    // 4. Los dobles casts.
    const verCasts = (n) => {
      if (
        ts.isAsExpression(n) &&
        ts.isAsExpression(n.expression) &&
        n.expression.type.kind === ts.SyntaxKind.UnknownKeyword
      ) {
        recuento.dobles++
        const donde = `${rel}:${lineaDe(n)}`
        const tipo = n.type.getText(sf).replace(/\s+/g, ' ')
        const o = raizDe(n.expression.expression)
        const marca = marcaDe(n, texto)
        if (o && marca) {
          recuento.marcadas++
          marcas.push({ donde, origen: o, motivo: marca })
        } else if (o) {
          problemas.push(
            `${donde}: doble cast (as unknown as ${tipo}) sobre el resultado de un .${o}(): apaga ` +
              'al typecheck. Si el select o un embebido se rompen, el tipo de la lectura lo dice ' +
              'y este cast lo esconde (#576: la ficha del niño se caía con el typecheck en verde). ' +
              'Quita el cast y deja que el tipo salga de la consulta; si es legítimo, ponle encima ' +
              '`// doble-cast: <motivo>`.'
          )
        } else {
          recuento.otros++
          otros.push(donde)
          if (marca) {
            problemas.push(
              `${donde}: marca doble-cast sobre un cast que no es de una lectura: el motivo ya no ` +
                'es verdad; quita la marca.'
            )
          }
        }
      }
      ts.forEachChild(n, verCasts)
    }
    verCasts(sf)
  }
  return { problemas, recuento, marcas, otros }
}

const esCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (esCli) {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const { problemas, recuento, marcas, otros } = revisar(raiz)
  // Los dos ceros: «0 problemas» solo vale si ha visto ficheros, lecturas y dobles casts.
  if (recuento.ficherosRevisados === 0 || recuento.lecturas === 0 || recuento.dobles === 0) {
    problemas.push(
      `el guard no ha medido nada: ${recuento.ficherosRevisados} ficheros, ${recuento.lecturas} ` +
        `lecturas, ${recuento.dobles} dobles casts.`
    )
  }
  const linea =
    `check-doble-cast-lecturas: ${recuento.ficherosRevisados} ficheros, ${recuento.lecturas} ` +
    `resultados de lectura seguidos, ${recuento.dobles} \`as unknown as\`: ` +
    `${recuento.marcadas} sobre lectura con su motivo, ${recuento.otros} que no son de una ` +
    `lectura; ${problemas.length} problemas.`
  process.stdout.write(`${linea}\n`)
  for (const m of marcas)
    process.stdout.write(`  doble-cast ${m.donde} (.${m.origen}): ${m.motivo}\n`)
  for (const o of otros) process.stdout.write(`  otro ${o}\n`)
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Guard doble cast sobre lecturas\n\n${linea}\n\n` +
        (problemas.length > 0 ? problemas.map((p) => `- ✗ ${p}`).join('\n') + '\n' : '')
    )
  }
  for (const p of problemas) console.error(`  ✗ ${p}`)
  process.exit(problemas.length > 0 ? 1 : 0)
}
