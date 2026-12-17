import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import en from '@/../messages/en.json'
import es from '@/../messages/es.json'
import va from '@/../messages/va.json'

/**
 * «Cohorte» fuera de las dos pantallas de la profesora (decisión 2026-12-17): «No escondido: fuera». Ni la
 * etiqueta ni los años del aula se pintan en Inicio ni en la página del aula, la lectura que los traía
 * (`aulas_curso.tramo_edad` en `getAulasDeLaProfe`) ya no se hace, y en `teacher.*` no queda ninguna clave
 * de traducción que hable de cohorte. En Dirección se quedan, como «Años de nacimiento».
 *
 * Es un guard de texto: mira el código sin comentarios, para que un comentario que cite la palabra no lo
 * ponga rojo ni lo deje verde.
 */

const RAIZ = process.cwd()
const PANTALLAS = {
  inicio: 'src/app/[locale]/teacher/page.tsx',
  aula: 'src/app/[locale]/teacher/aula/[id]/page.tsx',
} as const
const LECTURA = 'src/features/profe-centro/queries/get-aulas-de-la-profe.ts'

function sinComentarios(ruta: string): string {
  return readFileSync(join(RAIZ, ruta), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function textos(o: unknown, ruta = ''): Array<[string, string]> {
  if (typeof o === 'string') return [[ruta, o]]
  if (!o || typeof o !== 'object') return []
  return Object.entries(o).flatMap(([k, v]) => textos(v, ruta ? `${ruta}.${k}` : k))
}

describe('«Cohorte» fuera de las pantallas de la profesora', () => {
  it('premisa: las dos pantallas pintan el nombre del aula (el guard lee los ficheros buenos)', () => {
    expect(sinComentarios(PANTALLAS.inicio)).toContain('{a.nombre}')
    expect(sinComentarios(PANTALLAS.aula)).toContain('{aula.nombre}')
    expect(sinComentarios(LECTURA)).toContain("from('profes_aulas')")
  })

  it.each(Object.entries(PANTALLAS))('%s no pinta ni la etiqueta ni los años', (_, ruta) => {
    const codigo = sinComentarios(ruta)
    expect(codigo).not.toMatch(/cohorte/i)
    expect(codigo).not.toMatch(/tramo_edad|anos_nacimiento/)
  })

  it('getAulasDeLaProfe ya no lee los años del aula', () => {
    const codigo = sinComentarios(LECTURA)
    expect(codigo).not.toMatch(/aulas_curso|tramo_edad|cohorte/)
  })

  it.each([
    ['es', es],
    ['en', en],
    ['va', va],
  ] as const)('teacher.* en %s no tiene ninguna clave ni texto de cohorte', (_, msgs) => {
    const deLaProfe = textos((msgs as { teacher: unknown }).teacher, 'teacher')
    expect(deLaProfe.length).toBeGreaterThan(0)
    expect(deLaProfe.filter(([k, v]) => /cohort/i.test(`${k} ${v}`))).toEqual([])
  })
})

describe('En Dirección, «Años de nacimiento»; y ningún texto dice «cohorte»', () => {
  it.each([
    ['es', es, 'Años de nacimiento'],
    ['en', en, 'Birth years'],
    ['va', va, 'Anys de naixement'],
  ] as const)('%s: admin.aulas.fields.anio_nacimiento', (_, msgs, esperado) => {
    expect(msgs.admin.aulas.fields.anio_nacimiento).toBe(esperado)
  })

  it.each([
    ['es', es],
    ['en', en],
    ['va', va],
  ] as const)('%s: ningún texto visible dice cohorte', (_, msgs) => {
    const todos = textos(msgs)
    expect(todos.length).toBeGreaterThan(1000)
    expect(todos.filter(([, v]) => /cohort/i.test(v))).toEqual([])
  })
})
