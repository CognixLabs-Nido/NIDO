import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { cursoDeTest } from './curso-de-test'
import {
  asignarProfeAula,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * `getAulasDeLaProfe` sin la lectura de `aulas_curso` (2026-12-17: «Cohorte» fuera de la profesora). Esa
 * lectura solo daba los años del aula y nunca filtró: un aula sin fila allí salía igual, con `[]`. Lo que
 * decide QUÉ aulas ve la profesora es, antes y ahora, la consulta a `profes_aulas` (su `profe_id`, sin
 * `fecha_fin`, sin `deleted_at`), el aula viva y del centro pedido (`aula.centro_id`), y la RLS.
 *
 *   X: curso C1 activo y C2 planificado. P es profe: A1 (en C1 y también en C2), A6 vivas; A3 cerrada
 *      (fecha_fin); A4 con el aula borrada; A5 con la asignación borrada. P2 es profe de A2 y P3 de A7, las
 *      dos solo profes. PA es ADMIN y profe de X, de A8.
 *   Y: curso CY. P es ADMIN y profe de AY; PY es profe de AY2. Como admin de Y, la RLS le deja leer
 *      la asignación de PY: lo que la deja fuera es el `profe_id` de la consulta, no la RLS.
 *
 * Cada caso afirma antes su premisa (CLAUDE.md, norma 13): que lo que debe quedar fuera la RLS SÍ se lo
 * deja leer, o existe; si no, el «no lo ve» no probaría el filtro.
 */

type Cliente = SupabaseClient<Database>

const sesion = vi.hoisted(() => ({ actual: null as Cliente | null }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('test: falta la sesión de quien actúa')
    return sesion.actual
  },
}))

const { getAulasDeLaProfe } = await import('@/features/profe-centro/queries/get-aulas-de-la-profe')

