import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { cursoDeTest } from './curso-de-test'
import { clienteConFallos, type SesionConFallos } from './lectura-fallida'
import {
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestFamilia,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
  FECHA_INCORPORACION_DE_TEST,
} from './setup'

/**
 * Medición (2026-11-28) del pase de curso con una lectura caída, antes de tocarlo. La admin decide quién sigue
 * con las acciones reales y con su sesión; lo único simulado es la lectura que falla. Fixtures ficticios.
 * Predicciones: ~/nido-logs/18/cerrar-curso/PREDICCION.md.
 */
const fallos = vi.hoisted(
  (): SesionConFallos => ({
    actual: null,
    fallaTabla: null,
    fallaRpc: null,
    fallidas: 0,
    fallaSoloLaN: null,
    vistas: 0,
  })
)
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => clienteConFallos(fallos),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

const { confirmarRollover } = await import('@/features/pasar-de-curso/actions/confirmar-rollover')
const { asignarAulaPropuesta } =
  await import('@/features/pasar-de-curso/actions/asignar-aula-propuesta')
const { marcarFinaliza } = await import('@/features/pasar-de-curso/actions/marcar-finaliza')
const { getEstadoRolloverCore } =
  await import('@/features/pasar-de-curso/queries/get-estado-rollover')

const { inicio: ALTA } = cursoDeTest()

interface Escenario {
  centroId: string
  salienteId: string
  destinoId: string
  aulaDestinoId: string
  A: string
  B: string
  C: string
}

let admin: TestUser
let cAdmin: SupabaseClient<Database>
const centros: string[] = []

const sinFallos = () => {
  fallos.actual = cAdmin
  fallos.fallaTabla = null
  fallos.fallaRpc = null
  fallos.fallidas = 0
  fallos.fallaSoloLaN = null
  fallos.vistas = 0
}

