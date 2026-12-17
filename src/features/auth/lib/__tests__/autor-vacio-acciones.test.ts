import {
  AuthRetryableFetchError,
  AuthApiError,
  AuthSessionMissingError,
} from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Los 6 que escribían con el autor a NULL (2026-12-17). Con Auth caído, `getUser` da `user: null` y la acción
 * hacía `userId ?? null` y escribía igual; la base lo deja pasar (autor-vacio.rls.test.ts): la asistencia
 * perdía su autor y la ausencia no la podía cancelar quien la puso. Ahora: sin saber quién es, no se toca la
 * base. Con las clases de error de auth-js de verdad. Fixtures ficticios.
 */
const U = '00000000-0000-4000-8000-0000000000aa'
const CENTRO = '00000000-0000-4000-8000-000000000001'
const NINO = '00000000-0000-4000-8000-000000000002'
const bd = vi.hoisted(() => ({
  auth: 'ok' as 'ok' | 'red' | '500' | 'sin-sesion',
  tablas: [] as string[],
  escrituras: [] as Array<{ tabla: string; op: string; filas: Record<string, unknown>[] }>,
}))

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/shared/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        if (bd.auth === 'red')
          return { data: { user: null }, error: new AuthRetryableFetchError('fetch failed', 0) }
        if (bd.auth === '500')
          return { data: { user: null }, error: new AuthApiError('x', 500, undefined) }
        if (bd.auth === 'sin-sesion')
          return { data: { user: null }, error: new AuthSessionMissingError() }
        return { data: { user: { id: U } }, error: null }
      },
    },
    from: (tabla: string) => {
      bd.tablas.push(tabla)
      const fin = { data: [], error: null, count: 1 }
      const c: Record<string, unknown> = {
        then: (res: (v: unknown) => unknown) => Promise.resolve(fin).then(res),
        single: async () => ({ data: { id: 'id-1' }, error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
      }
      for (const m of ['select', 'eq', 'in', 'is', 'order', 'limit']) c[m] = () => c
      for (const op of ['insert', 'upsert', 'update']) {
        c[op] = (filas: Record<string, unknown> | Record<string, unknown>[]) => {
          bd.escrituras.push({ tabla, op, filas: Array.isArray(filas) ? filas : [filas] })
          return c
        }
      }
      return c
    },
  }),
}))

const { batchUpsertAsistencias } =
  await import('@/features/asistencia/actions/batch-upsert-asistencias')
const { upsertAsistencia } = await import('@/features/asistencia/actions/upsert-asistencia')
const { crearAusencia } = await import('@/features/ausencias/actions/crear-ausencia')
const { aplicarTipoARango } =
  await import('@/features/calendario-centro/actions/aplicar-tipo-a-rango')
const { upsertDiaCentro } = await import('@/features/calendario-centro/actions/upsert-dia-centro')
const { crearPlantillaMensual } = await import('@/features/menus/actions/crear-plantilla-mensual')

const ASIS = { estado: 'presente' as const, hora_llegada: '09:00', observaciones: null }
const CASOS: Array<[string, string, () => Promise<{ success: boolean }>]> = [
  [
    'batchUpsertAsistencias',
    'registrada_por',
    () =>
      batchUpsertAsistencias({ fecha: '2026-12-17', items: [{ nino_id: NINO, asistencia: ASIS }] }),
  ],
  ['upsertAsistencia', 'registrada_por', () => upsertAsistencia(NINO, '2026-12-17', ASIS)],
  [
    'crearAusencia',
    'reportada_por',
    () =>
      crearAusencia({
        nino_id: NINO,
        fecha_inicio: '2026-12-17',
        fecha_fin: '2026-12-17',
        motivo: 'enfermedad',
        descripcion: null,
      }),
  ],
  [
    'aplicarTipoARango',
    'creado_por',
    () =>
      aplicarTipoARango({
        centro_id: CENTRO,
        desde: '2026-12-24',
        hasta: '2026-12-26',
        tipo: 'festivo',
        observaciones: null,
      }),
  ],
  [
    'upsertDiaCentro',
    'creado_por',
    () =>
      upsertDiaCentro({
        centro_id: CENTRO,
        fecha: '2026-12-08',
        tipo: 'festivo',
        observaciones: null,
      }),
  ],
  [
    'crearPlantillaMensual',
    'creada_por',
    () => crearPlantillaMensual({ centro_id: CENTRO, mes: 1, anio: 2027 }),
  ],
]

beforeEach(() => {
  bd.auth = 'ok'
  bd.tablas = []
  bd.escrituras = []
})

describe.each(CASOS)('%s', (_nombre, columna, llamar) => {
  it(`premisa: con Auth contestando, escribe con ${columna} = quien es`, async () => {
    const r = await llamar()
    expect(r.success).toBe(true)
    const conAutor = bd.escrituras.flatMap((e) => e.filas).filter((f) => columna in f)
    expect(conAutor.length).toBeGreaterThan(0)
    expect(conAutor.every((f) => f[columna] === U)).toBe(true)
  })

  it.each(['red', '500'] as const)(
    'Auth no contesta (%s): «no se ha podido leer» y NO toca la base',
    async (modo) => {
      bd.auth = modo
      expect(await llamar()).toEqual({ success: false, error: 'common.lectura_fallida' })
      expect(bd.escrituras).toEqual([])
      expect(bd.tablas).toEqual([])
    }
  )

  it('sin sesión de verdad: «Debes iniciar sesión.» y NO toca la base', async () => {
    bd.auth = 'sin-sesion'
    expect(await llamar()).toEqual({
      success: false,
      error: 'auth.invitation.errors.unauthenticated',
    })
    expect(bd.escrituras).toEqual([])
  })
})
