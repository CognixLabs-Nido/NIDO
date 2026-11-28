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
 * Medición (2026-11-28), segunda tanda del pase de curso: (1) quién llega a `cerrar_curso` por RPC con su sesión,
 * y (2) si una lectura del gate puede devolver MENOS filas de las que hay, sin error, por el límite de filas de la
 * API (`max_rows`), y con ello dar por resuelto a quien no vio. Un centro por caso, en la base efímera del CI
 * (volumen: nunca en producción). Los niños, sus matrículas y las propuestas del destino se montan con el servicio
 * por volumen; lo medido (la lectura del gate y `confirmarRollover`) corre con la sesión de la admin. Fixtures
 * ficticios. Predicciones: ~/nido-logs/18/cerrar-curso/PREDICCION-2.md.
 */
const fallos = vi.hoisted(
  (): SesionConFallos => ({ actual: null, fallaTabla: null, fallaRpc: null, fallidas: 0 })
)
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => clienteConFallos(fallos),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

const { confirmarRollover } = await import('@/features/pasar-de-curso/actions/confirmar-rollover')
const { getEstadoRolloverCore } =
  await import('@/features/pasar-de-curso/queries/get-estado-rollover')

const { inicio: ALTA } = cursoDeTest()
const LIMITE = 1000 // supabase/config.toml, [api] max_rows

let admin: TestUser
let cAdmin: SupabaseClient<Database>
const centros: string[] = []
const usuarios: string[] = []

interface Centro {
  centroId: string
  salienteId: string
  destinoId: string
  aulaSId: string
  aulaDId: string
  ninos: string[]
}

async function centroCon(n: number): Promise<Centro> {
  const centro = await createTestCentro('Centro Lectura Corta')
  centros.push(centro.id)
  await asignarRol(admin.id, centro.id, 'admin')
  const saliente = await createTestCurso(centro.id, 'activo')
  const destino = await createTestCurso(centro.id, 'planificado')
  const aulaS = await createTestAula(centro.id, saliente.id)
  const aulaD = await createTestAula(centro.id, destino.id)
  const familiaId = await createTestFamilia(centro.id)
  const ninos: string[] = []
  for (let i = 0; i < n; i += 400) {
    const filas = Array.from({ length: Math.min(400, n - i) }, (_, k) => ({
      centro_id: centro.id,
      familia_id: familiaId,
      nombre: `Nino ${i + k}`,
      primer_apellido: 'Lectura Corta',
      fecha_nacimiento: '2024-03-15',
      fecha_incorporacion: FECHA_INCORPORACION_DE_TEST,
    }))
    const { data, error } = await serviceClient.from('ninos').insert(filas).select('id')
    if (error || !data) throw new Error(`niños: ${error?.message}`)
    ninos.push(...data.map((d) => d.id))
  }
  expect(ninos, 'premisa: se crearon todos los niños').toHaveLength(n)
  for (let i = 0; i < n; i += 400) {
    const { error } = await serviceClient.from('matriculas').insert(
      ninos.slice(i, i + 400).map((id) => ({
        nino_id: id,
        aula_id: aulaS.id,
        curso_academico_id: saliente.id,
        fecha_alta: ALTA,
      }))
    )
    if (error) throw new Error(`matrículas: ${error.message}`)
  }
  return {
    centroId: centro.id,
    salienteId: saliente.id,
    destinoId: destino.id,
    aulaSId: aulaS.id,
    aulaDId: aulaD.id,
    ninos,
  }
}

async function proponer(c: Centro, ids: string[]) {
  for (let i = 0; i < ids.length; i += 400) {
    const { error } = await serviceClient.from('matriculas').insert(
      ids.slice(i, i + 400).map((id) => ({
        nino_id: id,
        aula_id: c.aulaDId,
        curso_academico_id: c.destinoId,
        estado: 'pendiente' as const,
        fecha_alta: ALTA,
      }))
    )
    if (error) throw new Error(`propuestas: ${error.message}`)
  }
}

async function activosEnBase(c: Centro) {
  const { count, error } = await serviceClient
    .from('matriculas')
    .select('id', { count: 'exact', head: true })
    .eq('curso_academico_id', c.salienteId)
    .eq('estado', 'activa')
  expect(error).toBeNull()
  return count ?? -1
}

async function matriculasDe(ninoId: string, c: Centro) {
  const { data } = await serviceClient
    .from('matriculas')
    .select('curso_academico_id, estado, motivo_baja')
    .eq('nino_id', ninoId)
  return (data ?? []).map((m) => ({
    curso: m.curso_academico_id === c.salienteId ? 'saliente' : 'destino',
    estado: m.estado,
    motivo: m.motivo_baja,
  }))
}

