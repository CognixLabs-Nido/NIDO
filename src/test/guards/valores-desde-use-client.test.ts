import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { TOPE_DEL_ARBOL } from './tope-del-arbol'

/**
 * Un fichero que no es `'use client'` no importa de un módulo `'use client'` nada que no sea un componente pintado
 * como etiqueta JSX (decisión del 2026-12-19, `decisiones/2026-12-19-el-guard-de-valores-desde-use-client-va-con-las-59.md`).
 *
 * Por qué: en el servidor, lo que exporta un módulo `'use client'` no es el valor, es una referencia de cliente. Un
 * componente así se pinta bien; cualquier otra cosa (una lista, una constante, una función) llega como algo que no es
 * lo que dice su tipo. Así reventó la página del pase rápido dos días en main (#583 → #586): importaba `PESTANAS_PASE`
 * de `PaseRapidoCliente` y llamaba a `.includes`, «g.PESTANAS_PASE.includes is not a function». Ni el typecheck, ni
 * vitest (que carga el módulo como JS normal), ni el build lo vieron; solo la app real.
 *
 * La regla, por estructura (AST), no por texto: por cada import que no es solo de tipos, cada nombre importado tiene
 * que usarse únicamente como nombre de etiqueta JSX en ese fichero. Un `export … from` de un módulo cliente en un
 * fichero que no lo es también cuenta: reexporta referencias de cliente a quien lo importe.
 *
 * Lo que NO cubre: los imports dinámicos (`import()`), los alias que no son `@/` ni relativos, un componente cliente
 * pasado como valor (`componente={X}`), que hoy no hay y que este guard pone rojo aunque sería legítimo, y un fichero
 * que no es cliente pero que solo importan módulos cliente (también lo trata como servidor: es la lectura prudente).
 */

const RAIZ = process.cwd()

type Caso = { fichero: string; nombre: string; desde: string; uso: string }

function esCliente(fuente: ts.SourceFile) {
  const primera = fuente.statements[0]
  return (
    !!primera &&
    ts.isExpressionStatement(primera) &&
    ts.isStringLiteral(primera.expression) &&
    primera.expression.text === 'use client'
  )
}

/** Los usos de `nombre` que no son el nombre de una etiqueta JSX. */
function usosQueNoSonEtiqueta(fuente: ts.SourceFile, nombre: ts.Identifier) {
  const usos: ts.Identifier[] = []
  const visitar = (n: ts.Node) => {
    if (ts.isIdentifier(n) && n.text === nombre.text && n !== nombre) usos.push(n)
    ts.forEachChild(n, visitar)
  }
  visitar(fuente)
  const malos = usos.filter((u) => {
    const p = u.parent
    return !(
      (ts.isJsxOpeningElement(p) || ts.isJsxSelfClosingElement(p) || ts.isJsxClosingElement(p)) &&
      p.tagName === u
    )
  })
  return { usos: usos.length, malos }
}

/**
 * El detector. `leer` da la fuente de una ruta ya resuelta; `resolver`, la ruta de un import (o null si no es del
 * repo). Devuelve los casos y el recuento de imports de módulos cliente, el denominador del cero.
 */
export function valoresDesdeUseClient(
  ficheros: string[],
  leer: (ruta: string) => ts.SourceFile,
  resolver: (desde: string, especificador: string) => string | null
) {
  const casos: Caso[] = []
  let importsDeCliente = 0
  const sinResolver: string[] = []
  for (const fichero of ficheros) {
    const fuente = leer(fichero)
    if (esCliente(fuente)) continue
    for (const st of fuente.statements) {
      const esImport = ts.isImportDeclaration(st)
      const esReexport = ts.isExportDeclaration(st) && !!st.moduleSpecifier
      if (!esImport && !esReexport) continue
      const especificador = (
        (st as ts.ImportDeclaration | ts.ExportDeclaration).moduleSpecifier as ts.StringLiteral
      ).text
      if (!especificador.startsWith('@/') && !especificador.startsWith('.')) continue
      const destino = resolver(fichero, especificador)
      if (!destino) {
        sinResolver.push(`${fichero}: ${especificador}`)
        continue
      }
      if (!esCliente(leer(destino))) continue
      importsDeCliente++
      if (ts.isExportDeclaration(st)) {
        if (st.isTypeOnly) continue
        const nombres =
          st.exportClause && ts.isNamedExports(st.exportClause)
            ? st.exportClause.elements.filter((e) => !e.isTypeOnly).map((e) => e.name.text)
            : ['*']
        for (const nombre of nombres)
          casos.push({ fichero, nombre, desde: especificador, uso: 'export … from' })
        continue
      }
      const clausula = (st as ts.ImportDeclaration).importClause
      if (!clausula || clausula.isTypeOnly) continue
      const nombres: ts.Identifier[] = []
      if (clausula.name) nombres.push(clausula.name)
      const ligados = clausula.namedBindings
      if (ligados && ts.isNamespaceImport(ligados)) nombres.push(ligados.name)
      else if (ligados) for (const el of ligados.elements) if (!el.isTypeOnly) nombres.push(el.name)
      for (const nombre of nombres) {
        const { usos, malos } = usosQueNoSonEtiqueta(fuente, nombre)
        if (usos === 0)
          casos.push({
            fichero,
            nombre: nombre.text,
            desde: especificador,
            uso: 'importado y sin usar',
          })
        for (const m of malos)
          casos.push({
            fichero,
            nombre: nombre.text,
            desde: especificador,
            uso: m.parent.getText().slice(0, 80),
          })
      }
    }
  }
  return { casos, importsDeCliente, sinResolver }
}

