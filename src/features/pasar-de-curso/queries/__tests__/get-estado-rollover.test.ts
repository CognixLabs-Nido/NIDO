import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

import { esLecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

const { getEstadoRolloverCore } = await import('../get-estado-rollover')
const { construirFilasRollover } = await import('../../lib/proponer')

/**
 * Censo C (re-clasificación 168 y los F1/F2 de get-estado-rollover, 2026-11-26): el estado del pase de curso decide
 * qué matrículas propone `proponerMatriculas` y si `confirmarRollover` da el curso por completo. Una lectura caída
 * era «Curso destino no encontrado» o una lista vacía. Ahora cada una lanza `LecturaFallida`, y las acciones lo
 * convierten en «no se pudo leer» (`falloDeLectura`).
 */
const DESTINO = '11111111-1111-4111-8111-111111111111'
const ORIGEN = '22222222-2222-4222-8222-222222222222'
const CENTRO = '33333333-3333-4333-8333-333333333333'
const AULA = '44444444-4444-4444-8444-444444444444'

type Paso =
  | 'destino'
  | 'origen'
  | 'aulas_destino'
  | 'ninos_activos'
  | 'nombres_aula'
  | 'pendientes'
  | 'finaliza'

// Las lecturas, en el orden en que las hace la consulta, con lo que contesta cada una si va bien.
const BIEN: Record<Paso, unknown> = {
  destino: { id: DESTINO, nombre: '2027-28', estado: 'planificado', centro_id: CENTRO },
  origen: { id: ORIGEN, nombre: '2026-27' },
  aulas_destino: [
    { aula_id: AULA, tramo_edad: [2025], capacidad: 10, aula: { nombre: 'Sol', deleted_at: null } },
  ],
  ninos_activos: [
    {
      nino_id: 'n1',
      nombre: 'Niño Demo 1',
      apellidos: null,
      fecha_nacimiento: '2025-01-01',
      aula_origen_id: AULA,
    },
  ],
  nombres_aula: [{ id: AULA, nombre: 'Sol' }],
  pendientes: [{ nino_id: 'n1', aula_id: AULA }],
  finaliza: [],
}
const ORDEN: Paso[] = [
  'destino',
  'origen',
  'aulas_destino',
  'ninos_activos',
  'nombres_aula',
  'pendientes',
  'finaliza',
]

// `corta`: esa lectura llega sin error con una fila menos que su recuento exacto (el `max_rows` de la API).
// Las llamadas a funciones, con su nombre, sus argumentos y sus opciones.
const llamadasRpc: Array<{ fn: string; args: unknown; opciones: unknown }> = []

function cliente(falla: Paso | null, sinDestino = false, corta: Paso | null = null) {
  let i = 0
  llamadasRpc.length = 0
  const from = () => {
    const paso = ORDEN[i++]!
    const data = paso === 'destino' && sinDestino ? null : BIEN[paso]
    const count = Array.isArray(data) ? data.length + (paso === corta ? 1 : 0) : null
    const r =
      paso === falla
        ? { data: null, error: { code: 'XX000', message: `caída: ${paso}` }, count: null }
        : { data, error: null, count }
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'is', 'in']) b[m] = () => b
    b.maybeSingle = () => Promise.resolve(r)
    b.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve(r).then(ok, ko)
    return b
  }
  // «Niños activos» sale de una función (D11, 20270219120000): sirve el mismo paso en su orden.
  const rpc = (fn: string, args: unknown, opciones: unknown) => {
    llamadasRpc.push({ fn, args, opciones })
    return from()
  }
  return { from, rpc } as unknown as SupabaseClient<Database>
}

