import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { TOPE_DEL_ARBOL } from './tope-del-arbol'

/**
 * Qué se lee y qué se pinta según quién mira lo deciden funciones con nombre (`lo-que-ve-cada-rol.ts`, y en el aula
 * `tarjetas-del-aula.ts`), no la página (decisión del 2026-12-21, «las 57 pasan a una función por área»: «el guard que
 * exige que la página la use y no escriba la condición a mano»). Las funciones las mide su test unitario, rol por rol;
 * ninguno ve las páginas. Si una página vuelve a escribir `rol === 'admin'` para decidir algo, la función sigue verde y
 * la decisión vuelve a vivir en dos sitios.
 *
 * Este guard recorre por su estructura (AST de TypeScript) cada `page.tsx` y `layout.tsx` de `src/app` y apunta:
 * - cada comparación (`===`, `!==`) de algo con un literal de rol (`'admin'`, `'directora'`, `'profe'`, `'tutor_legal'`,
 *   `'autorizado'`);
 * - cada `.includes(<algo que se llama rol>)`;
 * - cada `esSuperusuario` combinado (con `!`, `&&`, `||`, `===`, `!==`): la forma de `!esResponsable || esSuperusuario`.
 * Lo apuntado tiene que ser EXACTAMENTE lo de FUERA, que lleva cada caso con su motivo y cuántas veces sale: uno nuevo
 * lo pone rojo, y uno que se va también (FUERA no se queda con casos que ya no existen).
 *
 * Qué NO cubre: los componentes, los route handlers y las server actions; un `esResponsable` usado tal cual (`if
 * (!esResponsable) redirect`, `editable={esResponsable}`), que el censo del 2026-12-18 no contó como decisión escrita a
 * mano; y una condición sobre quién mira escrita sin literal ni `esSuperusuario` (`m.usuarioId === yo.id`).
 */

const A = 'src/app/[locale]/'
const ROLES = new Set(['admin', 'directora', 'profe', 'tutor_legal', 'autorizado'])

const ETIQUETA =
  'la etiqueta del rol en la barra lateral (`roleLabel`): elige un texto, no decide qué se lee ni qué se hace; el censo del 2026-12-18 no la contó'
const FILA =
  'una condición sobre la FILA mostrada (el rol de otro miembro de la Dirección), no sobre quién mira; el censo del 2026-12-18 no la contó'

const INVITACION =
  'el rol al que invita la invitación (`rol_objetivo`): una condición sobre la FILA de la invitación, no sobre quién mira; el censo del 2026-12-18 no la contó'
const VINCULO =
  'el tipo del vínculo que se pinta en la ficha (`tipo_vinculo`): una condición sobre la FILA del vínculo, no sobre quién mira'

/** `ruta: texto` → [veces, motivo]. */
const FUERA: Record<string, [number, string]> = {
  "admin/direccion/page.tsx: m.rol === 'admin'": [2, FILA],
  "admin/direccion/page.tsx: m.rol === 'directora'": [2, FILA],
  "admin/ninos/[id]/page.tsx: v.tipo_vinculo === 'autorizado'": [1, VINCULO],
  "invitation/[token]/page.tsx: invitation.rol_objetivo === 'autorizado'": [1, INVITACION],
  "invitation/[token]/page.tsx: invitation.rol_objetivo === 'tutor_legal'": [2, INVITACION],
  "invitation/[token]/page.tsx: rolObjetivo === 'admin'": [1, INVITACION],
  "invitation/[token]/page.tsx: rolObjetivo === 'directora'": [1, INVITACION],
  "invitation/[token]/page.tsx: rolObjetivo === 'profe'": [1, INVITACION],
  "citas/layout.tsx: rol === 'admin'": [1, ETIQUETA],
  "citas/layout.tsx: rol === 'profe'": [1, ETIQUETA],
  "citas/layout.tsx: rol === 'autorizado'": [1, ETIQUETA],
  "family/layout.tsx: rol === 'autorizado'": [1, ETIQUETA],
  "messages/layout.tsx: rol === 'admin'": [1, ETIQUETA],
  "messages/layout.tsx: rol === 'profe'": [1, ETIQUETA],
  "messages/layout.tsx: rol === 'autorizado'": [1, ETIQUETA],
  "reminders/layout.tsx: rol === 'admin'": [1, ETIQUETA],
  "reminders/layout.tsx: rol === 'profe'": [1, ETIQUETA],
  "reminders/layout.tsx: rol === 'autorizado'": [1, ETIQUETA],
}