async function nino(centroId: string, aulaId: string, salienteId: string, nombre: string) {
  const familiaId = await createTestFamilia(centroId)
  const { data, error } = await serviceClient
    .from('ninos')
    .insert({
      centro_id: centroId,
      familia_id: familiaId,
      nombre,
      primer_apellido: 'Lectura Caida',
      fecha_nacimiento: '2024-03-15',
      fecha_incorporacion: FECHA_INCORPORACION_DE_TEST,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`niño: ${error?.message}`)
  const m = await serviceClient.from('matriculas').insert({
    nino_id: data.id,
    aula_id: aulaId,
    curso_academico_id: salienteId,
    fecha_alta: ALTA,
  })
  if (m.error) throw new Error(`matrícula: ${m.error.message}`)
  return data.id
}

/** Centro con A continúa, B finaliza, C sin resolver; lo decide la admin con las acciones reales. */
async function escenario(resolverC = false): Promise<Escenario> {
  sinFallos()
  const centro = await createTestCentro('Centro Lectura Caida')
  centros.push(centro.id)
  await asignarRol(admin.id, centro.id, 'admin')
  const saliente = await createTestCurso(centro.id, 'activo')
  const destino = await createTestCurso(centro.id, 'planificado')
  const aulaS = await createTestAula(centro.id, saliente.id)
  const aulaD = await createTestAula(centro.id, destino.id)
  const A = await nino(centro.id, aulaS.id, saliente.id, 'Nino A')
  const B = await nino(centro.id, aulaS.id, saliente.id, 'Nino B')
  const C = await nino(centro.id, aulaS.id, saliente.id, 'Nino C')
  const a = await asignarAulaPropuesta({
    curso_destino_id: destino.id,
    nino_id: A,
    aula_id: aulaD.id,
  })
  expect(a.success, 'premisa: la admin propone a A').toBe(true)
  const b = await marcarFinaliza({ curso_destino_id: destino.id, nino_id: B })
  expect(b.success, 'premisa: la admin marca a B como «finaliza»').toBe(true)
  if (resolverC) {
    const c = await asignarAulaPropuesta({
      curso_destino_id: destino.id,
      nino_id: C,
      aula_id: aulaD.id,
    })
    expect(c.success, 'premisa: la admin propone a C').toBe(true)
  }
  const e = await getEstadoRolloverCore(cAdmin, destino.id)
  expect(e?.ninosActivos.map((n) => n.nino_id).sort(), 'premisa: tres activos').toEqual(
    [A, B, C].sort()
  )
  expect(e?.pendientes.map((p) => p.nino_id).sort()).toEqual((resolverC ? [A, C] : [A]).sort())
  expect(e?.finalizados).toEqual([B])
  return {
    centroId: centro.id,
    salienteId: saliente.id,
    destinoId: destino.id,
    aulaDestinoId: aulaD.id,
    A,
    B,
    C,
  }
}

/** Lo que hay después: estado de los cursos y matrículas activas de cada niño. */
async function foto(e: Escenario) {
  const { data: cursos } = await serviceClient
    .from('cursos_academicos')
    .select('id, estado')
    .in('id', [e.salienteId, e.destinoId])
  const estado = (id: string) => cursos?.find((c) => c.id === id)?.estado
  const porNino = async (id: string) => {
    const { data: mats } = await serviceClient
      .from('matriculas')
      .select('curso_academico_id, estado, motivo_baja')
      .eq('nino_id', id)
      .is('deleted_at', null)
    const { data: n } = await serviceClient.from('ninos').select('deleted_at').eq('id', id).single()
    return {
      activas: (mats ?? [])
        .filter((m) => m.estado === 'activa')
        .map((m) => (m.curso_academico_id === e.salienteId ? 'saliente' : 'destino')),
      bajaSaliente:
        (mats ?? []).find((m) => m.curso_academico_id === e.salienteId && m.estado === 'baja')
          ?.motivo_baja ?? null,
      archivado: n?.deleted_at != null,
    }
  }
  return {
    saliente: estado(e.salienteId),
    destino: estado(e.destinoId),
    A: await porNino(e.A),
    B: await porNino(e.B),
    C: await porNino(e.C),
  }
}

const INTACTO = (f: Awaited<ReturnType<typeof foto>>) => {
  expect(f.saliente).toBe('activo')
  expect(f.destino).toBe('planificado')
  for (const k of ['A', 'B', 'C'] as const) {
    expect(f[k].activas, `${k} sigue activa en el saliente`).toEqual(['saliente'])
    expect(f[k].archivado).toBe(false)
  }
}

beforeAll(async () => {
  admin = await createTestUser({ nombre: 'Admin Lectura Caida' })
  cAdmin = await clientFor(admin)
}, 60_000)

afterAll(async () => {
  for (const id of centros) await deleteTestCentro(id)
  await deleteTestUser(admin.id)
}, 180_000)

describe('pase de curso con una lectura caída (medición)', () => {
  it('C0 · control del gate: con C sin resolver no se confirma y nada cambia', async () => {
    const e = await escenario()
    const r = await confirmarRollover({ curso_destino_id: e.destinoId })
    const f = await foto(e)
    console.warn('MEDIDA C0', JSON.stringify(r), JSON.stringify(f))
    expect(r).toEqual({ success: false, error: 'rollover.errors.incompletos' })
    INTACTO(f)
  })

  const LECTURAS: Array<[string, string, number]> = [
    ['C1', 'cursos_academicos', 1],
    ['C2', 'cursos_academicos', 2],
    ['C3', 'aulas_curso', 1],
    ['C4', 'matriculas', 1],
    ['C5', 'matriculas', 2],
    ['C6', 'rollover_finaliza', 1],
    ['C7', 'roles_usuario', 1],
    ['C7b', 'aulas', 1],
  ]
  for (const [clave, tabla, n] of LECTURAS) {
    it(`${clave} · la lectura ${n}.ª de ${tabla} falla: qué contesta y qué se da de baja`, async () => {
      const e = await escenario()
      fallos.fallaTabla = tabla
      fallos.fallaSoloLaN = n
      fallos.vistas = 0
      fallos.fallidas = 0
      const r = await confirmarRollover({ curso_destino_id: e.destinoId })
      const entro = fallos.fallidas
      sinFallos()
      const f = await foto(e)
      console.warn(`MEDIDA ${clave} ${tabla}#${n}`, entro, JSON.stringify(r), JSON.stringify(f))
      expect(entro, `premisa ${clave}: la lectura falló de verdad`).toBe(1)
      expect(r.success).toBe(false)
      INTACTO(f)
    })
  }

  it('C8/C9 · la función con C sin resolver: qué contesta, qué le pasa a C y qué ve la directora', async () => {
    const e = await escenario()
    const { data, error } = await cAdmin.rpc('cerrar_curso', { p_curso_destino_id: e.destinoId })
    const f = await foto(e)
    // Lo que ve la directora en el curso nuevo: los niños con matrícula activa del curso activo.
    const { data: visibles } = await cAdmin
      .from('matriculas')
      .select('nino_id')
      .eq('curso_academico_id', e.destinoId)
      .eq('estado', 'activa')
    console.warn(
      'MEDIDA C8',
      JSON.stringify({ error: error?.message ?? null, data }),
      JSON.stringify(f),
      JSON.stringify((visibles ?? []).map((v) => [e.A, e.B, e.C].indexOf(v.nino_id)))
    )
    expect(error).toBeNull()
    expect(f.C).toEqual({ activas: [], bajaSaliente: 'pasa de curso', archivado: false })
    expect(f.A.activas).toEqual(['destino'])
    expect(f.B.archivado).toBe(true)
    expect((visibles ?? []).map((v) => v.nino_id)).not.toContain(e.C)
  })

  it('C10 · control positivo: con todos resueltos, el pase de curso funciona', async () => {
    const e = await escenario(true)
    const r = await confirmarRollover({ curso_destino_id: e.destinoId })
    const f = await foto(e)
    console.warn('MEDIDA C10', JSON.stringify(r), JSON.stringify(f))
    expect(r).toEqual({ success: true, data: undefined })
    expect(f.saliente).toBe('cerrado')
    expect(f.destino).toBe('activo')
    expect(f.A.activas).toEqual(['destino'])
    expect(f.C.activas).toEqual(['destino'])
    expect(f.B.archivado).toBe(true)
  })
})