describe('getEstadoRolloverCore · una lectura caída no es «no hay»', () => {
  it('control: todo bien → el estado, con sus pendientes', async () => {
    const e = await getEstadoRolloverCore(cliente(null), DESTINO)
    expect(e?.cursoOrigen).toEqual({ id: ORIGEN, nombre: '2026-27' })
    expect(e?.pendientes).toEqual([{ nino_id: 'n1', aula_id: AULA }])
    expect(e?.ninosActivos.map((n) => n.aula_origen_nombre)).toEqual(['Sol'])
    expect(e?.ninosActivos.map((n) => [n.nino_id, n.nombre, n.aula_origen_id])).toEqual([
      ['n1', 'Niño Demo 1', AULA],
    ])
  })

  it('los niños activos salen de la función del curso de origen, con el recuento exacto', async () => {
    await getEstadoRolloverCore(cliente(null), DESTINO)
    expect(llamadasRpc).toEqual([
      { fn: 'ninos_activos_del_curso', args: { p_curso_id: ORIGEN }, opciones: { count: 'exact' } },
    ])
  })

  it('el destino que no existe (sin error) → null', async () => {
    expect(await getEstadoRolloverCore(cliente(null, true), DESTINO)).toBeNull()
  })

  for (const paso of ORDEN) {
    it(`si falla ${paso} → LecturaFallida, no null ni una lista vacía`, async () => {
      const e = await getEstadoRolloverCore(cliente(paso), DESTINO).then(
        () => null,
        (x: unknown) => x
      )
      expect(esLecturaFallida(e), String(e)).toBe(true)
    })
  }
})

// Medido el 2026-11-28: con más filas que `max_rows`, la lectura llega cortada y SIN error. Las tres de las que
// sale qué se propone y quién se pinta sin destino piden el recuento exacto; si no coincide, no se sigue.
describe('getEstadoRolloverCore · una lectura cortada no es completa', () => {
  for (const paso of ['ninos_activos', 'pendientes', 'finaliza'] as const) {
    it(`si ${paso} llega con menos filas que su recuento → LecturaFallida`, async () => {
      const e = await getEstadoRolloverCore(cliente(null, false, paso), DESTINO).then(
        () => null,
        (x: unknown) => x
      )
      expect(esLecturaFallida(e), String(e)).toBe(true)
      expect(String(e)).toContain('cortada')
    })
  }
})

// Decisión del 2026-12-01: la función no ordena; la pantalla no puede cambiar de orden entre recargas. El orden que
// ve la directora es apellidos, nombre e id, venga como venga de la base.
describe('getEstadoRolloverCore · el orden que ve la pantalla', () => {
  const fila = (nino_id: string, apellidos: string | null, nombre: string) => ({
    nino_id,
    nombre,
    apellidos,
    fecha_nacimiento: '2025-01-01',
    aula_origen_id: AULA,
  })
  const DE_LA_BASE = [
    fila('n2', 'Álvarez Demo', 'Ana'),
    fila('n4', 'Zubiri Demo', 'Ana'),
    fila('n5', null, 'Carla'),
    fila('n1', 'Álvarez Demo', 'Ana'),
    fila('n3', 'Álvarez Demo', 'Bea'),
  ]
  const ESPERADO = ['n5', 'n1', 'n2', 'n3', 'n4']

  for (const [como, filas] of [
    ['en un orden', DE_LA_BASE],
    ['en el orden contrario', [...DE_LA_BASE].reverse()],
  ] as const) {
    it(`la base las devuelve ${como}: las filas de la pantalla salen igual`, async () => {
      const antes = BIEN.ninos_activos
      BIEN.ninos_activos = filas
      try {
        const e = await getEstadoRolloverCore(cliente(null), DESTINO)
        // Premisa: las filas salen de la función, en un orden que NO es el de la pantalla.
        expect(llamadasRpc.map((l) => l.fn)).toEqual(['ninos_activos_del_curso'])
        expect(filas.map((f) => f.nino_id)).not.toEqual(ESPERADO)
        const pantalla = construirFilasRollover(
          e!.ninosActivos,
          new Map(e!.ninosActivos.map((n) => [n.nino_id, AULA])),
          new Set(),
          new Set()
        )
        expect(pantalla.map((f) => f.nino_id)).toEqual(ESPERADO)
      } finally {
        BIEN.ninos_activos = antes
      }
    })
  }
})
