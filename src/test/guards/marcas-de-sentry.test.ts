// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Las marcas de la forma 7 de `nido/lectura-mira-el-error` (decisión de Jose del 2026-12-03): donde un fallo tras
 * una escritura hecha solo va a Sentry y se sigue, encima va `// aviso: <dónde lo ve quién lo resuelve>` o
 * `// basta-sentry: <por qué basta>`. «Con el recuento exacto en el guard»: una marca nueva, o una que desaparece,
 * pone esto rojo, y quien la añade tiene que escribirla aquí, con su fichero. Las marcas `aviso:` cuentan también
 * las de los caminos que no son de la forma 7 pero dejan dicho dónde se ve lo que no salió (los push).
 *
 * La regla con la forma 7 encendida (PR 2, con los avisos de plataforma) exige la marca; esto exige que el número
 * no cambie sin mirarlo. Recuento del 2026-12-03: 10 `aviso:` y 15 `basta-sentry:` (el 15.º, el PDF del mandato, decidido ese día).
 */
const RAIZ = path.resolve(__dirname, '../../..')
const MARCA = /^\s*\/\/ (aviso|basta-sentry):\s*\S/gm

const ESPERADAS: Record<string, { aviso: number; bastaSentry: number }> = {
  'src/features/alta/lib/mandato-v3-servidor.ts': { aviso: 0, bastaSentry: 1 },
  'src/features/auth/actions/accept-invitation.ts': { aviso: 2, bastaSentry: 0 },
  'src/features/auth/lib/correo-invitacion.ts': { aviso: 0, bastaSentry: 1 },
  'src/features/auth/lib/crear-tutor-directo.ts': { aviso: 0, bastaSentry: 1 },
  'src/features/auth/lib/idioma-invitacion.ts': { aviso: 0, bastaSentry: 4 },
  'src/features/autorizaciones/lib/avisar-recogida.ts': { aviso: 1, bastaSentry: 0 },
  'src/features/cambios-pendientes/actions/decidir.ts': { aviso: 1, bastaSentry: 1 },
  'src/features/lista-espera/lib/vincular-hijo-tutor-existente.ts': { aviso: 0, bastaSentry: 1 },
  'src/features/matriculas/actions/activar-matricula.ts': { aviso: 1, bastaSentry: 0 },
  'src/features/ninos/actions/otorgar-imagen-nino.ts': { aviso: 0, bastaSentry: 1 },
  'src/features/olvido/actions/peticiones.ts': { aviso: 1, bastaSentry: 0 },
  'src/features/olvido/lib/avisar.ts': { aviso: 2, bastaSentry: 2 },
  'src/features/plataforma/actions/invitar-admin.ts': { aviso: 1, bastaSentry: 1 },
  'src/features/push/lib/audiencia.ts': { aviso: 1, bastaSentry: 1 },
  'src/features/push/lib/enviar-push.ts': { aviso: 0, bastaSentry: 1 },
}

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

describe('las marcas aviso: / basta-sentry:', () => {
  it('cada fichero tiene exactamente las suyas, y ninguno más tiene alguna', () => {
    const vistas: Record<string, { aviso: number; bastaSentry: number }> = {}
    for (const rel of ficheros(path.join(RAIZ, 'src'))) {
      const texto = readFileSync(path.join(RAIZ, rel), 'utf8')
      for (const m of texto.matchAll(MARCA)) {
        const v = (vistas[rel] ??= { aviso: 0, bastaSentry: 0 })
        if (m[1] === 'aviso') v.aviso++
        else v.bastaSentry++
      }
    }
    // Premisa: el recorrido encuentra las marcas que conocemos.
    expect(Object.keys(vistas).length, 'premisa: hay marcas').toBeGreaterThan(0)
    expect(vistas).toEqual(ESPERADAS)
  })

  it('el total: 10 aviso: y 15 basta-sentry:', () => {
    const total = Object.values(ESPERADAS).reduce(
      (a, v) => ({ aviso: a.aviso + v.aviso, bastaSentry: a.bastaSentry + v.bastaSentry }),
      { aviso: 0, bastaSentry: 0 }
    )
    expect(total).toEqual({ aviso: 10, bastaSentry: 15 })
  })
})
