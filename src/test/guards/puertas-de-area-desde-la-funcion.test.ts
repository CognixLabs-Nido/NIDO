import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { TOPE_DEL_ARBOL } from './tope-del-arbol'

/**
 * Quién entra en cada área lo decide la función de su área (`src/features/centros/contexto/puertas-de-area.ts`;
 * decisión del 2026-12-21, «las 57 pasan a una función por área, como la pantalla del aula»: «el guard que exige que
 * la página la use y no escriba la condición a mano»). Las funciones las mide su test unitario, rol por rol, y
 * `e2e/pantallas/puertas-de-area.spec.ts` con sesión real; ninguno de los dos ve las 31 páginas. Si una página deja de
 * llamar a su función, la llama y no la usa para no servirse, o vuelve a leer el rol del contexto a mano, las
 * funciones siguen verdes y la página se sirve a quien no debe.
 *
 * Este guard lee cada página por su estructura (AST de TypeScript), no por texto:
 * - `requireContextoCentro` se llama una vez, y su resultado es una `const` sin desestructurar;
 * - la función del área se llama una vez, con esa `const` entera de argumento, y su valor es otra `const`;
 * - la sentencia SIGUIENTE es `if (!<esa const>) redirect(...)`, sin `else`;
 * - nadie lee `.rol` del contexto, ni lo desestructura: el rol sale solo de la función.
 * Y en todo `src/app` (salvo la carpeta del aula, que tiene su guard), una página o un layout que lee el rol del
 * contexto tiene que estar aquí, o en FUERA con su motivo.
 *
 * Qué NO cubre: los componentes, los route handlers y las server actions (no son páginas); y una condición de rol
 * escrita sobre el valor que devuelve la función (`rol === 'admin'` para decidir qué se lee o qué se pinta): esas
 * son las de lectura y pantalla de las 57, que tienen su propio guard.
 */

const AULA = 'src/app/[locale]/teacher/aula/[id]/'
const A = 'src/app/[locale]/'

const PAGINAS: Record<string, string> = {
  'admin/autorizaciones/[id]/page.tsx': 'rolDeDireccion',
  'admin/autorizaciones/page.tsx': 'rolDeDireccion',
  'admin/calendario/page.tsx': 'rolDeDireccion',
  'admin/informes/campanas/page.tsx': 'rolDeDireccion',
  'admin/informes/page.tsx': 'rolDeDireccion',
  'admin/layout.tsx': 'rolDeDireccion',
  'admin/menus/[id]/page.tsx': 'rolDeDireccion',
  'admin/menus/page.tsx': 'rolDeDireccion',
  'admin/datos-bloqueados/page.tsx': 'rolDeTitular',
  'admin/datos-bloqueados/retencion/page.tsx': 'rolDeTitular',
  'admin/datos-bloqueados/[tipo]/[id]/page.tsx': 'rolDeTitular',
  'teacher/autorizaciones/[id]/page.tsx': 'rolDelPersonal',
  'teacher/autorizaciones/page.tsx': 'rolDelPersonal',
  'teacher/calendario/page.tsx': 'rolDelPersonal',
  'teacher/informes/[id]/page.tsx': 'rolDelPersonal',
  'teacher/informes/page.tsx': 'rolDelPersonal',
  'teacher/layout.tsx': 'rolDelPersonal',
  'teacher/servicios/page.tsx': 'rolDelPersonal',
  'messages/nuevo-anuncio/page.tsx': 'rolDelPersonal',
  'teacher/familias/page.tsx': 'rolDeLaProfesora',
  'family/autorizaciones/[id]/page.tsx': 'rolDeFamilia',
  'family/autorizaciones/page.tsx': 'rolDeFamilia',
  'family/calendario/page.tsx': 'rolDelAreaFamilia',
  'family/layout.tsx': 'rolDelAreaFamilia',
  'citas/layout.tsx': 'rolDeComunicaciones',
  'citas/page.tsx': 'rolDeComunicaciones',
  'messages/conversacion/[id]/page.tsx': 'rolDeComunicaciones',
  'messages/layout.tsx': 'rolDeComunicaciones',
  'messages/page.tsx': 'rolDeComunicaciones',
  'reminders/layout.tsx': 'rolDeComunicaciones',
  'reminders/page.tsx': 'rolDeComunicaciones',
}

/**
 * Las páginas y layouts que leen el rol del contexto sin pasar por una función de área, cada una con su motivo. Hoy,
 * ninguna. Si vuelve a haber una, va aquí con su motivo.
 */
const FUERA: Record<string, string> = {}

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
  return { todos, llamadasA }
}