function fuenteDe(ruta: string, texto: string) {
  return ts.createSourceFile(
    ruta,
    texto,
    ts.ScriptTarget.Latest,
    true,
    ruta.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  )
}

function ficherosDeSrc() {
  const fuera = /(^|\/)src\/test\/|\.test\.tsx?$|\.spec\.tsx?$|\.d\.ts$/
  const lista: string[] = []
  const recorrer = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const ruta = join(dir, e.name)
      if (e.isDirectory()) recorrer(ruta)
      else if (/\.tsx?$/.test(e.name) && !fuera.test(relative(RAIZ, ruta))) lista.push(ruta)
    }
  }
  recorrer(join(RAIZ, 'src'))
  return lista
}

function resolverDelRepo(desde: string, especificador: string) {
  const base = especificador.startsWith('@/')
    ? join(RAIZ, 'src', especificador.slice(2))
    : resolve(dirname(desde), especificador)
  for (const c of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ])
    if (existsSync(c) && statSync(c).isFile()) return c
  return null
}

describe('un fichero de servidor no importa valores de un módulo «use client»', () => {
  it('premisa: el detector caza la forma del fallo del pase rápido (d27d608e) y deja pasar el componente', () => {
    const textos: Record<string, string> = {
      '/r/src/cliente.tsx': `'use client'\nexport const PESTANAS_PASE = ['comida'] as const\nexport function Pase() { return null }`,
      '/r/src/page.tsx': `import { Pase, PESTANAS_PASE } from './cliente'\nexport default function P({ m }: { m: string }) {\n  const ok = (PESTANAS_PASE as readonly string[]).includes(m)\n  return <Pase />\n}`,
    }
    const { casos, importsDeCliente } = valoresDesdeUseClient(
      ['/r/src/page.tsx', '/r/src/cliente.tsx'],
      (r) => fuenteDe(r, textos[r]!),
      (desde, e) => resolve(dirname(desde), e) + '.tsx'
    )
    expect(importsDeCliente).toBe(1)
    expect(casos.map((c) => c.nombre)).toEqual(['PESTANAS_PASE'])
  })

  it(
    'en src no hay ninguno, y el cero se cuenta sobre imports de módulos cliente que sí se resolvieron',
    () => {
      const cache = new Map<string, ts.SourceFile>()
      const leer = (r: string) => {
        if (!cache.has(r)) cache.set(r, fuenteDe(r, readFileSync(r, 'utf8')))
        return cache.get(r)!
      }
      const ficheros = ficherosDeSrc()
      const { casos, importsDeCliente, sinResolver } = valoresDesdeUseClient(
        ficheros,
        leer,
        resolverDelRepo
      )
      // Premisa: el recorrido ve el árbol y encuentra imports de módulos cliente (209 el 2026-12-21). Con 0 aquí, el
      // cero de abajo no diría nada.
      expect(ficheros.length, 'premisa: el recorrido ve src').toBeGreaterThan(500)
      expect(
        importsDeCliente,
        'premisa: hay imports de módulos «use client» que mirar'
      ).toBeGreaterThan(100)
      expect(sinResolver, 'cada import «@/» o relativo se resuelve a un fichero').toEqual([])
      expect(
        casos.map((c) => `${relative(RAIZ, c.fichero)}: ${c.nombre} de ${c.desde} (${c.uso})`)
      ).toEqual([])
    },
    TOPE_DEL_ARBOL
  )
})