describe('getAulasDeLaProfe: sus aulas, las mismas, y ninguna ajena ni de otro centro', () => {
  let x: { id: string }
  let y: { id: string }
  const aula: Record<string, string> = {}
  let p: TestUser
  let p2: TestUser
  let p3: TestUser
  let pa: TestUser
  let py: TestUser
  let cP: Cliente
  let cPA: Cliente

  const ids = async (centro: string, quien?: Cliente) => {
    sesion.actual = quien ?? cP
    return (await getAulasDeLaProfe(centro)).map((a) => a.id).sort()
  }
  const ordenadas = (...k: string[]) => k.map((n) => aula[n]!).sort()

  beforeAll(async () => {
    x = await createTestCentro('Centro Aulas Profe X')
    y = await createTestCentro('Centro Aulas Profe Y')
    const c1 = await createTestCurso(x.id)
    const c2 = await createTestCurso(x.id, 'planificado')
    const cy = await createTestCurso(y.id)
    for (const n of ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'])
      aula[n] = (await createTestAula(x.id, c1.id, `Aula Demo ${n}`)).id
    for (const n of ['AY', 'AY2'])
      aula[n] = (await createTestAula(y.id, cy.id, `Aula Demo ${n}`)).id
    const ac = await serviceClient
      .from('aulas_curso')
      .insert({ centro_id: x.id, aula_id: aula.A1!, curso_academico_id: c2.id, tramo_edad: [2025] })
    if (ac.error) throw new Error(ac.error.message)
    ;[p, p2, p3, pa, py] = await Promise.all(
      ['Profe P', 'Profe P2', 'Profe P3', 'Profe PA', 'Profe PY'].map((n) =>
        createTestUser({ nombre: `${n} Demo Aulas` })
      )
    )
    await asignarRol(p.id, x.id, 'profe')
    await asignarRol(p2.id, x.id, 'profe')
    await asignarRol(p3.id, x.id, 'profe')
    await asignarRol(pa.id, x.id, 'admin')
    await asignarRol(pa.id, x.id, 'profe')
    await asignarRol(p.id, y.id, 'admin')
    await asignarRol(p.id, y.id, 'profe')
    await asignarRol(py.id, y.id, 'profe')

    for (const n of ['A1', 'A3', 'A4', 'A5', 'A6']) await asignarProfeAula(p.id, aula[n]!, c1.id)
    await asignarProfeAula(p.id, aula.A1!, c2.id)
    await asignarProfeAula(p2.id, aula.A2!, c1.id)
    await asignarProfeAula(p3.id, aula.A7!, c1.id)
    await asignarProfeAula(pa.id, aula.A8!, c1.id)
    await asignarProfeAula(p.id, aula.AY!, cy.id)
    await asignarProfeAula(py.id, aula.AY2!, cy.id)

    const cerrar = await serviceClient
      .from('profes_aulas')
      .update({ fecha_fin: cursoDeTest().inicio })
      .eq('profe_id', p.id)
      .eq('aula_id', aula.A3!)
    if (cerrar.error) throw new Error(cerrar.error.message)
    const borrarAsig = await serviceClient
      .from('profes_aulas')
      .update({ deleted_at: new Date().toISOString() })
      .eq('profe_id', p.id)
      .eq('aula_id', aula.A5!)
    if (borrarAsig.error) throw new Error(borrarAsig.error.message)
    const borrarAula = await serviceClient
      .from('aulas')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', aula.A4!)
    if (borrarAula.error) throw new Error(borrarAula.error.message)

    cP = await clientFor(p)
    cPA = await clientFor(pa)
  })

  afterAll(async () => {
    sesion.actual = null
    await deleteTestCentro(x.id)
    await deleteTestCentro(y.id)
    for (const u of [p, p2, p3, pa, py]) if (u) await deleteTestUser(u.id)
  })

  it('ve SUS aulas del centro: las de su asignación viva y abierta, cada una una vez', async () => {
    // Premisa: las asignaciones que tienen que quedar fuera EXISTEN (cerrada, borrada, aula borrada) y A1 tiene
    // dos (C1 y C2). Sin ellas, la igualdad de abajo no distinguiría nada.
    const { data: suyas, error } = await serviceClient
      .from('profes_aulas')
      .select('aula_id, fecha_fin, deleted_at')
      .eq('profe_id', p.id)
    expect(error).toBeNull()
    const de = (n: string) => (suyas ?? []).filter((r) => r.aula_id === aula[n])
    expect(de('A1')).toHaveLength(2)
    expect(de('A3')[0]?.fecha_fin).not.toBeNull()
    expect(de('A5')[0]?.deleted_at).not.toBeNull()
    expect(de('A4')).toHaveLength(1)

    // La regla, calculada aparte con el cliente de servicio: asignación de P sin fecha_fin ni deleted_at, aula
    // viva y del centro X. Es la misma que daba la lectura de antes (la de aulas_curso no quitaba ninguna).
    const { data: regla, error: e2 } = await serviceClient
      .from('profes_aulas')
      .select('aula_id, aula:aulas!inner(centro_id, deleted_at)')
      .eq('profe_id', p.id)
      .is('fecha_fin', null)
      .is('deleted_at', null)
    expect(e2).toBeNull()
    const esperadas = [
      ...new Set(
        (regla ?? [])
          .filter((r) => r.aula.centro_id === x.id && r.aula.deleted_at === null)
          .map((r) => r.aula_id)
      ),
    ].sort()
    expect(esperadas).toEqual(ordenadas('A1', 'A6'))

    expect(await ids(x.id)).toEqual(esperadas)
  })

  it('no ve la de otra profesora, aunque la RLS se la deje leer (admin de Y)', async () => {
    // Premisa: como admin de Y, P LEE la asignación de PY en AY2. Lo que la deja fuera es la consulta.
    const { data, error } = await cP
      .from('profes_aulas')
      .select('aula_id, profe_id')
      .eq('aula_id', aula.AY2!)
    expect(error).toBeNull()
    expect((data ?? []).map((r) => r.profe_id)).toContain(py.id)

    expect(await ids(y.id)).toEqual(ordenadas('AY'))
    expect(await ids(x.id)).not.toContain(aula.A2)
  })

  it('no ve las de otro centro, aunque la RLS le devuelva las de los dos', async () => {
    // Premisa: sin acotar por centro, la RLS le devuelve sus asignaciones de X y de Y.
    const { data, error } = await cP.from('profes_aulas').select('aula_id').eq('profe_id', p.id)
    expect(error).toBeNull()
    const leidas = (data ?? []).map((r) => r.aula_id)
    expect(leidas).toContain(aula.AY)
    expect(leidas).toContain(aula.A1)

    const enX = await ids(x.id)
    const enY = await ids(y.id)
    expect(enX).not.toContain(aula.AY)
    expect(enY).not.toContain(aula.A1)
    expect(enY).not.toContain(aula.A6)
  })

  it('sonda: en X, donde P es solo profe, la RLS ya le esconde las filas de las otras profesoras', async () => {
    // Premisa: P2 y P3 TIENEN asignación viva en X. Sin ellas, «P no las lee» no probaría nada.
    const { data: ajenas, error } = await serviceClient
      .from('profes_aulas')
      .select('profe_id, aula_id')
      .in('profe_id', [p2.id, p3.id])
      .is('fecha_fin', null)
      .is('deleted_at', null)
    expect(error).toBeNull()
    expect((ajenas ?? []).map((r) => `${r.profe_id}:${r.aula_id}`).sort()).toEqual(
      [`${p2.id}:${aula.A2}`, `${p3.id}:${aula.A7}`].sort()
    )

    // La lectura de getAulasDeLaProfe SIN `.eq('profe_id')`, con la sesión de P. Ancla: devuelve las suyas.
    const { data, error: e2 } = await cP
      .from('profes_aulas')
      .select('profe_id, aula_id, aula:aulas!inner(id)')
      .eq('aula.centro_id', x.id)
      .is('fecha_fin', null)
      .is('deleted_at', null)
    expect(e2).toBeNull()
    const filas = data ?? []
    expect(filas.map((r) => r.aula_id)).toEqual(expect.arrayContaining([aula.A1, aula.A6]))
    // Lo que mide: ni una fila de otra profesora. En X el `.eq('profe_id')` del código es hoy redundante.
    expect([...new Set(filas.map((r) => r.profe_id))]).toEqual([p.id])
  })

  it('el filtro profe_id donde la RLS no lo tapa: PA, admin y profe de X, ve solo SU aula de X', async () => {
    // Premisa: como admin de X, PA LEE las asignaciones de P, P2 y P3 en X. Lo que las deja fuera es la consulta.
    const { data, error } = await cPA
      .from('profes_aulas')
      .select('profe_id, aula:aulas!inner(id)')
      .eq('aula.centro_id', x.id)
    expect(error).toBeNull()
    expect((data ?? []).map((r) => r.profe_id)).toEqual(
      expect.arrayContaining([p.id, p2.id, p3.id])
    )

    expect(await ids(x.id, cPA)).toEqual(ordenadas('A8'))
  })
})
