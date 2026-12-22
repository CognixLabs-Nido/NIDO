// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { sinComentarios } from '../../../scripts/check-centro-activo.mjs'

import { TOPE_DEL_ARBOL } from './tope-del-arbol'

/**
 * La ruta de cada fichero de los buckets de adjuntos sale de UNA función de `storage.ts`, que usan la ruta de
 * subida y los tests (decisión del responsable del 2026-11-28, #549): «que el test construya la ruta de cada
 * fichero con el MISMO código que usa la ruta de subida […] Y que algo se ponga rojo si ese código cambia y el
 * test se queda atrás». Un test que monta la ruta a mano mide un estado que la app no produce.
 *
 *  - Cada `.upload(` de `src/` está declarado: o su fichero llama a la función de su bucket y no compone rutas
 *    por su cuenta (sin `randomUUID(` ni `rutasConThumb(`), o está fuera con su motivo. Una subida nueva sin
 *    sitio pone esto rojo.
 *  - Los tests que montan ficheros de esos buckets para medir la purga y el barrido no escriben rutas de
 *    fichero a mano (`….pdf` / `….jpg` en una plantilla).
 */

const RAIZ = path.resolve(__dirname, '../../..')
const leer = (rel: string) => sinComentarios(readFileSync(path.join(RAIZ, rel), 'utf8'))

/** Fichero con subida → la función de `storage.ts` que compone su ruta. */
const SUBIDAS_CON_SU_RUTA: Record<string, string> = {
  'src/app/[locale]/alta/[ninoId]/dni/route.ts': 'rutaDniTutor',
  'src/app/[locale]/alta/[ninoId]/libro-familia/route.ts': 'rutaLibroFamilia',
  'src/app/[locale]/alta/[ninoId]/tarjeta-sanitaria/route.ts': 'rutaSipNino',
  'src/app/[locale]/alta/[ninoId]/justificante-gastos/route.ts': 'rutaJustificanteGestion',
  'src/app/[locale]/ninos/[id]/foto/route.ts': 'rutasFotoNino',
  'src/app/[locale]/usuarios/[id]/avatar/route.ts': 'rutasAvatar',
  'src/app/[locale]/recogida/dni/route.ts': 'rutasDniRecogida',
}
/** Subidas de otros buckets, o cuya ruta ya sale del código de la app que usan los tests. */
const SUBIDAS_FUERA: Record<string, string> = {
  'src/features/documentos-centro/lib/versiones.ts':
    'documentos-centro: la ruta la compone subirVersionDocumento (por el sha256), y los tests suben con esa función',
  'src/features/alta/lib/mandato-v3-servidor.ts':
    'mandato-sepa: no es de los 8; su barrido es otro',
  'src/app/[locale]/admin/remesas/[id]/xml/route.ts': 'remesas-ficheros: no es de los 8',
  'src/app/[locale]/centro/logo/route.ts': 'centro-assets (el logo): no es de los 8',
  'src/features/plantillas-fondo/lib/subir.ts':
    'plantillas-fondo: la ruta la compone rutaFondo (por el sha256); no es de los 8 y no se barre nunca',
  'src/app/[locale]/fotos/upload/route.ts':
    'aula-fotos (el blog): no es de los 8; su barrido es otro',
}
/** Los tests que montan ficheros de los 8 buckets para medir la purga y el barrido. */
const TESTS_QUE_MONTAN = [
  'src/test/rls/adjuntos-huerfanos.rls.test.ts',
  'src/test/audit/huerfano-sobrevive-olvido.test.ts',
]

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

const RE_SUBIDA = /\.upload\(/
const RE_RUTA_A_MANO = /`[^`]*(\.(pdf|jpg|png)|randomUUID\(\))[^`]*`/

describe('la ruta de cada subida sale de su función de storage.ts', () => {
  it(
    'cada fichero con `.upload(` está declarado, con su función o fuera con su motivo',
    { timeout: TOPE_DEL_ARBOL },
    () => {
      const conSubida = ficheros(path.join(RAIZ, 'src')).filter((rel) => RE_SUBIDA.test(leer(rel)))
      // Premisa: el recorrido encuentra las subidas que conocemos.
      expect(conSubida).toEqual(expect.arrayContaining(Object.keys(SUBIDAS_CON_SU_RUTA)))
      expect(conSubida.sort()).toEqual(
        [...Object.keys(SUBIDAS_CON_SU_RUTA), ...Object.keys(SUBIDAS_FUERA)].sort()
      )
    }
  )

  it.each(Object.entries(SUBIDAS_CON_SU_RUTA))(
    '%s compone la ruta con %s, y con nada más',
    (rel, fn) => {
      const src = leer(rel)
      expect(src).toMatch(new RegExp(`\\b${fn}\\(`))
      expect(src, 'una ruta compuesta a mano en la subida').not.toMatch(
        /randomUUID\(|rutasConThumb\(/
      )
    }
  )

  it.each(TESTS_QUE_MONTAN)('%s no escribe rutas de fichero a mano', (rel) => {
    expect(leer(rel)).not.toMatch(RE_RUTA_A_MANO)
  })

  it('los patrones cazan lo que deben', () => {
    expect('`${c}/${randomUUID()}.pdf`').toMatch(RE_RUTA_A_MANO)
    expect('`${carpeta}/${randomUUID()}.${ext}`').toMatch(RE_RUTA_A_MANO)
    expect('rutaLibroFamilia(c, n)').not.toMatch(RE_RUTA_A_MANO)
    expect(sinComentarios('// .upload( en un comentario\nexport {}')).not.toMatch(RE_SUBIDA)
  })
})
