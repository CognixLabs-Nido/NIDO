// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Las imágenes de Supabase de la CI salen de ghcr.io, no del pull anónimo de public.ecr.aws, que tiene un
 * límite de datos y al agotarse mataba el shard antes de llegar a un test (decisión del 2026-11-29,
 * `docs/specs/fallos-leidos-c/decisiones/2026-11-29-imagenes-de-ghcr.md`). Todo workflow que levanta la base
 * efímera o genera los tipos (las dos cosas bajan imágenes) declara el registro arriba, para todos sus jobs.
 * En la CI, el paso «Ninguna imagen de public.ecr.aws» de `rls-local.yml` mira lo que de verdad se bajó.
 */

const CARPETA = path.resolve(__dirname, '../../../.github/workflows')
const BAJA_IMAGENES = /supabase start|db:types:gen|supabase gen types/
const REGISTRO = /^env:\n(?:  .*\n)*?  SUPABASE_INTERNAL_IMAGE_REGISTRY: ghcr\.io$/m

describe('las imágenes de Supabase de la CI salen de ghcr.io', () => {
  const workflows = readdirSync(CARPETA)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => [f, readFileSync(path.join(CARPETA, f), 'utf8')] as const)
  const queBajan = workflows.filter(([, t]) => BAJA_IMAGENES.test(t))

  it('la premisa: hay workflows que bajan imágenes, y el patrón del registro caza', () => {
    expect(queBajan.map(([f]) => f)).toEqual(
      expect.arrayContaining(['rls-local.yml', 'nocturna.yml'])
    )
    expect('on: {}\nenv:\n  SUPABASE_INTERNAL_IMAGE_REGISTRY: ghcr.io\n').toMatch(REGISTRO)
    expect('jobs:\n  a:\n    env:\n      SUPABASE_INTERNAL_IMAGE_REGISTRY: ghcr.io\n').not.toMatch(
      REGISTRO
    )
  })

  it.each(queBajan.map(([f, t]) => [f, t]))(
    '%s declara SUPABASE_INTERNAL_IMAGE_REGISTRY: ghcr.io arriba',
    (_f, t) => {
      expect(t).toMatch(REGISTRO)
    }
  )
})
