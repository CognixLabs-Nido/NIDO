import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { Database } from '@/types/db'

import { consultaBase } from './columnas-vivas'
import {
  anonClient,
  asignarProfeAula,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
} from './setup'

/**
 * D11 (decisión del 2026-11-30, `docs/specs/fallos-leidos-c/decisiones/2026-11-30-d11-de-cerrar-curso-se-mide.md`):
 * la pantalla de pasar de curso lee los niños activos por `ninos_activos_del_curso`, que mira una sola vez que
 * quien llama es Dirección del centro, en vez de con la sesión (la policy de `ninos` fila a fila pasaba del límite
 * de 8 s con un centro grande). Predicciones, escritas antes: ~/nido-logs/19/d11/PREDICCION.md (D1, D2).
 *
 * Las sesiones son reales (la Dirección, una profe del aula, un tutor legal y la Dirección de otro centro). Los
 * niños y sus matrículas se montan con el servicio, como en `cerrar-curso-completo.rls.test.ts`.
 */

type Cliente = SupabaseClient<Database>
let centro: string
let otroCentro: string
let curso: string
let aula: string
const ids: Record<'k1' | 'k2' | 'kBaja' | 'kBorrado', string> = {} as never
const usuarios: string[] = []
const c = {} as Record<'direccion' | 'profe' | 'tutor' | 'otraDireccion', Cliente>

beforeAll(async () => {
  centro = (await createTestCentro('Centro Activos Curso')).id
  otroCentro = (await createTestCentro('Otro Centro Activos Curso')).id
  curso = (await createTestCurso(centro, 'activo')).id
  aula = (await createTestAula(centro, curso, 'Aula Activos')).id

  for (const k of ['k1', 'k2', 'kBaja', 'kBorrado'] as const) {
    ids[k] = (await createTestNino(centro, `Niño Demo ${k}`)).id
    await matricular(ids[k], aula, curso)
  }
  const { error: errBaja } = await serviceClient
    .from('matriculas')
    .update({ estado: 'baja', fecha_baja: (await fechaAlta(ids.kBaja)) as string })
    .eq('nino_id', ids.kBaja)
  expect(errBaja).toBeNull()
  const { error: errBorrado } = await serviceClient
    .from('ninos')
    .update({ deleted_at: new Date().toISOString(), deleted_reason: 'baja_nino' })
    .eq('id', ids.kBorrado)
  expect(errBorrado).toBeNull()

  const direccion = await createTestUser({ nombre: 'Directora Activos' })
  const profe = await createTestUser({ nombre: 'Profe Activos' })
  const tutor = await createTestUser({ nombre: 'Tutor Activos' })
  const otra = await createTestUser({ nombre: 'Directora Otro Activos' })
  usuarios.push(direccion.id, profe.id, tutor.id, otra.id)
  await asignarRol(direccion.id, centro, 'admin')
  await asignarRol(profe.id, centro, 'profe')
  await asignarProfeAula(profe.id, aula, curso)
  await asignarRol(tutor.id, centro, 'tutor_legal')
  await crearVinculo(ids.k1, tutor.id, 'tutor_legal_principal')
  await asignarRol(otra.id, otroCentro, 'admin')
  c.direccion = await clientFor(direccion)
  c.profe = await clientFor(profe)
  c.tutor = await clientFor(tutor)
  c.otraDireccion = await clientFor(otra)
}, 120_000)

afterAll(async () => {
  await deleteTestCentro(centro)
  await deleteTestCentro(otroCentro)
  for (const u of usuarios) await deleteTestUser(u)
}, 120_000)

async function fechaAlta(nino: string) {
  const { data } = await serviceClient
    .from('matriculas')
    .select('fecha_alta')
    .eq('nino_id', nino)
    .single()
  return data?.fecha_alta
}

/** La lectura de antes, con la sesión: la consulta que hacía la pantalla, con el mismo filtro del niño borrado. */
async function lecturaConSesion(cliente: Cliente) {
  const { data, error } = await cliente
    .from('matriculas')
    .select('aula_id, nino:ninos!inner(id, nombre, apellidos, fecha_nacimiento, deleted_at)')
    .eq('curso_academico_id', curso)
    .eq('estado', 'activa')
    .is('fecha_baja', null)
    .is('deleted_at', null)
  expect(error).toBeNull()
  return (
    (data ?? []) as unknown as Array<{
      aula_id: string
      nino: {
        id: string
        nombre: string
        apellidos: string | null
        fecha_nacimiento: string | null
        deleted_at: string | null
      } | null
    }>
  )
    .filter((r) => r.nino && r.nino.deleted_at === null)
    .map((r) => [
      r.nino!.id,
      r.nino!.nombre,
      r.nino!.apellidos,
      r.nino!.fecha_nacimiento,
      r.aula_id,
    ])
    .sort()
}