const COMPARA = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
])
const COMBINA = new Set([
  ...COMPARA,
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
])

const sinParentesis = (e: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(e) ? sinParentesis(e.expression) : e

const esLiteralDeRol = (e: ts.Expression) =>
  ts.isStringLiteralLike(sinParentesis(e)) &&
  ROLES.has((sinParentesis(e) as ts.StringLiteralLike).text)

const esSuper = (e: ts.Expression) => {
  const x = sinParentesis(e)
  return (
    (ts.isIdentifier(x) && x.text === 'esSuperusuario') ||
    (ts.isPropertyAccessExpression(x) && x.name.text === 'esSuperusuario')
  )
}

/** Lo que el fichero decide por el rol a mano: el texto de cada caso, una vez por aparición. */
export function decisionesAMano(codigo: string, nombre = 'f.tsx'): string[] {
  const fuente = ts.createSourceFile(
    nombre,
    codigo,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
  const casos: string[] = []
  const visitar = (n: ts.Node) => {
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind
      if (COMPARA.has(op) && (esLiteralDeRol(n.left) || esLiteralDeRol(n.right)))
        casos.push(n.getText())
      else if (COMBINA.has(op) && (esSuper(n.left) || esSuper(n.right))) casos.push(n.getText())
    } else if (
      ts.isPrefixUnaryExpression(n) &&
      n.operator === ts.SyntaxKind.ExclamationToken &&
      esSuper(n.operand)
    )
      casos.push(n.getText())
    else if (
      ts.isCallExpression(n) &&
      ts.isPropertyAccessExpression(n.expression) &&
      n.expression.name.text === 'includes' &&
      n.arguments.some((a) => /rol/i.test(sinParentesis(a).getText()))
    )
      casos.push(n.getText())
    ts.forEachChild(n, visitar)
  }
  visitar(fuente)
  return casos
}

function paginasYLayouts(): string[] {
  return readdirSync(join(process.cwd(), A), { recursive: true })
    .map(String)
    .filter((f) => /(^|\/)(page|layout)\.tsx$/.test(f))
    .sort()
}

describe('Las decisiones de rol de las páginas: en funciones con nombre, no escritas a mano', () => {
  it('premisa: el detector ve cada forma (literal de rol, includes(rol) y esSuperusuario combinado)', () => {
    expect(
      decisionesAMano(`
        const a = rol === 'admin' || rol === 'profe'
        const b = 'tutor_legal' !== contexto.rol
        const c = ['admin'].includes(rol)
        const d = !esSuperusuario
        const e = esResponsable && !ctx.esSuperusuario
        const h = !esResponsable || esSuperusuario
        // rol === 'admin' en un comentario no cuenta
        const f = esResponsable
        const g = tipo === 'nino'
      `)
    ).toEqual([
      "rol === 'admin'",
      "rol === 'profe'",
      "'tutor_legal' !== contexto.rol",
      "['admin'].includes(rol)",
      '!esSuperusuario',
      '!ctx.esSuperusuario',
      '!esResponsable || esSuperusuario',
    ])
  })

  it(
    'lo que las páginas y los layouts deciden por el rol a mano es exactamente lo de FUERA, con su motivo',
    { timeout: TOPE_DEL_ARBOL },
    () => {
      const ficheros = paginasYLayouts()
      // Premisa: el recorrido ve el árbol (98 el 2026-12-21, contando los 9 del aula).
      expect(ficheros.length).toBeGreaterThan(80)
      const vistos: Record<string, number> = {}
      for (const f of ficheros)
        for (const c of decisionesAMano(readFileSync(join(process.cwd(), A, f), 'utf8'), f)) {
          const clave = `${f}: ${c}`
          vistos[clave] = (vistos[clave] ?? 0) + 1
        }
      const esperados = Object.fromEntries(Object.entries(FUERA).map(([k, [n]]) => [k, n]))
      expect(vistos).toEqual(esperados)
      expect(Object.values(FUERA).every(([, motivo]) => motivo.length > 40)).toBe(true)
    }
  )
})
