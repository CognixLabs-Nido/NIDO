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
// Si es legítimo, lleva justo encima `// doble-cast: <motivo>` (en su sentencia, en su elemento
// de array o en su propiedad de objeto). Una marca sobre un doble cast que no es de una lectura es un error: el motivo ya no
// es verdad.
//
// Lo que este guard NO ve (por eso el test cuenta también los `as unknown as` que no clasifica
// como lectura, con su número exacto): una lectura que llega por un parámetro de otra función o
// por una forma que no está en la lista de arriba. Un `as unknown as` nuevo en cualquier sitio
// mueve ese número y obliga a mirarlo.
//
// La segunda puerta (decisión del 2026-12-17, «el hecho va al PR siguiente… y las dos puertas se
// cierran»): el mismo doble cast, partido en dos funciones. La lectura entra en un parámetro tipado
// `unknown` (`v: unknown`, o `r: Lectura` con `data: unknown`) y dentro se castea con un `as T`
// simple: el tipo de la consulta se pierde en la frontera y el `as` pone otro a mano. Así leía el
// export (`leido<{ … }>('ninos', r)`, 10 lecturas con su select escrito). Regla: una lectura con su
// tipo —`.from()` con el select escrito (o sin select) y `.rpc()`— no entra en un parámetro así de
// una función que lo castea a un tipo que afirma una forma (no `unknown` ni `Record<string,
// unknown>`, ni sus arrays: esos no afirman nada y obligan a mirar campo a campo), directamente o
// pasándolo a otra que lo hace. Una lectura con el select armado en ejecución (`columnasDe`) no tiene
// tipo que perder: pasa, y se cuenta con su número exacto. Si es legítimo, `// lectura-unknown:
// <motivo>` encima de la llamada. El test cuenta además, exactos, los `as T` que afirman una forma
// sobre un nombre tipado `unknown` en todo `src/` (parsers, errores, formularios): una lectura que
// llegue por una forma que esta regla no sigue (otro alias, un objeto intermedio) mueve ese número.
// Uso: `node scripts/check-doble-cast-lecturas.mjs` (sale con 1 si hay algo).

import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'

const MARCA = /\/\/\s*doble-cast:\s*(\S.{9,})/
const MARCA_UNKNOWN = /\/\/\s*lectura-unknown:\s*(\S.{9,})/
/** Tipos a los que castear un `unknown` no afirma ninguna forma. */
const NO_AFIRMA_TEXTO =
  /^(unknown|const|Record<string,unknown>|unknown\[\]|Array<unknown>|ReadonlyArray<unknown>|Record<string,unknown>\[\]|Array<Record<string,unknown>>)$/
/** …y un objeto cuyos campos son todos `unknown` (`{ adjuntos?: unknown }`): tampoco afirma nada. */
function noAfirma(tipo, sf) {
  if (NO_AFIRMA_TEXTO.test(tipo.getText(sf).replace(/\s+/g, ''))) return true
  return (
    ts.isTypeLiteralNode(tipo) &&
    tipo.members.length > 0 &&
    tipo.members.every(
      (m) => ts.isPropertySignature(m) && m.type && m.type.kind === ts.SyntaxKind.UnknownKeyword
    )
  )
}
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

/** El `select` de la cadena de una lectura: 'escrito' (un literal, o sin select) o 'dinamico'. */
function selectDe(e) {
  let n = desnudo(e)
  while (n) {
    if (ts.isCallExpression(n)) {
      const callee = n.expression
      if (ts.isPropertyAccessExpression(callee)) {
        if (callee.name.text === 'select' && n.arguments[0]) {
          const a = n.arguments[0]
          return ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)
            ? 'escrito'
            : 'dinamico'
        }
        n = callee.expression
        continue
      }
      n = callee
      continue
    }
    if (
      ts.isPropertyAccessExpression(n) ||
      ts.isParenthesizedExpression(n) ||
      ts.isNonNullExpression(n) ||
      ts.isAwaitExpression(n)
    ) {
      n = n.expression
      continue
    }
    break
  }
  return 'escrito'
}

/** Quita paréntesis, `!` y la parte izquierda de `??` / `||`. */
function operando(e) {
  for (;;) {
    if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression
    else if (
      ts.isBinaryExpression(e) &&
      (e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
        e.operatorToken.kind === ts.SyntaxKind.BarBarToken)
    )
      e = e.left
    else return e
  }
}