describe('ninos_activos_del_curso', () => {
  it('D1: a Dirección le devuelve lo mismo que la lectura con su sesión (sin bajas ni borrados)', async () => {
    const antes = await lecturaConSesion(c.direccion)
    expect(
      antes.map((f) => f[0]).sort(),
      'premisa: la lectura de antes da k1 y k2, y no la baja ni el borrado'
    ).toEqual([ids.k1, ids.k2].sort())
    const { data, error } = await c.direccion.rpc('ninos_activos_del_curso', { p_curso_id: curso })
    expect(error).toBeNull()
    const ahora = (data ?? [])
      .map((r) => [r.nino_id, r.nombre, r.apellidos, r.fecha_nacimiento, r.aula_origen_id])
      .sort()
    expect(ahora).toEqual(antes)
  })

  it('D2: la profe del aula, un tutor legal, la Dirección de otro centro y anon reciben 42501', async () => {
    const { data: esProfe } = await c.profe.rpc('es_profe_de_nino', { p_nino_id: ids.k1 })
    const { data: esTutor } = await c.tutor.rpc('es_tutor_de', { p_nino_id: ids.k1 })
    const { data: otraEsAdmin } = await c.otraDireccion.rpc('es_admin', { p_centro_id: otroCentro })
    const { data: otraEsAdminAqui } = await c.otraDireccion.rpc('es_admin', { p_centro_id: centro })
    expect(
      { esProfe, esTutor, otraEsAdmin, otraEsAdminAqui },
      'premisa: cada uno es quien dice'
    ).toEqual({ esProfe: true, esTutor: true, otraEsAdmin: true, otraEsAdminAqui: false })

    const medida: Record<string, string | null> = {}
    for (const [quien, cliente] of [
      ['profe', c.profe],
      ['tutor', c.tutor],
      ['otraDireccion', c.otraDireccion],
      ['anon', anonClient()],
    ] as const) {
      const { data, error } = await cliente.rpc('ninos_activos_del_curso', { p_curso_id: curso })
      medida[quien] = error?.code ?? `sin error, ${data?.length ?? 0} filas`
    }
    expect(medida).toEqual({
      profe: '42501',
      tutor: '42501',
      otraDireccion: '42501',
      anon: '42501',
    })
  })

  it('D2b: Dirección con un curso que no existe recibe 42501', async () => {
    const { error } = await c.direccion.rpc('ninos_activos_del_curso', {
      p_curso_id: '00000000-0000-4000-8000-000000000000',
    })
    expect(error?.code).toBe('42501')
  })

  it('D3: idx_matriculas_curso existe como lo dejó la migración y sirve a la consulta de la función', () => {
    // Decisión del 2026-12-01 (`2026-12-01-d11-indices-antes-que-reescribir-la-consulta.md`). Se mira el catálogo
    // y que el predicado de la función puede ir por ese índice: con los recorridos secuenciales y los joins por
    // hash y por merge apagados, el plan tiene que nombrarlo. Si el índice cambia de columna o de predicado, o
    // desaparece, el plan no lo nombra. Solo lee (EXPLAIN sin ANALYZE) y solo en la BD efímera.
    expect(consultaBase(`SELECT pg_get_indexdef('public.idx_matriculas_curso'::regclass);`)).toBe(
      'CREATE INDEX idx_matriculas_curso ON public.matriculas USING btree (curso_academico_id) WHERE (deleted_at IS NULL)'
    )
    const plan = consultaBase(`BEGIN;
SET LOCAL enable_seqscan = off; SET LOCAL enable_hashjoin = off; SET LOCAL enable_mergejoin = off;
EXPLAIN SELECT n.id FROM public.matriculas m JOIN public.ninos n ON n.id = m.nino_id
 WHERE m.curso_academico_id = '${curso}' AND m.estado = 'activa' AND m.fecha_baja IS NULL
   AND m.deleted_at IS NULL AND n.deleted_at IS NULL
   AND n.centro_id = (SELECT c.centro_id FROM public.cursos_academicos c WHERE c.id = '${curso}');
ROLLBACK;`)
    expect(plan).toContain('idx_matriculas_curso')
  })
})
