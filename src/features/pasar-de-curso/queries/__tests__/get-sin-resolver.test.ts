import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

import { esLecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

const { getSinResolverCore } = await import('../get-sin-resolver')

/**
 * Lo que bloquea el cierre del pase de curso llega en un valor: los niños del centro (`ninos`) y las
 * matrículas de niños que ya no son del centro (`ajenas`, `20270214120000`). `total` cuenta los dos; si
 * no cuadra, o algo no tiene la forma, la lectura falla: nunca «nadie sin destino».
 */
const DESTINO = '11111111-1111-4111-8111-111111111111'
const NINO = '22222222-2222-4222-8222-222222222222'
const MATRICULA = '33333333-3333-4333-8333-333333333333'

function cliente(respuesta: { data: unknown; error: unknown }) {
  const rpc = vi.fn(async () => respuesta)
  return { c: { rpc } as unknown as SupabaseClient<Database>, rpc }
}

const ajena = { matricula_id: MATRICULA, aula: 'Aula Demo', fecha_alta: '2026-09-01' }

describe('getSinResolverCore', () => {
  it('separa los niños del centro de las matrículas ajenas, y pregunta por el destino', async () => {
    const { c, rpc } = cliente({ data: { total: 2, ninos: [NINO], ajenas: [ajena] }, error: null })
    const r = await getSinResolverCore(c, DESTINO)
    expect(rpc).toHaveBeenCalledWith('ninos_sin_resolver_rollover', { p_curso_destino_id: DESTINO })
    expect([...r.ninos]).toEqual([NINO])
    expect(r.ajenas).toEqual([ajena])
  })

  it('sin nada que bloquee: vacío, sin error', async () => {
    const { c } = cliente({ data: { total: 0, ninos: [], ajenas: [] }, error: null })
    const r = await getSinResolverCore(c, DESTINO)
    expect(r.ninos.size).toBe(0)
    expect(r.ajenas).toEqual([])
  })

  it.each([
    ['el total no es niños + ajenas', { total: 1, ninos: [NINO], ajenas: [ajena] }],
    [
      'falta la lista de ajenas (la respuesta de antes de la migración)',
      { total: 1, ninos: [NINO] },
    ],
    [
      'una ajena sin aula',
      { total: 1, ninos: [], ajenas: [{ matricula_id: MATRICULA, fecha_alta: '2026-09-01' }] },
    ],
    ['un niño que no es texto', { total: 1, ninos: [7], ajenas: [] }],
    ['sin respuesta', null],
  ])('%s → LecturaFallida', async (_que, data) => {
    const { c } = cliente({ data, error: null })
    const x = await getSinResolverCore(c, DESTINO).then(
      () => null,
      (e: unknown) => e
    )
    expect(esLecturaFallida(x), String(x)).toBe(true)
  })

  it('un error de la base → LecturaFallida', async () => {
    const { c } = cliente({ data: null, error: { code: '42501', message: 'no autorizado' } })
    const x = await getSinResolverCore(c, DESTINO).then(
      () => null,
      (e: unknown) => e
    )
    expect(esLecturaFallida(x), String(x)).toBe(true)
  })
})
