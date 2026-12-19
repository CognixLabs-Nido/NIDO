import { beforeEach, describe, expect, it, vi } from 'vitest'

import { esLecturaFallida } from '@/shared/lib/lectura-fallida'

/**
 * El menú de un día con su motivo, en UNA lectura (decisiones del 2026-12-19): `menu_del_dia_con_motivo` dice
 * «menú», «sin plantilla publicada» o «día sin menú», y la app ya no lee la plantilla con la sesión. Un error, o
 * una respuesta sin la forma esperada, LANZA: nunca sale «no hay». Que la función no pase por la RLS lo mide
 * `menu-del-dia-con-motivo.rls.test.ts`; lo que pinta la pantalla, `e2e/pantallas/`. Fixtures ficticios.
 */

type Fallo = { code: string; message: string } | null
const { estado } = vi.hoisted(() => ({
  estado: {
    rpc: { data: null as unknown, error: null as Fallo },
    llamadas: [] as Array<[string, unknown]>,
  },
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (fn: string, args: unknown) => {
      estado.llamadas.push([fn, args])
      return estado.rpc
    },
    from: (tabla: string) => {
      throw new Error(`no lee tablas con la sesión: ${tabla}`)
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
  estado.llamadas = []
})

describe('getMenuDelDia', () => {
  it('pregunta a menu_del_dia_con_motivo por ese centro y ese día', async () => {
    estado.rpc = { data: { motivo: 'sin_plantilla_publicada', menu: null }, error: null }
    await getMenuDelDia('centro-demo', '2026-12-16')
    expect(estado.llamadas).toEqual([
      ['menu_del_dia_con_motivo', { p_centro_id: 'centro-demo', p_fecha: '2026-12-16' }],
    ])
  })

  it('con menú, lo devuelve', async () => {
    estado.rpc = { data: { motivo: 'menu', menu: MENU }, error: null }
    expect(await getMenuDelDia('centro-demo', '2026-12-16')).toEqual({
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
  })

  it('«sin_plantilla_publicada» y «dia_sin_menu», cada uno el suyo', async () => {
    estado.rpc = { data: { motivo: 'sin_plantilla_publicada', menu: null }, error: null }
    expect(await getMenuDelDia('centro-demo', '2026-12-16')).toEqual({
      kind: 'sin_plantilla_publicada',
    })
    estado.rpc = { data: { motivo: 'dia_sin_menu', menu: null }, error: null }
    expect(await getMenuDelDia('centro-demo', '2026-12-16')).toEqual({ kind: 'dia_sin_menu' })
  })

  it('si la función falla (42501 incluido), LANZA: no dice «sin publicar»', async () => {
    estado.rpc = { data: null, error: { code: '42501', message: 'no autorizado' } }
    const e = await getMenuDelDia('centro-demo', '2026-12-16').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
  })

  it.each([
    ['null', null],
    ['motivo desconocido', { motivo: 'otro', menu: null }],
    ['«menú» sin fila', { motivo: 'menu', menu: null }],
    ['«menú» de otro día', { motivo: 'menu', menu: { ...MENU, fecha: '2026-12-17' } }],
    ['«sin plantilla» con fila', { motivo: 'sin_plantilla_publicada', menu: MENU }],
  ])('una respuesta sin la forma esperada (%s) LANZA', async (_, data) => {
    estado.rpc = { data, error: null }
    const e = await getMenuDelDia('centro-demo', '2026-12-16').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
  })
})
