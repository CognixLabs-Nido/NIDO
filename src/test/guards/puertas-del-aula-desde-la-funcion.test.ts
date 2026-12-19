import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { TOPE_DEL_ARBOL } from './tope-del-arbol'

/**
 * Quién entra en las páginas del aula lo decide `rolDelPersonalDelAula` (decisión del 2026-12-18: «sin rol en el
 * centro, la página no se sirve», y las puertas de Servicios, Autorizaciones y Familias, «la decisión en una función
 * medida, no en la página»; y Asistencia y Fotos, «una pantalla con cuatro puertas de seis no está cerrada»; y la
 * Agenda, Comedor y Siesta, «las ocho con la misma puerta», decisión del 2026-12-19). La función la miden su test unitario y `aula-sin-rol-en-el-centro.rls.test.ts`; ninguno
 * de los dos ve la página. Si la página escribe a mano otra condición, o deja de llamar a la función, o la llama y no
 * la usa para no servirse, la función sigue verde y la página se sirve a quien no debe.
 *
 * Este guard lee cada página por su estructura (AST de TypeScript), no por texto:
 * - una sola `const` vale, sin nada alrededor, `rolDelPersonalDelAula(await contextoEnCentro(...))`;
 * - la sentencia SIGUIENTE, en el cuerpo de la página, es `if (!<esa const>) redirect(...)`, sin `else`: nada se lee
 *   entre la decisión y la puerta;
 * - `contextoEnCentro` no se llama en ningún otro sitio de la página: no hay otro rol sacado a mano.
 * Y en Familias, el enlace a la ficha del niño sale de `fichaDelNinoDesdeElAula(<esa const>)`, sin la ruta escrita.
 */

const PAGINAS = {
  aula: 'src/app/[locale]/teacher/aula/[id]/page.tsx',
  agenda: 'src/app/[locale]/teacher/aula/[id]/agenda/page.tsx',
  servicios: 'src/app/[locale]/teacher/aula/[id]/servicios/page.tsx',
  autorizaciones: 'src/app/[locale]/teacher/aula/[id]/autorizaciones/page.tsx',
  familias: 'src/app/[locale]/teacher/aula/[id]/familias/page.tsx',
  asistencia: 'src/app/[locale]/teacher/aula/[id]/asistencia/page.tsx',
  fotos: 'src/app/[locale]/teacher/aula/[id]/fotos/page.tsx',
  comedor: 'src/app/[locale]/teacher/aula/[id]/comedor/page.tsx',
  siesta: 'src/app/[locale]/teacher/aula/[id]/siesta/page.tsx',
} as const

/**
 * Las páginas de la carpeta del aula que NO pasan por la función, cada una con su motivo. Ninguna desde el 2026-12-18:
 * la de Comida, que tenía su puerta escrita a mano, se fue con la decisión 7, y sus pantallas de hoy, Comedor y
 * Siesta (2026-12-19), entran por la función. Si vuelve a haber una, va aquí con su motivo.
 */
const FUERA = {} as const satisfies Record<string, string>

