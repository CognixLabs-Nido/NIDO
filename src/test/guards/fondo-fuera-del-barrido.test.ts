// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { FUENTES_ADJUNTOS } from '@/features/olvido/lib/fuentes-adjuntos'
import { BUCKETS_BARRIDOS } from '@/features/retencion/lib/adjuntos-huerfanos'
import { BUCKET_PLANTILLAS_FONDO } from '@/shared/lib/adjuntos/storage'

import { sinComentarios } from '../../../scripts/check-centro-activo.mjs'

import { TOPE_DEL_ARBOL } from './tope-del-arbol'

/**
 * Un fondo de plantilla no se borra nunca (decisión del responsable del 2026-12-22, «medido, no escrito»): «Un
 * fondo borrado deja una ficha firmada que ya no se puede componer, y eso es un documento legal que desaparece».
 *
 * La defensa es de la base (`plantillas_fondo_objeto_defensa`: el fichero que nombra una fila no se borra, tampoco
 * con el servicio), y la mide `plantillas-fondo.rls.test.ts` con el barrido real. Esto es lo de delante: que
 * ningún barrido, ni el olvido, ni la retención, LLEGUEN a pedirlo.
 *
 * Quien borra en Storage elige el bucket de una de tres maneras, y las tres se miran aquí:
 *  - de una LISTA (el barrido de huérfanos y el olvido): el bucket no está en ellas;
 *  - NOMBRÁNDOLO en su código (la retención saca el bucket de cada unidad, y cada fuente lo nombra en su
 *    fichero): solo nombran el bucket los ficheros de `PERMITIDOS`, cada uno con lo que hace con él;
 *  - LISTANDO los buckets de Storage: ningún fichero de la app lo hace.
 * Y en la base, solo la migración que lo crea lo nombra: ninguna función de barrido lo tiene en su lista.
 */

const RAIZ = path.resolve(__dirname, '../../..')
const leer = (rel: string) => sinComentarios(readFileSync(path.join(RAIZ, rel), 'utf8'))

/** Los ficheros de la app que nombran el bucket, y qué hacen con él. */
const PERMITIDOS: Record<string, string> = {
  'src/shared/lib/adjuntos/storage.ts': 'lo declara, y la ruta de cada fondo (rutaFondo)',
  'src/features/olvido/lib/catalogo-buckets.ts':
    'lo pone fuera del olvido, con el motivo: no lo borra nadie',
  'src/features/plantillas-fondo/lib/subir.ts':
    'lo sube; y borra SOLO lo que acaba de subir y no quedó registrado (ninguna fila lo nombra: la base lo deja)',
  'src/features/plantillas-fondo/lib/bajar-fondo-de-firma.ts':
    'lo descarga, solo con download, para recomponer la ficha v2 con el fondo de su firma; no borra',
}
/** De los de arriba, los que borran en Storage, y por qué. */
const PERMITIDOS_QUE_BORRAN: Record<string, string> = {
  'src/features/plantillas-fondo/lib/subir.ts': 'su propia subida sin registrar (arriba)',
  'src/shared/lib/adjuntos/storage.ts':
    'borrarObjetosBucket, la función de todos: borra en el bucket que le pasa quien la llama, que es de esta lista',
}

const MIGRACION_QUE_LO_CREA = '20270305120000_feat_plantillas_fondo.sql'

function ficheros(dir: string): string[] {
  const res: string[] = []
  for (const nombre of readdirSync(dir)) {
    const abs = path.join(dir, nombre)
    if (statSync(abs).isDirectory()) {
      if (nombre === '__tests__' || nombre === 'test') continue
      res.push(...ficheros(abs))
    } else if (/\.(ts|tsx)$/.test(nombre) && !/\.test\.(ts|tsx)$/.test(nombre)) {
      res.push(path.relative(RAIZ, abs).split(path.sep).join('/'))
    }
  }
  return res
}

/** El bucket por su constante o por su nombre entre comillas (no la RUTA de la página, `/admin/plantillas-fondo`). */
const RE_NOMBRA = /\bBUCKET_PLANTILLAS_FONDO\b|['"`]plantillas-fondo['"`]/
const RE_BORRA = /\.remove\(|\bborrarObjetosBucket\(/
const RE_LISTA_BUCKETS = /\blistBuckets\(/

describe('el fondo de las plantillas: ningún barrido llega a su bucket', () => {
  it('premisa: el bucket es el que crea la migración', () => {
    expect(BUCKET_PLANTILLAS_FONDO).toBe('plantillas-fondo')
    const sql = readFileSync(path.join(RAIZ, 'supabase/migrations', MIGRACION_QUE_LO_CREA), 'utf8')
    expect(sql).toContain(
      "VALUES ('plantillas-fondo', 'plantillas-fondo', false, 10485760, ARRAY['application/pdf'])"
    )
  })

  it('el barrido de huérfanos y el olvido no lo tienen en sus listas', () => {
    // Premisa: las listas son las de verdad (el barrido tiene sus 8, el olvido recorre documentos del alta).
    expect(BUCKETS_BARRIDOS).toHaveLength(8)
    expect(FUENTES_ADJUNTOS.map((f) => f.bucket)).toContain('libro-familia')
    expect(BUCKETS_BARRIDOS).not.toContain(BUCKET_PLANTILLAS_FONDO)
    expect(FUENTES_ADJUNTOS.map((f) => f.bucket)).not.toContain(BUCKET_PLANTILLAS_FONDO)
  })

  it(
    'solo lo nombran los ficheros permitidos, solo borra el que borra su subida, y nadie lista los buckets',
    { timeout: TOPE_DEL_ARBOL },
    () => {
      const todos = ficheros(path.join(RAIZ, 'src'))
      const codigo = new Map(todos.map((rel) => [rel, leer(rel)]))
      // Premisa: el recorrido encuentra a quien borra (el barrido, la retención) y a quien nombra el bucket.
      const borran = todos.filter((rel) => RE_BORRA.test(codigo.get(rel)!))
      expect(borran).toEqual(
        expect.arrayContaining([
          'src/features/retencion/lib/adjuntos-huerfanos.ts',
          'src/features/retencion/actions/barrer-retencion.ts',
          'src/features/olvido/actions/purgar-vencidos.ts',
        ])
      )
      const nombran = todos.filter((rel) => RE_NOMBRA.test(codigo.get(rel)!))
      expect(nombran.sort()).toEqual(Object.keys(PERMITIDOS).sort())
      expect(nombran.filter((rel) => RE_BORRA.test(codigo.get(rel)!)).sort()).toEqual(
        Object.keys(PERMITIDOS_QUE_BORRAN).sort()
      )
      expect(todos.filter((rel) => RE_LISTA_BUCKETS.test(codigo.get(rel)!))).toEqual([])
    }
  )

  it('en la base, solo la migración que lo crea lo nombra', () => {
    const dir = path.join(RAIZ, 'supabase/migrations')
    const lo = readdirSync(dir)
      .filter((n) => n.endsWith('.sql'))
      .filter((n) => readFileSync(path.join(dir, n), 'utf8').includes("'plantillas-fondo'"))
    expect(lo).toEqual([MIGRACION_QUE_LO_CREA])
  })

  it('el patrón nombra la constante y el literal, y no la ruta de la página', () => {
    expect(RE_NOMBRA.test('.from(BUCKET_PLANTILLAS_FONDO)')).toBe(true)
    expect(RE_NOMBRA.test(".from('plantillas-fondo')")).toBe(true)
    expect(RE_NOMBRA.test('href: `/${locale}/admin/plantillas-fondo`')).toBe(false)
  })
})
