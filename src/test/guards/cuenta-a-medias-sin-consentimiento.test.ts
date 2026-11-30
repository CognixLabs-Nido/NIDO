// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Lo que Dirección hace con un alta de profe que no terminó no escribe NUNCA un consentimiento a nombre de
 * la profe, por ninguna vía (decisión del 2026-11-30, punto 4): como el de imagen, un consentimiento lo da
 * quien consiente. Sin su aceptación guardada, solo se borra la cuenta y ella acepta de cero.
 *
 * Mira la acción, cada módulo propio que importa, y la migración de las dos lecturas. El test de tiempo de
 * ejecución es R16 de `src/test/rls/cuenta-a-medias.rls.test.ts`; este caza lo que un caso no recorra.
 */

const RAIZ = path.resolve(__dirname, '../../..')
const ACCION = 'src/features/auth/actions/cuenta-a-medias.ts'
const MIGRACION = 'supabase/migrations/20270212120000_feat_altas_de_profe_sin_terminar.sql'

/** Escribir un consentimiento: sus funciones, o la tabla por PostgREST. */
const ESCRIBE_CONSENTIMIENTO =
  /registrar_consentimiento|otorgar_consentimiento|denegar_consentimiento|from\(\s*['"]consentimientos['"]\s*\)/

const sinComentariosTs = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
const sinComentariosSql = (t: string) => t.replace(/--[^\n]*/g, '')

function leer(rel: string) {
  return readFileSync(path.join(RAIZ, rel), 'utf8')
}

/** Los módulos propios que importa un fichero (`@/…` y relativos), resueltos a su fichero. */
function importsPropios(rel: string): string[] {
  const dir = path.dirname(rel)
  const out: string[] = []
  for (const m of leer(rel).matchAll(/from\s+'((?:@\/|\.)[^']+)'/g)) {
    const spec = m[1]!
    const base = spec.startsWith('@/') ? path.join('src', spec.slice(2)) : path.join(dir, spec)
    const f = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find((c) =>
      existsSync(path.join(RAIZ, c))
    )
    if (f) out.push(f)
  }
  return out
}

describe('el alta a medias no escribe un consentimiento a nombre de la profe', () => {
  const ficheros = [ACCION, ...importsPropios(ACCION)]

  it('la premisa: el patrón caza la aceptación normal, y la acción importa lo que usa', () => {
    expect(sinComentariosTs(leer('src/features/auth/actions/accept-invitation.ts'))).toMatch(
      ESCRIBE_CONSENTIMIENTO
    )
    expect(ficheros).toEqual(
      expect.arrayContaining([
        'src/features/auth/lib/cuenta-a-medias.ts',
        'src/features/auth/lib/vincular-profe-aula.ts',
        'src/features/centros/contexto/escribir-roles.ts',
      ])
    )
  })

  it.each(ficheros.map((f) => [f]))('%s no escribe consentimientos', (f) => {
    expect(sinComentariosTs(leer(f))).not.toMatch(ESCRIBE_CONSENTIMIENTO)
  })

  it('la migración solo lee consentimientos, y sus tres funciones son STABLE', () => {
    const sql = sinComentariosSql(leer(MIGRACION))
    expect(sql, 'premisa: la migración lee consentimientos').toMatch(/FROM public\.consentimientos/)
    expect(sql).not.toMatch(
      /(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+public\.consentimientos|registrar_consentimiento/i
    )
    expect(sql.match(/^CREATE FUNCTION /gm)?.length, 'premisa: tres funciones').toBe(3)
    expect(sql.match(/^ STABLE$/gm)?.length).toBe(3)
  })
})