function leer(ruta: string) {
  const fuente = ts.createSourceFile(
    ruta,
    readFileSync(join(process.cwd(), ruta), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
  const todos: ts.Node[] = []
  const visitar = (n: ts.Node) => {
    todos.push(n)
    ts.forEachChild(n, visitar)
  }
  visitar(fuente)
  const llamadasA = (nombre: string) =>
    todos.filter(
      (n): n is ts.CallExpression =>
        ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === nombre
    )
  return { fuente, todos, llamadasA }
}

const sinParentesis = (e: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(e) ? sinParentesis(e.expression) : e

/** La `const` cuyo valor es exactamente `llamada`, o el motivo de que no lo sea. */
function constQueVale(llamada: ts.CallExpression): ts.VariableDeclaration | string {
  let p: ts.Node = llamada.parent
  while (ts.isParenthesizedExpression(p)) p = p.parent
  if (!ts.isVariableDeclaration(p) || !p.initializer || sinParentesis(p.initializer) !== llamada)
    return `«${llamada.getText()}» no es el valor entero de una variable: está en «${p.getText()}»`
  if (!ts.isIdentifier(p.name)) return `«${p.getText()}» no declara un nombre`
  if (!(ts.getCombinedNodeFlags(p) & ts.NodeFlags.Const)) return `«${p.name.text}» no es const`
  return p
}

/** `null` si la página decide quién entra con la función y no se sirve sin ella; si no, el motivo. */
function motivoPuerta(ruta: string): string | null {
  const { llamadasA } = leer(ruta)
  const llamadas = llamadasA('rolDelPersonalDelAula')
  if (llamadas.length !== 1) return `rolDelPersonalDelAula se llama ${llamadas.length} veces`
  const [llamada] = llamadas
  const arg = llamada.arguments.length === 1 ? sinParentesis(llamada.arguments[0]) : undefined
  if (
    !arg ||
    !ts.isAwaitExpression(arg) ||
    !ts.isCallExpression(sinParentesis(arg.expression)) ||
    (sinParentesis(arg.expression) as ts.CallExpression).expression.getText() !== 'contextoEnCentro'
  )
    return `el argumento es «${llamada.arguments.map((a) => a.getText()).join(', ')}», no await contextoEnCentro(...)`
  const ctx = llamadasA('contextoEnCentro')
  if (ctx.length !== 1)
    return `contextoEnCentro se llama ${ctx.length} veces: hay otro rol sacado a mano`

  const decl = constQueVale(llamada)
  if (typeof decl === 'string') return decl
  const nombre = (decl.name as ts.Identifier).text
  const sentencia = decl.parent.parent
  if (!ts.isVariableStatement(sentencia) || !ts.isBlock(sentencia.parent))
    return `«${nombre}» no se declara en un bloque`
  const cuerpo = sentencia.parent
  if (!ts.isFunctionDeclaration(cuerpo.parent))
    return `«${nombre}» no se declara en el cuerpo de la página`
  const siguiente = cuerpo.statements[cuerpo.statements.indexOf(sentencia) + 1]
  if (!siguiente || !ts.isIfStatement(siguiente))
    return `lo siguiente a «${nombre}» es «${siguiente?.getText() ?? 'nada'}», no la puerta`
  const cond = sinParentesis(siguiente.expression)
  if (
    !ts.isPrefixUnaryExpression(cond) ||
    cond.operator !== ts.SyntaxKind.ExclamationToken ||
    !ts.isIdentifier(sinParentesis(cond.operand)) ||
    (sinParentesis(cond.operand) as ts.Identifier).text !== nombre
  )
    return `la puerta pregunta «${cond.getText()}», no «!${nombre}»`
  if (siguiente.elseStatement) return 'la puerta tiene else'
  let entonces: ts.Statement = siguiente.thenStatement
  if (ts.isBlock(entonces)) {
    if (entonces.statements.length !== 1) return 'la puerta hace más que redirigir'
    entonces = entonces.statements[0]
  }
  if (
    !ts.isExpressionStatement(entonces) ||
    !ts.isCallExpression(entonces.expression) ||
    entonces.expression.expression.getText() !== 'redirect'
  )
    return `la puerta hace «${entonces.getText()}», no redirect(...)`
  return null
}

describe('Las puertas de las páginas del aula: las decide rolDelPersonalDelAula, no la página', () => {
  it(
    'cada página de la carpeta del aula está en el guard o fuera con su motivo: 9 dentro, 0 fuera',
    { timeout: TOPE_DEL_ARBOL },
    () => {
      const raiz = 'src/app/[locale]/teacher/aula/[id]'
      const encontradas = readdirSync(join(process.cwd(), raiz), { recursive: true })
        .map(String)
        .filter((f) => f === 'page.tsx' || f.endsWith('/page.tsx'))
        .map((f) => `${raiz}/${f}`)
        .sort()
      const declaradas = [...Object.values(PAGINAS), ...Object.values(FUERA)].sort()
      expect(encontradas).toEqual(declaradas)
      expect([Object.keys(PAGINAS).length, Object.keys(FUERA).length]).toEqual([9, 0])
    }
  )

  it('premisa: las nueve páginas existen, se leen y nombran la función', () => {
    for (const [n, ruta] of Object.entries(PAGINAS)) {
      const { todos } = leer(ruta)
      expect(todos.length, n).toBeGreaterThan(50)
      expect(
        todos.some((t) => ts.isIdentifier(t) && t.text === 'rolDelPersonalDelAula'),
        n
      ).toBe(true)
    }
  })

  for (const [n, ruta] of Object.entries(PAGINAS))
    it(`${n}: const = rolDelPersonalDelAula(await contextoEnCentro(...)) y, justo después, if (!const) redirect(...)`, () => {
      expect(motivoPuerta(ruta)).toBeNull()
    })

  it('Familias: el enlace a la ficha sale de fichaDelNinoDesdeElAula(rol de la puerta), sin la ruta escrita', () => {
    const { todos, llamadasA } = leer(PAGINAS.familias)
    const puerta = constQueVale(llamadasA('rolDelPersonalDelAula')[0])
    expect(typeof puerta).not.toBe('string')
    const rol = ((puerta as ts.VariableDeclaration).name as ts.Identifier).text

    const llamadas = llamadasA('fichaDelNinoDesdeElAula')
    expect(llamadas).toHaveLength(1)
    const ficha = constQueVale(llamadas[0])
    expect(typeof ficha === 'string' ? ficha : null).toBeNull()
    expect(llamadas[0].arguments.map((a) => sinParentesis(a).getText())).toEqual([rol])

    // Ancla: la const se usa en una plantilla (el href); y ninguna ruta de ficha está escrita a mano.
    const nombre = ((ficha as ts.VariableDeclaration).name as ts.Identifier).text
    expect(
      todos.some(
        (t) => ts.isTemplateSpan(t) && ts.isIdentifier(t.expression) && t.expression.text === nombre
      )
    ).toBe(true)
    const literales = todos
      .filter((t) => ts.isStringLiteralLike(t) || ts.isTemplateLiteralToken(t) || ts.isJsxText(t))
      .map((t) => t.getText())
    expect(literales.length).toBeGreaterThan(0)
    expect(literales.filter((t) => /(admin|teacher)\/ninos/.test(t))).toEqual([])
  })
})
