import { beforeEach, describe, expect, it, vi } from 'vitest'


import { resolverDesborde } from '../resolver-desborde'

/**
 * Censo C (B1, lista blanca, 2026-11-26): diferir el desborde de la BECA con una lectura o una escritura
 * caídas. Antes:
 *  - sin el desborde: «no hay un desborde pendiente»; sin los hijos: «no tiene hijos activos»; sin las
 *    líneas o los tramos: «no hay becas que repartir», o un reparto que dejaba fuera a quien no se leyó;
 *  - sin leer el cierre, el mes siguiente era «abierto» y se difería a un mes cerrado;
 *  - si los restos previos no se borraban, se insertaban los nuevos encima (dos descuentos);
 *  - si el efecto fallaba y el claim no se revertía, el desborde quedaba resuelto sin aplicar. Desde
 *    20270226120000 reclamar y aplicar son UNA transacción (`resolver_desborde_beca`): ese estado ya no existe, y
 *    aquí se mira qué le llega a la base y cómo se dice lo que contesta.
 * Cada bloque empieza por su premisa. Fixtures ficticios.
 */
const { estado } = vi.hoisted(() => ({
  estado: {
    filas: {} as Record<string, unknown>,
    falla: null as string | null,
    fallaEscritura: {} as Record<string, unknown>,
    escrituras: [] as string[],
    rpcs: [] as Array<{ nombre: string; args: unknown }>,
    respuestaRpc: { data: 1, error: null } as { data: unknown; error: unknown },
  },
}))

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/features/centros/contexto/roles-del-usuario', () => ({
  usuarioAdminEn: async () => 'u1',
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    rpc: async (nombre: string, args: unknown) => {
      estado.rpcs.push({ nombre, args })
      return estado.respuestaRpc
    },
    from: (tabla: string) => {
      let op = 'select'
      const responder = (una: boolean) => {
        if (op !== 'select') {
          const clave = `${op} ${tabla}`
          estado.escrituras.push(clave)
          const n = estado.escrituras.filter((e) => e === clave).length
          const err = estado.fallaEscritura[`${clave}#${n}`] ?? estado.fallaEscritura[clave] ?? null
          return { data: err ? null : { id: 'd1' }, error: err }
        }
        if (estado.falla === tabla)
          return { data: null, error: { code: 'XX000', message: 'caída' } }
        const v = estado.filas[tabla] ?? null
        if (una) return { data: Array.isArray(v) ? (v[0] ?? null) : v, error: null }
        return { data: v === null ? [] : Array.isArray(v) ? v : [v], error: null }
      }
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'is', 'in', 'not', 'order', 'limit']) c[m] = () => c
      c.insert = () => ((op = 'insert'), c)
      c.update = () => ((op = 'update'), c)
      c.delete = () => ((op = 'delete'), c)
      c.maybeSingle = async () => responder(true)
      c.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve(responder(false)).then(res, rej)
      return c
    },
  }),
}))

const RECIBO = '22222222-2222-4222-8222-222222222222'
const ERR = 'admin.cuotas.beca_comedor.desborde.errors'
const LECTURA_FALLIDA = { success: false, error: 'common.lectura_fallida' }
const diferir = () => resolverDesborde({ recibo_id: RECIBO, via: 'diferir', origen: 'beca' })

beforeEach(() => {
  estado.falla = null
  estado.fallaEscritura = {}
  estado.escrituras = []
  estado.rpcs = []
  estado.respuestaRpc = { data: 1, error: null }
  estado.filas = {
    // Un desborde de beca pendiente: la beca del niño (50 €) supera la cuota en 10 €.
    beca_comedor_desborde: [
      {
        id: 'd1',
        centro_id: 'c1',
        recibo_id: RECIBO,
        familia_id: 'f1',
        anio: 2026,
        mes: 11,
        exceso_centimos: 1000,
        estado: 'pendiente',
        origen: 'beca',
      },
    ],
    cierre_mensual: null, // diciembre abierto
    ninos: [{ id: 'n1' }],
    lineas_recibo: [{ beca_tramo_id: 't1' }],
    beca_comedor_tramo: [{ nino_id: 'n1', importe_centimos: 5000, curso_academico_id: 'curso-1' }],
  }
})

describe('diferir el desborde de la beca', () => {
  it('premisa: con todo leído, manda el reparto a la base en una sola llamada y no escribe nada por su cuenta', async () => {
    expect(await diferir()).toEqual({ success: true, data: { via: 'diferir', n: 1 } })
    expect(estado.rpcs).toEqual([
      {
        nombre: 'resolver_desborde_beca',
        args: {
          p_desborde_id: 'd1',
          p_via: 'diferir',
          p_restos: [{ nino_id: 'n1', curso_academico_id: 'curso-1', importe_centimos: 1000 }],
        },
      },
    ])
    expect(estado.escrituras).toEqual([])
  })

  it('premisa del cierre: con el mes siguiente cerrado, no difiere', async () => {
    estado.filas.cierre_mensual = { id: 'cierre-dic' }
    expect(await diferir()).toEqual({ success: false, error: `${ERR}.mes_siguiente_cerrado` })
  })

  it.each([
    'beca_comedor_desborde',
    'cierre_mensual',
    'ninos',
    'lineas_recibo',
    'beca_comedor_tramo',
  ])('con %s caída: no da un motivo falso ni difiere a ciegas, y no escribe', async (tabla) => {
    estado.falla = tabla
    expect(await diferir()).toEqual(LECTURA_FALLIDA)
    expect(estado.escrituras).toEqual([])
    expect(estado.rpcs).toEqual([])
  })

  it.each([
    ['ya_resuelto', `${ERR}.ya_resuelto`],
    ['mes_siguiente_cerrado', `${ERR}.mes_siguiente_cerrado`],
    ['sin_hijos', `${ERR}.sin_hijos`],
    ['descuadre', `${ERR}.descuadre`],
    ['no_existe', `${ERR}.no_existe`],
  ])('la base contesta %s: se dice ese motivo, y nada quedó a medias', async (hint, clave) => {
    estado.respuestaRpc = { data: null, error: { code: 'P0001', message: 'x', hint } }
    expect(await diferir()).toEqual({ success: false, error: clave })
    expect(estado.escrituras).toEqual([])
  })

  it('42501 de la base: no autorizado; otro fallo sin HINT: no se pudo guardar', async () => {
    estado.respuestaRpc = { data: null, error: { code: '42501', message: 'no autorizado' } }
    expect(await diferir()).toEqual({ success: false, error: `${ERR}.no_autorizado` })
    estado.respuestaRpc = { data: null, error: { code: 'XX000', message: 'caída' } }
    expect(await diferir()).toEqual({ success: false, error: `${ERR}.save_failed` })
  })
})
