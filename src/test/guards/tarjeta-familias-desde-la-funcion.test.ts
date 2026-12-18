import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * Quién ve la tarjeta Familias del aula lo decide `puedeVerFamiliasDelAula`, medida contra la base en
 * `aula-tarjetas.rls.test.ts`. Ese test no ve la página: si la página le pasa a `tarjetasDelAula` un `true`, u otra
 * condición escrita a mano, la función sigue verde y la tarjeta se enseña a quien no debe (la M1b del #582).
 *
 * Este guard lee la página por su estructura (AST de TypeScript), no por texto: el segundo argumento de
 * `tarjetasDelAula` tiene que ser una `const` cuyo valor es, sin nada alrededor, `await puedeVerFamiliasDelAula(...)`.
 * Y la página no construye a mano ninguna ruta `/familias`.
 */

const PAGINA = 'src/app/[locale]/teacher/aula/[id]/page.tsx'

const fuente = ts.createSourceFile(
  PAGINA,
  readFileSync(join(process.cwd(), PAGINA), 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX
)

function nodos(raiz: ts.Node): ts.Node[] {
  const todos: ts.Node[] = []
  const visitar = (n: ts.Node) => {
    todos.push(n)
    ts.forEachChild(n, visitar)
  }
  visitar(raiz)
  return todos
}

const TODOS = nodos(fuente)

function llamadasA(nombre: string): ts.CallExpression[] {
  return TODOS.filter(
    (n): n is ts.CallExpression =>
      ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === nombre
  )
}

function sinParentesis(e: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(e) ? sinParentesis(e.expression) : e
}

/** `null` si el argumento es una const que vale `await puedeVerFamiliasDelAula(...)` sin nada alrededor; si no, el motivo. */
function motivoSiNoVieneDeLaFuncion(arg: ts.Expression): string | null {
  const a = sinParentesis(arg)
  if (!ts.isIdentifier(a)) return `el argumento es «${a.getText()}», no una variable`
  const declaraciones = TODOS.filter(
    (n): n is ts.VariableDeclaration =>
      ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === a.text
  )
  if (declaraciones.length !== 1) return `«${a.text}» se declara ${declaraciones.length} veces`
  const [decl] = declaraciones
  if (!(ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const)) return `«${a.text}» no es const`
  const init = decl.initializer ? sinParentesis(decl.initializer) : undefined
  if (!init || !ts.isAwaitExpression(init))
    return `«${a.text}» = «${init?.getText() ?? ''}», no un await`
  const llamada = sinParentesis(init.expression)
  if (
    !ts.isCallExpression(llamada) ||
    !ts.isIdentifier(llamada.expression) ||
    llamada.expression.text !== 'puedeVerFamiliasDelAula'
  )
    return `«${a.text}» = «${init.getText()}», no await puedeVerFamiliasDelAula(...)`
  return null
}

describe('La tarjeta Familias: la página pregunta a puedeVerFamiliasDelAula, no lo escribe a mano', () => {
  it('premisa: la página llama a tarjetasDelAula una vez, con dos argumentos', () => {
    const llamadas = llamadasA('tarjetasDelAula')
    expect(llamadas).toHaveLength(1)
    expect(llamadas[0].arguments).toHaveLength(2)
  })

  it('el segundo argumento es una const que vale await puedeVerFamiliasDelAula(...), sin nada alrededor', () => {
    const [llamada] = llamadasA('tarjetasDelAula')
    expect(motivoSiNoVieneDeLaFuncion(llamada.arguments[1])).toBeNull()
  })

  it('ningún literal de la página construye una ruta /familias', () => {
    const literales = TODOS.filter(
      (n) => ts.isStringLiteralLike(n) || ts.isTemplateExpression(n) || ts.isJsxText(n)
    ).map((n) => n.getText())
    expect(literales.length).toBeGreaterThan(0)
    expect(literales.filter((t) => /\/familias\b/.test(t))).toEqual([])
  })
})