const sinParentesis = (e: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(e) ? sinParentesis(e.expression) : e

/** Las `const` que valen `await requireContextoCentro(...)`, y si alguien lee `rol` de ellas a mano. */
function contextos(ruta: string) {
  const { todos, llamadasA } = leer(ruta)
  const llamadas = llamadasA('requireContextoCentro')
  const nombres: string[] = []
  const desestructurados: string[] = []
  for (const ll of llamadas) {
    let p: ts.Node = ll.parent
    while (ts.isParenthesizedExpression(p) || ts.isAwaitExpression(p)) p = p.parent
    if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) nombres.push(p.name.text)
    else if (ts.isVariableDeclaration(p) && ts.isObjectBindingPattern(p.name))
      desestructurados.push(
        ...p.name.elements
          .map((e) => (e.propertyName ?? e.name).getText())
          .filter((n) => n === 'rol')
      )
  }
  // `.rol` leído de la const del contexto, o `rol` desestructurado de ella más abajo.
  const leeRol = todos.some(
    (t) =>
      (ts.isPropertyAccessExpression(t) &&
        t.name.text === 'rol' &&
        ts.isIdentifier(t.expression) &&
        nombres.includes(t.expression.text)) ||
      (ts.isVariableDeclaration(t) &&
        ts.isObjectBindingPattern(t.name) &&
        t.initializer &&
        ts.isIdentifier(sinParentesis(t.initializer)) &&
        nombres.includes((sinParentesis(t.initializer) as ts.Identifier).text) &&
        t.name.elements.some((e) => (e.propertyName ?? e.name).getText() === 'rol'))
  )
  return { llamadas: llamadas.length, nombres, leeRol: leeRol || desestructurados.length > 0 }
}

/** `null` si la página decide quién entra con la función de su área y no se sirve sin ella; si no, el motivo. */
function motivoPuerta(ruta: string, funcion: string): string | null {
  const { llamadasA } = leer(ruta)
  const ctx = contextos(ruta)
  if (ctx.llamadas !== 1) return `requireContextoCentro se llama ${ctx.llamadas} veces`
  if (ctx.nombres.length !== 1) return 'el contexto no es una const sin desestructurar'
  if (ctx.leeRol) return `la página lee el rol del contexto a mano`
  const [contexto] = ctx.nombres

  const llamadas = llamadasA(funcion)
  if (llamadas.length !== 1) return `${funcion} se llama ${llamadas.length} veces`
  const [llamada] = llamadas
  const arg = llamada.arguments.length === 1 ? sinParentesis(llamada.arguments[0]) : undefined
  if (!arg || !ts.isIdentifier(arg) || arg.text !== contexto)
    return `el argumento es «${llamada.arguments.map((a) => a.getText()).join(', ')}», no ${contexto}`

  let p: ts.Node = llamada.parent
  while (ts.isParenthesizedExpression(p)) p = p.parent
  if (!ts.isVariableDeclaration(p) || !p.initializer || sinParentesis(p.initializer) !== llamada)
    return `«${llamada.getText()}» no es el valor entero de una variable`
  if (!ts.isIdentifier(p.name)) return `«${p.getText()}» no declara un nombre`
  if (!(ts.getCombinedNodeFlags(p) & ts.NodeFlags.Const)) return `«${p.name.text}» no es const`
  const nombre = p.name.text
  const sentencia = p.parent.parent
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

function paginasYLayouts(): string[] {
  return readdirSync(join(process.cwd(), A), { recursive: true })
    .map(String)
    .filter((f) => /(^|\/)(page|layout)\.tsx$/.test(f))
    .map((f) => `${A}${f}`)
    .filter((f) => !f.startsWith(AULA))
    .sort()
}

describe('Las puertas de cada área: las decide su función, no la página', () => {
  it(
    'cada página o layout que lee el rol del contexto está en el guard o fuera con su motivo: 31 dentro, 0 fuera',
    { timeout: TOPE_DEL_ARBOL },
    () => {
      const todas = paginasYLayouts()
      // Premisa: el recorrido ve el árbol (98 ficheros el 2026-12-21, contando los 9 del aula).
      expect(todas.length).toBeGreaterThan(80)
      const conContexto = todas.filter((f) => contextos(f).llamadas > 0)
      expect(conContexto.length, 'premisa: hay páginas que leen el contexto').toBeGreaterThan(50)

      const declaradas = [...Object.keys(PAGINAS), ...Object.keys(FUERA)].map((f) => `${A}${f}`)
      const sinDeclarar = conContexto.filter((f) => contextos(f).leeRol && !declaradas.includes(f))
      expect(sinDeclarar).toEqual([])
      for (const f of declaradas) expect(todas, f).toContain(f)
      expect([Object.keys(PAGINAS).length, Object.keys(FUERA).length]).toEqual([31, 0])
    }
  )

  for (const [ruta, funcion] of Object.entries(PAGINAS))
    it(`${ruta}: const = ${funcion}(contexto) y, justo después, if (!const) redirect(...)`, () => {
      expect(motivoPuerta(`${A}${ruta}`, funcion)).toBeNull()
    })
})