beforeAll(async () => {
  admin = await createTestUser({ nombre: 'Admin Lectura Corta' })
  usuarios.push(admin.id)
  cAdmin = await clientFor(admin)
  fallos.actual = cAdmin
}, 60_000)

afterAll(async () => {
  for (const id of centros) await deleteTestCentro(id)
  for (const id of usuarios) await deleteTestUser(id)
}, 600_000)

describe('1 · quién llega a cerrar_curso por RPC con su sesión (medición)', () => {
  it('la directora y una profe del centro, con su cuenta', async () => {
    const c = await centroCon(2)
    await proponer(c, [c.ninos[0]!])
    const directora = await createTestUser({ nombre: 'Directora Lectura Corta' })
    const profe = await createTestUser({ nombre: 'Profe Lectura Corta' })
    usuarios.push(directora.id, profe.id)
    await asignarRol(directora.id, c.centroId, 'directora')
    await asignarRol(profe.id, c.centroId, 'profe')
    const cDir = await clientFor(directora)
    const cProfe = await clientFor(profe)
    // Premisa: la directora ve el centro (es Dirección) y la profe es del centro.
    const { data: verDir } = await cDir.rpc('es_admin', { p_centro_id: c.centroId })
    expect(verDir, 'premisa: la directora es Dirección del centro').toBe(true)
    const rDir = await cDir.rpc('cerrar_curso', { p_curso_destino_id: c.destinoId })
    const rProfe = await cProfe.rpc('cerrar_curso', { p_curso_destino_id: c.destinoId })
    console.warn(
      'MEDIDA quien',
      JSON.stringify({
        directora: rDir.error?.message ?? 'OK',
        profe: rProfe.error?.message ?? 'OK',
        activosDespues: await activosEnBase(c),
      })
    )
    expect(rDir.error?.message).toContain('no autorizado')
    expect(rProfe.error?.message).toContain('no autorizado')
    expect(await activosEnBase(c)).toBe(2)
  }, 120_000)
})

describe('2 · la lectura del gate con más filas que el límite (medición)', () => {
  it(`Q2a · ${LIMITE + 1} activos: la lectura ve ${LIMITE}, se resuelven esos y el que no vio`, async () => {
    const c = await centroCon(LIMITE + 1)
    expect(await activosEnBase(c), 'premisa: hay límite + 1 activos en la base').toBe(LIMITE + 1)
    const antes = await getEstadoRolloverCore(cAdmin, c.destinoId)
    const vistos = new Set(antes!.ninosActivos.map((n) => n.nino_id))
    const noVistos = c.ninos.filter((id) => !vistos.has(id))
    console.warn('MEDIDA Q2a lectura', vistos.size, 'no vistos', noVistos.length)
    expect(vistos.size, 'la lectura de activos, sin error, devuelve').toBe(LIMITE)
    await proponer(c, [...vistos])
    const r = await confirmarRollover({ curso_destino_id: c.destinoId })
    const queda = await matriculasDe(noVistos[0]!, c)
    console.warn('MEDIDA Q2a', JSON.stringify(r), JSON.stringify(queda))
    expect(r).toEqual({ success: true, data: undefined })
    expect(queda).toEqual([{ curso: 'saliente', estado: 'baja', motivo: 'pasa de curso' }])
  }, 300_000)

  it(`Q2b · control: ${LIMITE} activos, uno sin resolver, no se confirma`, async () => {
    const c = await centroCon(LIMITE)
    expect(await activosEnBase(c)).toBe(LIMITE)
    const antes = await getEstadoRolloverCore(cAdmin, c.destinoId)
    expect(antes!.ninosActivos).toHaveLength(LIMITE)
    await proponer(c, c.ninos.slice(1))
    const r = await confirmarRollover({ curso_destino_id: c.destinoId })
    console.warn('MEDIDA Q2b', JSON.stringify(r), await activosEnBase(c))
    expect(r).toEqual({ success: false, error: 'rollover.errors.incompletos' })
    expect(await activosEnBase(c)).toBe(LIMITE)
  }, 300_000)

  it(`Q2c · ${LIMITE + 1} activos todos resueltos: qué hace el gate con las propuestas cortadas`, async () => {
    const c = await centroCon(LIMITE + 1)
    await proponer(c, c.ninos)
    const antes = await getEstadoRolloverCore(cAdmin, c.destinoId)
    const r = await confirmarRollover({ curso_destino_id: c.destinoId })
    console.warn(
      'MEDIDA Q2c',
      JSON.stringify({
        activosLeidos: antes!.ninosActivos.length,
        pendientesLeidas: antes!.pendientes.length,
        resultado: r,
      })
    )
    expect(antes!.pendientes.length, 'las propuestas, sin error, devuelven').toBe(LIMITE)
  }, 300_000)
})
