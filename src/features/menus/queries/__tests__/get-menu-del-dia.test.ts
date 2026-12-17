import { beforeEach, describe, expect, it, vi } from 'vitest'

import { esLecturaFallida } from '@/shared/lib/lectura-fallida'

/**
 * El menú de un día con su motivo (2026-12-16): `menu_del_dia` da NULL tanto si el mes no tiene plantilla
 * publicada como si la tiene y ese día no hay menú, y el widget de la familia decía en los dos «no se ha
 * publicado el menú de este mes». Se distinguen leyendo la plantilla; un fallo de cualquiera de las dos
 * lecturas LANZA. Fixtures ficticios.
 */

type Fallo = { code: string; message: string } | null
const { estado } = vi.hoisted(() => ({
  estado: {
    rpc: { data: null as unknown, error: null as Fallo },
    plantilla: { data: null as unknown, error: null as Fallo },
    filtros: [] as Array<[string, unknown]>,
  },
}))

vi.mock('server-only', () => ({}))
vi.mock('@/shared/lib/logger', () => ({ logger: { warn: () => {} } }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async () => estado.rpc,
    from: (tabla: string) => {
      if (tabla !== 'plantillas_menu_mensual') throw new Error(`tabla inesperada: ${tabla}`)
      const c: Record<string, unknown> = {}
      c.select = () => c
      c.eq = (col: string, v: unknown) => {
        estado.filtros.push([col, v])
        return c
      }
      c.is = (col: string, v: unknown) => {
        estado.filtros.push([col, v])
        return c
      }
      c.maybeSingle = async () => estado.plantilla
      return c
    },
  }),
}))

const { getMenuDelDia } = await import('../get-menu-del-dia')

const MENU = {
  id: 'menu-demo',
  plantilla_id: 'plantilla-demo',
  fecha: '2026-12-16',
  desayuno: 'Desayuno demo',
  media_manana: null,
  comida_primero: 'Primero demo',
  comida_segundo: 'Segundo demo',
  comida_postre: null,
  merienda: 'Merienda demo',
}

beforeEach(() => {
  estado.rpc = { data: null, error: null }
  estado.plantilla = { data: null, error: null }
  estado.filtros = []
})

describe('getMenuDelDia', () => {
  it('con menú, lo devuelve y no lee la plantilla', async () => {
    estado.rpc = { data: MENU, error: null }
    const r = await getMenuDelDia('centro-demo', '2026-12-16')
    expect(r).toEqual({
      kind: 'menu',
      menu: {
        fecha: '2026-12-16',
        desayuno: 'Desayuno demo',
        media_manana: null,
        comida_primero: 'Primero demo',
        comida_segundo: 'Segundo demo',
        comida_postre: null,
        merienda: 'Merienda demo',
      },
    })
    expect(estado.filtros).toEqual([])
  })

  it('sin menú y sin plantilla publicada del mes: «sin_plantilla_publicada»', async () => {
    const r = await getMenuDelDia('centro-demo', '2026-12-16')
    // Premisa: la lectura fue la de la plantilla publicada de ese centro, mes y año, viva.
    expect(estado.filtros).toEqual([
      ['centro_id', 'centro-demo'],
      ['estado', 'publicada'],
      ['mes', 12],
      ['anio', 2026],
      ['deleted_at', null],
    ])
    expect(r).toEqual({ kind: 'sin_plantilla_publicada' })
  })

  it('sin menú y con plantilla publicada: «dia_sin_menu», no «sin publicar»', async () => {
    estado.plantilla = { data: { id: 'plantilla-demo' }, error: null }
    expect(await getMenuDelDia('centro-demo', '2026-12-16')).toEqual({ kind: 'dia_sin_menu' })
  })

  it('si falla la lectura de la plantilla, LANZA: no dice «sin publicar»', async () => {
    estado.plantilla = { data: null, error: { code: '57014', message: 'timeout' } }
    const e = await getMenuDelDia('centro-demo', '2026-12-16').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
  })

  it('si falla menu_del_dia, LANZA y no llega a leer la plantilla', async () => {
    estado.rpc = { data: null, error: { code: '57014', message: 'timeout' } }
    const e = await getMenuDelDia('centro-demo', '2026-12-16').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
    expect(estado.filtros).toEqual([])
  })
})