/** El nombre del que cuelga una expresión (`r` en `r.data?.[0]`). */
function raizDeNombre(e, sf) {
  return e
    .getText(sf)
    .replace(/\?\./g, '.')
    .split(/[.[\s(]/)[0]
}

/**
 * Las funciones que reciben un `unknown` y lo castean a una forma: nombre → índices de esos
 * parámetros. Por nombre, en todo `src/` (una importada se llama igual). Hasta el punto fijo: una
 * que pasa su parámetro a otra de la lista también lo es.
 */
function sumiderosDe(fuentes) {
  const candidatas = []
  for (const { sf } of fuentes) {
    const conDataUnknown = new Set()
    sf.forEachChild((n) => {
      if (
        (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) &&
        /\bdata\??\s*:\s*unknown\b/.test(n.getText(sf))
      )
        conDataUnknown.add(n.name.text)
    })
    const anota = (nombre, params, cuerpo) => {
      const idx = []
      params.forEach((p, i) => {
        if (!p.type || !ts.isIdentifier(p.name)) return
        const t = p.type.getText(sf).trim()
        const esUnknown = (/\bunknown\b/.test(t) && !/=>/.test(t)) || conDataUnknown.has(t)
        if (esUnknown) idx.push([i, p.name.text])
      })
      if (idx.length > 0 && cuerpo) candidatas.push({ nombre, idx, cuerpo, sf })
    }
    const ver = (n) => {
      if (ts.isFunctionDeclaration(n) && n.name) anota(n.name.text, n.parameters, n.body)
      if (
        ts.isVariableDeclaration(n) &&
        ts.isIdentifier(n.name) &&
        n.initializer &&
        (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
      )
        anota(n.name.text, n.initializer.parameters, n.initializer.body)
      ts.forEachChild(n, ver)
    }
    ver(sf)
  }
  const sumideros = new Map()
  for (let cambio = true; cambio; ) {
    cambio = false
    for (const { nombre, idx, cuerpo, sf } of candidatas) {
      for (const [i, param] of idx) {
        if (sumideros.get(nombre)?.has(i)) continue
        let si = false
        const ver = (n) => {
          if (si) return
          if (
            ts.isAsExpression(n) &&
            !ts.isAsExpression(n.expression) &&
            !noAfirma(n.type, sf) &&
            raizDeNombre(operando(n.expression), sf) === param
          )
            si = true
          if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
            const otra = sumideros.get(n.expression.text)
            if (otra)
              n.arguments.forEach((a, j) => {
                if (otra.has(j) && raizDeNombre(operando(a), sf) === param) si = true
              })
          }
          ts.forEachChild(n, ver)
        }
        ver(cuerpo)
        if (si) {
          if (!sumideros.has(nombre)) sumideros.set(nombre, new Set())
          sumideros.get(nombre).add(i)
          cambio = true
        }
      }
    }
  }
  return sumideros
}

/** Las marcas `doble-cast` encima del cast: en su elemento de array o en su sentencia. */
function marcaDe(nodo, texto, marca = MARCA, prefijo = 'doble-cast') {
  let n = nodo
  while (n.parent) {
    const p = n.parent
    const tope =
      ts.isArrayLiteralExpression(p) ||
      ts.isObjectLiteralExpression(p) ||
      ts.isBlock(p) ||
      ts.isSourceFile(p)
    if (tope) {
      const comentarios = (ts.getLeadingCommentRanges(texto, n.getFullStart()) ?? [])
        .map((c) => texto.slice(c.pos, c.end))
        .join('\n')
      const desde = comentarios.search(marca)
      if (desde < 0) return null
      return comentarios
        .slice(desde)
        .split('\n')
        .map((l) => l.replace(/^\s*\/\/\s*/, ''))
        .join(' ')
        .replace(new RegExp(`^${prefijo}:\\s*`), '')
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
  const recuento = {
    ficherosRevisados: 0,
    lecturas: 0,
    dobles: 0,
    marcadas: 0,
    otros: 0,
    // La segunda puerta: lecturas que entran en un `unknown` que se castea.
    dinamicasAUnknown: 0,
    marcadasUnknown: 0,
    afirmanDesdeUnknown: 0,
  }
  const marcas = []
  const otros = []

  const fuentes = ficheros(path.join(raiz, 'src'), raiz).map((rel) => {
    const texto = readFileSync(path.join(raiz, rel), 'utf8')
    return { rel, texto, sf: ts.createSourceFile(rel, texto, ts.ScriptTarget.Latest, true) }
  })
  const sumideros = sumiderosDe(fuentes)

  for (const { rel, texto, sf } of fuentes) {
    recuento.ficherosRevisados++
    const lineaDe = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1

    // 1. Las cadenas guardadas en una variable sin `await` (`let q = s.from(..).select(..)`).
    const cadenas = new Map()
    const cadenaInicial = new Map()
    const verCadenas = (n) => {
      if (
        ts.isVariableDeclaration(n) &&
        ts.isIdentifier(n.name) &&
        n.initializer &&
        !ts.isAwaitExpression(n.initializer)
      ) {
        const o = origenDeCadena(n.initializer)
        if (o) {
          cadenas.set(n.name.text, o)
          cadenaInicial.set(n.name.text, n.initializer)
        }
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
    /** La cadena misma (la escrita ahí, o la que guarda la variable). */
    const cadenaDeEspera = (e) => {
      const d = desnudo(e)
      if (d && ts.isIdentifier(d) && cadenaInicial.has(d.text)) return cadenaInicial.get(d.text)
      return e
    }

    // 2. Los nombres que llevan el resultado. `x` es el `data` mismo; `x.data`, un resultado entero.
    // Por fichero (no por ámbito): un nombre repetido en otra función también cuenta. Conservador:
    // un falso positivo se pone rojo y se mira; uno que se escape, no.
    const tintados = new Map()
    // El select de la lectura de cada nombre (para la segunda puerta): el resultado entero (`r`) y
    // su `data`.
    const selectDeNombre = new Map()
    const atarResultado = (nombre, o, cadena) => {
      const sel = o === 'rpc' ? 'escrito' : selectDe(cadena)
      if (ts.isIdentifier(nombre)) {
        tintados.set(`${nombre.text}.data`, o)
        selectDeNombre.set(nombre.text, sel)
        recuento.lecturas++
      } else if (ts.isObjectBindingPattern(nombre)) {
        for (const el of nombre.elements) {
          const prop = el.propertyName ? el.propertyName.getText(sf) : el.name.getText(sf)
          if (prop === 'data' && ts.isIdentifier(el.name)) {
            tintados.set(el.name.text, o)
            selectDeNombre.set(el.name.text, sel)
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
            if (o) atarResultado(el.name, o, cadenaDeEspera(elementos[i]))
          })
        } else {
          const o = origenDeEspera(n.initializer)
          if (o) atarResultado(n.name, o, cadenaDeEspera(n.initializer))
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

    // 5. La segunda puerta: una lectura con su tipo que entra en un `unknown` que se castea.
    /** La lectura que es este argumento, o null: {origen, select}. */
    const lecturaDe = (arg) => {
      const o = origenDeCadena(arg)
      if (o) return { origen: o, select: o === 'rpc' ? 'escrito' : selectDe(arg) }
      const e = operando(desnudo(arg))
      const nombre = raizDeNombre(e, sf)
      // El parámetro de un `.then((r) => …)` sobre una cadena de lectura, buscado por su ámbito.
      let f = arg.parent
      while (
        f &&
        !(
          ts.isFunctionLike(f) &&
          f.parameters?.some((p) => ts.isIdentifier(p.name) && p.name.text === nombre)
        )
      )
        f = f.parent
      if (f) {
        const llamada = f.parent
        const esThen =
          llamada &&
          ts.isCallExpression(llamada) &&
          ts.isPropertyAccessExpression(llamada.expression) &&
          llamada.expression.name.text === 'then' &&
          llamada.arguments[0] === f
        if (!esThen) return null
        const oo = origenDeEspera(llamada.expression.expression)
        if (!oo) return null
        return {
          origen: oo,
          select:
            oo === 'rpc' ? 'escrito' : selectDe(cadenaDeEspera(llamada.expression.expression)),
        }
      }
      const o2 = raizDe(e)
      if (o2) return { origen: o2, select: selectDeNombre.get(nombre) ?? 'escrito' }
      if (tintados.has(`${nombre}.data`))
        return {
          origen: tintados.get(`${nombre}.data`),
          select: selectDeNombre.get(nombre) ?? 'escrito',
        }
      return null
    }
    const marcasUsadas = new Set()
    const verPuerta = (n) => {
      if (
        ts.isCallExpression(n) &&
        ts.isIdentifier(n.expression) &&
        sumideros.has(n.expression.text)
      ) {
        const funcion = n.expression.text
        const idx = sumideros.get(funcion)
        n.arguments.forEach((a, i) => {
          if (!idx.has(i)) return
          const l = lecturaDe(a)
          if (!l) return
          const donde = `${rel}:${lineaDe(n)}`
          if (l.select === 'dinamico') {
            recuento.dinamicasAUnknown++
            return
          }
          const marca = marcaDe(n, texto, MARCA_UNKNOWN, 'lectura-unknown')
          if (marca) {
            marcasUsadas.add(lineaDe(n))
            recuento.marcadasUnknown++
            marcas.push({ donde, origen: l.origen, motivo: marca, puerta: 'unknown' })
            return
          }
          problemas.push(
            `${donde}: el resultado de un .${l.origen}() entra en \`${funcion}\`, que lo recibe como ` +
              '`unknown` y lo castea con un `as`: es el doble cast partido en dos, y apaga al ' +
              'typecheck igual. Deja que el tipo salga de la consulta (un genérico sobre `data`, no ' +
              '`unknown`); si es legítimo, ponle encima `// lectura-unknown: <motivo>`.'
          )
        })
      }
      ts.forEachChild(n, verPuerta)
    }
    verPuerta(sf)
    // Una marca `lectura-unknown` que no está sobre una lectura que entra en un `unknown`: el
    // motivo ya no es verdad.
    for (const c of texto.matchAll(/\/\/\s*lectura-unknown:/g)) {
      const linea = sf.getLineAndCharacterOfPosition(c.index).line + 1
      const usada = [...marcasUsadas].some((l) => l > linea && l - linea <= 6)
      if (!usada)
        problemas.push(
          `${rel}:${linea}: marca lectura-unknown que no está sobre una lectura que entra en un ` +
            '`unknown` que se castea: el motivo ya no es verdad; quita la marca.'
        )
    }

    // 6. La red de esta puerta: los `as T` que afirman una forma sobre un nombre tipado `unknown`.
    // `x: unknown` (el nombre entero) o `r: Lectura` con `data: unknown` (solo `r.data`).
    const conDataUnknown = new Set()
    sf.forEachChild((n) => {
      if (
        (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) &&
        /\bdata\??\s*:\s*unknown\b/.test(n.getText(sf))
      )
        conDataUnknown.add(n.name.text)
    })
    const tipadosUnknown = new Map()
    const verTipados = (n) => {
      if ((ts.isParameter(n) || ts.isVariableDeclaration(n)) && ts.isIdentifier(n.name) && n.type) {
        const t = n.type.getText(sf).trim()
        if (/\bunknown\b/.test(t) && !/=>/.test(t)) tipadosUnknown.set(n.name.text, 'entero')
        else if (conDataUnknown.has(t)) tipadosUnknown.set(n.name.text, 'data')
      }
      ts.forEachChild(n, verTipados)
    }
    verTipados(sf)
    const verAfirman = (n) => {
      if (ts.isAsExpression(n) && !ts.isAsExpression(n.expression) && !noAfirma(n.type, sf)) {
        const e = operando(n.expression)
        const nombre = raizDeNombre(e, sf)
        const forma = tipadosUnknown.get(nombre)
        const texto = e.getText(sf).replace(/\?\./g, '.')
        if (forma === 'entero' || (forma === 'data' && texto.startsWith(`${nombre}.data`)))
          recuento.afirmanDesdeUnknown++
      }
      ts.forEachChild(n, verAfirman)
    }
    verAfirman(sf)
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
    `lectura; lecturas que entran en un \`unknown\` que se castea: ` +
    `${recuento.dinamicasAUnknown} con el select armado en ejecución, ` +
    `${recuento.marcadasUnknown} con su motivo; ${recuento.afirmanDesdeUnknown} \`as\` que ` +
    `afirman una forma sobre un \`unknown\`; ${problemas.length} problemas.`
  process.stdout.write(`${linea}\n`)
  for (const m of marcas)
    process.stdout.write(
      `  ${m.puerta === 'unknown' ? 'lectura-unknown' : 'doble-cast'} ${m.donde} (.${m.origen}): ${m.motivo}\n`
    )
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
