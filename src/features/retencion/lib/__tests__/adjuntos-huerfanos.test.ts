// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

/**
 * El barrido de huérfanos de los 8 buckets (censo C, #549): quién avisa y quién cuenta (decisión de Jose
 * del 2026-11-26) y que un borrado que falla avise SIEMPRE. Cada aviso tiene su caso en contra: el mismo
 * montaje sin la causa no avisa. Fixtures ficticios; las rutas no salen en ningún aviso.
 */
vi.mock('server-only', () => ({}))
const { errores } = vi.hoisted(() => ({ errores: [] as unknown[][] }))
vi.mock('@/shared/lib/logger', () => ({
  logger: {
    error: (...a: unknown[]) => errores.push(a),
    warn: () => undefined,
    info: () => undefined,
  },
}))
vi.mock('@/lib/supabase/admin', () => ({ createServiceRoleClient: () => null }))

const { barrerAdjuntosHuerfanos } = await import('../adjuntos-huerfanos')

type Fila = { bucket: string | null; ruta: string | null }

function montar(o: {
  listas: (Fila[] | 'falla')[]
  /** Por bucket, lo que `remove` devuelve: 'todo', 'nada' (sin error), o 'error'. */
  borra?: Record<string, 'todo' | 'nada' | 'error'>
}) {
  let n = 0
  const borrados: [string, string[]][] = []
  const service = {
    rpc: async () => {
      const l = o.listas[Math.min(n++, o.listas.length - 1)]
      return l === 'falla' ? { data: null, error: { message: 'caída' } } : { data: l, error: null }
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (rutas: string[]) => {
          borrados.push([bucket, rutas])
          const modo = o.borra?.[bucket] ?? 'todo'
          if (modo === 'error') return { data: null, error: { message: 'storage caído' } }
          return { data: modo === 'todo' ? rutas.map((name) => ({ name })) : [], error: null }
        },
      }),
    },
  } as unknown as SupabaseClient<Database>
  return { service, borrados }
}

const avisos = (patron: RegExp) =>
  errores.filter((a) => typeof a[0] === 'string' && patron.test(a[0]))

beforeEach(() => {
  errores.length = 0
})

const DNI = { bucket: 'dni-tutores', ruta: 'c-1/n-1/dni-viejo.pdf' }
const AVATAR = { bucket: 'usuarios-fotos', ruta: 'u-1/viejo.jpg' }

describe('barrerAdjuntosHuerfanos', () => {
  it('un huérfano de un bucket que avisa: avisa, con el bucket y el número, sin la ruta', async () => {
    const { service } = montar({ listas: [[DNI]] })
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    const a = avisos(/datos personales/)
    expect(a).toHaveLength(1)
    expect(a[0][1]).toEqual({ 'dni-tutores': 1 })
    expect(JSON.stringify(errores)).not.toContain(DNI.ruta)
    expect(r.porBucket?.['dni-tutores']).toEqual({ huerfanos: 1, borrados: 1, fallidos: 0 })
  })

  it('en contra: un huérfano de un bucket que solo cuenta no avisa (y se borra igual)', async () => {
    const { service, borrados } = montar({ listas: [[AVATAR]] })
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    expect(errores).toHaveLength(0)
    expect(borrados).toEqual([['usuarios-fotos', [AVATAR.ruta]]])
    expect(r.porBucket?.['usuarios-fotos']).toEqual({ huerfanos: 1, borrados: 1, fallidos: 0 })
  })

  it('en simulación avisa de los que avisan y no borra nada', async () => {
    const { service, borrados } = montar({ listas: [[DNI, AVATAR]] })
    const r = await barrerAdjuntosHuerfanos({ dryRun: true }, service)
    expect(avisos(/datos personales/)).toHaveLength(1)
    expect(borrados).toHaveLength(0)
    expect(r.porBucket?.['dni-tutores'].borrados).toBe(0)
  })

  it('un borrado que da error avisa SIEMPRE, también en un bucket que solo cuenta', async () => {
    const { service } = montar({
      listas: [[AVATAR], [AVATAR]],
      borra: { 'usuarios-fotos': 'error' },
    })
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    const a = avisos(/no pudo borrar/)
    expect(a).toHaveLength(1)
    expect(a[0][1]).toEqual({ 'usuarios-fotos': 1 })
    expect(r.porBucket?.['usuarios-fotos']).toEqual({ huerfanos: 1, borrados: 0, fallidos: 1 })
  })

  it('un borrado sin error que no borró (el fichero sigue en la lista) también es un fallo', async () => {
    const { service } = montar({
      listas: [[AVATAR], [AVATAR]],
      borra: { 'usuarios-fotos': 'nada' },
    })
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    expect(avisos(/no pudo borrar/)).toHaveLength(1)
    expect(r.porBucket?.['usuarios-fotos'].fallidos).toBe(1)
  })

  it('en contra: si no volvió en la respuesta pero ya no está en la lista, está borrado y no avisa', async () => {
    const { service } = montar({ listas: [[AVATAR], []], borra: { 'usuarios-fotos': 'nada' } })
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    expect(errores).toHaveLength(0)
    expect(r.porBucket?.['usuarios-fotos']).toEqual({ huerfanos: 1, borrados: 1, fallidos: 0 })
  })

  it('si la segunda lista no se puede leer, lo no confirmado cuenta como fallo', async () => {
    const { service } = montar({ listas: [[AVATAR], 'falla'], borra: { 'usuarios-fotos': 'nada' } })
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    expect(avisos(/no pudo borrar/)).toHaveLength(1)
    expect(r.porBucket?.['usuarios-fotos'].fallidos).toBe(1)
  })

  it('si no se puede listar: avisa y devuelve NULL, nunca «cero huérfanos»', async () => {
    const { service, borrados } = montar({ listas: ['falla'] })
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    expect(r.porBucket).toBeNull()
    expect(avisos(/no se pudieron listar/)).toHaveLength(1)
    expect(borrados).toHaveLength(0)
  })

  it('en contra: sin huérfanos, ceros en los 8 y ningún aviso', async () => {
    const { service } = montar({ listas: [[]] })
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    expect(errores).toHaveLength(0)
    expect(Object.keys(r.porBucket ?? {})).toHaveLength(8)
    expect(Object.values(r.porBucket ?? {}).every((x) => x.huerfanos === 0)).toBe(true)
  })

  it('una fila de un bucket que no es de los 8 no se borra desde aquí', async () => {
    const { service, borrados } = montar({ listas: [[{ bucket: 'mandato-sepa', ruta: 'x.pdf' }]] })
    await barrerAdjuntosHuerfanos({ dryRun: false }, service)
    expect(borrados).toHaveLength(0)
  })
})
