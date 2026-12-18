// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { sinComentarios } from '../../../scripts/check-centro-activo.mjs'

import { TOPE_DEL_ARBOL } from './tope-del-arbol'

/**
 * La forma (d) en los esquemas (decisiones de Jose del 2026-12-03): un `.default(` de zod rellena lo que no llegó
 * como si alguien lo hubiera mandado. Este censo cuenta los que quedan en `src` (sin tests), cada uno con por qué no
 * es la forma (d). Uno nuevo, o uno que se va, pone esto rojo: quien lo toca escribe aquí su motivo. El gemelo de la
 * base es `forma-d-en-la-columna.rls.test.ts`.
 *
 * El 2026-12-03 salieron dos: `profe-aula.ts` (`tipo_personal_aula` 'profesora') y `alta-sin-terminar.ts` (el idioma
 * de la reinvitación en castellano, que pisaba el de la cuenta provisional).
 */
const DECLARADOS: Record<string, string> = {
  'src/features/agenda/schemas/citas.ts|invitados: z.array(invitadoInputSchema).default([])':
    'vacío: una cita sin invitados es una lista vacía, no una elección',
  'src/features/cuotas-config/actions/fijar-importe-propio.ts|porcentaje: z.number().min(0).max(100).nullable().default(null)':
    'vacío: sin porcentaje propio es null («quitar»), y el importe va aparte',
  'src/features/eventos/schemas/eventos.ts|requiere_confirmacion: z.boolean().default(false)':
    'siempre se manda: su único llamador, EventoFormDialog, la manda de la casilla que se ve',
  "src/features/messaging/schemas/messaging.ts|kind: z.literal('profe_familia').optional().default('profe_familia')":
    'técnico: el discriminador de un esquema que solo tiene un valor posible',
  'src/features/pasar-de-curso/schemas/rollover.ts|incluir_personal: z.boolean().default(true)':
    'siempre se manda: su único llamador, PasarDeCursoWizard, manda `incluir_personal: true`',
}

const RAIZ = path.resolve(__dirname, '../../..')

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

describe('la forma (d) en zod', () => {
  it(
    'cada `.default(` de un esquema está declarado con su motivo, y ninguno más',
    { timeout: TOPE_DEL_ARBOL },
    () => {
      const vistos: string[] = []
      for (const rel of ficheros(path.join(RAIZ, 'src'))) {
        if (rel === 'src/types/database.ts') continue
        const lineas = sinComentarios(readFileSync(path.join(RAIZ, rel), 'utf8')).split('\n')
        for (const l of lineas)
          if (/\.default\(/.test(l)) vistos.push(`${rel}|${l.trim().replace(/,$/, '')}`)
      }
      // Premisa: el recorrido encuentra los que conocemos.
      expect(vistos.length, 'premisa: hay `.default(`').toBeGreaterThan(0)
      expect(vistos.sort()).toEqual(Object.keys(DECLARADOS).sort())
      expect(Object.values(DECLARADOS).every((m) => m.length >= 20)).toBe(true)
    }
  )
})
