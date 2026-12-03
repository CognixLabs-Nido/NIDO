import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { construirFilasRollover } from '@/features/pasar-de-curso/lib/proponer'
import { getEstadoRolloverCore } from '@/features/pasar-de-curso/queries/get-estado-rollover'
import { getSinResolverCore } from '@/features/pasar-de-curso/queries/get-sin-resolver'
import type { Database } from '@/types/db'

import { cursoDeTest } from './curso-de-test'
import { comoPostgres } from './documentos-centro-fixture'
import {
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestFamilia,
  createTestNino,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * El niño con matrícula viva no cambia de centro, y si ya cambió, el centro del curso puede salir
 * (`20270214120000`; decisiones `docs/specs/fallos-leidos-c/decisiones/2026-11-30-el-nino-que-cambia-de-centro-*.md`).
 * Las escenas son las del ensayo en producción (terminado en RAISE). Quién es quién: dA, admin de A; dAB,
 * directora de A y admin de B (la única que puede mover un niño de A a B); dB, directora de B. Las cuotas las
 * propone Dirección con su sesión, y la baja y el cambio de centro los hace Dirección con la suya. Fixtures
 * ficticios.
 */

const { inicio: ALTA } = cursoDeTest()
const ANIO = Number(ALTA.slice(0, 4))
const MES = Number(ALTA.slice(5, 7))

let dA: TestUser
let dAB: TestUser
let dB: TestUser
let cA: SupabaseClient<Database>
let cAB: SupabaseClient<Database>
let cB: SupabaseClient<Database>
let A: string
let B: string
let fB: string
let SA: string
let DA: string
let SB: string
let aSA: { id: string; nombre: string }
let aSB: string
let aDA: string
let cuotaA: string
let cuotaB: string
/** Con matrícula viva en A. */
let k1: string
/** Con matrícula viva en A; se da de baja y cambia de centro (el cambio legítimo). */
let k2: string
/** Con matrícula viva en A; el estado de antes (cambiado de centro con ella) y la salida. */
let k3: string
/** Sin matrícula: el control del camino de la policy. */
let k0: string

const matriculaDe = async (nino: string, curso: string) => {
  const { data, error } = await serviceClient
    .from('matriculas')
    .select('id, estado, fecha_baja, motivo_baja')
    .eq('nino_id', nino)
    .eq('curso_academico_id', curso)
    .single()
  if (error || !data) throw new Error(`matrícula: ${error?.message}`)
  return data
}

/** Los conceptos de las asignaciones vivas del niño, leídos con el servicio. */
const cuotasVivas = async (nino: string) => {
  const { data, error } = await serviceClient
    .from('asignacion_concepto')
    .select('concepto_id')
    .eq('nino_id', nino)
    .is('deleted_at', null)
  if (error) throw new Error(`asignaciones: ${error.message}`)
  return (data ?? []).map((a) => a.concepto_id).sort()
}

const centroDe = async (nino: string) => {
  const { data, error } = await serviceClient
    .from('ninos')
    .select('centro_id')
    .eq('id', nino)
    .single()
  if (error || !data) throw new Error(`niño: ${error?.message}`)
  return data.centro_id
}

const mover = (c: SupabaseClient<Database>, nino: string) =>
  c.from('ninos').update({ centro_id: B, familia_id: fB }).eq('id', nino).select('id')

/**
 * Una sentencia con la identidad de una sesión (sus claims y el rol `authenticated`, así que la RLS manda)
 * y con los triggers apagados (`replica`): mide la policy SOLA. En su transacción, que se deshace siempre.
 * Solo contra la BD efímera del CI (`comoPostgres`).
 */
function comoSesionSinTriggers(
  usuario: string,
  sql: string
): { salida: string } | { error: string } {
  const claims = JSON.stringify({ sub: usuario, role: 'authenticated' })
  try {
    return {
      salida: comoPostgres(`BEGIN;
SET LOCAL session_replication_role = replica;
SELECT set_config('request.jwt.claims', '${claims}', true) IS NULL;
SET LOCAL ROLE authenticated;
${sql};
ROLLBACK;`),
    }
  } catch (e) {
    return { error: String((e as { stderr?: unknown }).stderr ?? e) }
  }
}

const proponer = async (c: SupabaseClient<Database>, centro: string) => {
  const { error } = await c.rpc('proponer_asignaciones', { p_centro_id: centro })
  expect(error, 'proponer_asignaciones').toBeNull()
}

/** Genera el mes de B con la sesión de dB y devuelve los conceptos de las líneas del niño en B. */
const factura = async (nino: string) => {
  const { error } = await cB.rpc('generar_recibos_mes', {
    p_centro_id: B,
    p_anio: ANIO,
    p_mes: MES,
  })
  expect(error, 'B genera los recibos del mes').toBeNull()
  const { data, error: e2 } = await serviceClient
    .from('lineas_recibo')
    .select('concepto_id')
    .eq('nino_id', nino)
    .eq('centro_id', B)
  if (e2) throw new Error(`líneas: ${e2.message}`)
  return (data ?? []).map((l) => l.concepto_id).sort()
}

const concepto = async (centro: string, nombre: string, importe: number) => {
  const { data, error } = await serviceClient
    .from('conceptos_cobro')
    .insert({
      centro_id: centro,
      nombre,
      tipo_concepto: 'mensual',
      aplicacion: 'automatico',
      tipo_valor: 'fijo',
      signo: 1,
      ambito: 'nino',
      importe_centimos: importe,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`concepto ${nombre}: ${error?.message}`)
  return data.id
}

const ninoDe = async (centro: string) => (await createTestNino(centro, 'Niño Movido')).id

beforeAll(async () => {
  ;[dA, dAB, dB] = await Promise.all([
    createTestUser({ nombre: 'Dirección A' }),
    createTestUser({ nombre: 'Dirección A y B' }),
    createTestUser({ nombre: 'Dirección B' }),
  ])
  A = (await createTestCentro('Centro Movido A')).id
  B = (await createTestCentro('Centro Movido B')).id
  await asignarRol(dA.id, A, 'admin')
  await asignarRol(dAB.id, A, 'directora')
  await asignarRol(dAB.id, B, 'admin')
  await asignarRol(dB.id, B, 'directora')
  ;[cA, cAB, cB] = await Promise.all([clientFor(dA), clientFor(dAB), clientFor(dB)])
  SA = (await createTestCurso(A, 'activo')).id
  DA = (await createTestCurso(A, 'planificado')).id
  SB = (await createTestCurso(B, 'activo')).id
  const nombreSA = `Aula Movido SA ${A.slice(0, 8)}`
  aSA = { id: (await createTestAula(A, SA, nombreSA)).id, nombre: nombreSA }
  aDA = (await createTestAula(A, DA)).id
  aSB = (await createTestAula(B, SB)).id
  fB = await createTestFamilia(B)
  ;[k1, k2, k3, k0] = await Promise.all([ninoDe(A), ninoDe(A), ninoDe(A), ninoDe(A)])
  for (const k of [k1, k2, k3]) await matricular(k, aSA.id, SA)
  cuotaA = await concepto(A, 'Cuota A', 10000)
  cuotaB = await concepto(B, 'Cuota B', 20000)
  await proponer(cA, A)
}, 120_000)

afterAll(async () => {
  for (const c of [B, A]) {
    if (!c) continue
    await serviceClient.from('cierre_mensual').delete().eq('centro_id', c)
    await serviceClient.from('lineas_recibo').delete().eq('centro_id', c)
    await serviceClient.from('recibos').delete().eq('centro_id', c)
    await serviceClient.from('asignacion_concepto').delete().eq('centro_id', c)
    await serviceClient.from('conceptos_cobro').delete().eq('centro_id', c)
  }
  // B primero: los niños movidos son de B y se llevan sus matrículas en cursos de A.
  if (B) await deleteTestCentro(B)
  if (A) await deleteTestCentro(A)
  for (const u of [dA, dAB, dB]) if (u) await deleteTestUser(u.id)
}, 120_000)

describe('el niño con matrícula viva no cambia de centro', () => {
  it('premisa: dAB es Dirección de los dos centros, y los niños de A tienen su Cuota A y su matrícula activa', async () => {
    const { data: roles } = await serviceClient
      .from('roles_usuario')
      .select('centro_id, rol')
      .eq('usuario_id', dAB.id)
      .is('deleted_at', null)
    expect((roles ?? []).map((r) => `${r.centro_id === A ? 'A' : 'B'}:${r.rol}`).sort()).toEqual([
      'A:directora',
      'B:admin',
    ])
    for (const k of [k1, k2, k3]) {
      expect(await cuotasVivas(k)).toEqual([cuotaA])
      expect((await matriculaDe(k, SA)).estado).toBe('activa')
    }
  })

  it('las dos defensas: dAB no lo mueve (23514, el trigger va antes que la policy), y el servidor tampoco', async () => {
    const r = await mover(cAB, k1)
    expect(r.error?.code).toBe('23514')
    expect(r.error?.hint).toBe('matricula_viva_en_otro_centro')
    const s = await serviceClient
      .from('ninos')
      .update({ centro_id: B, familia_id: fB })
      .eq('id', k1)
    expect(s.error?.code).toBe('23514')
    expect(s.error?.hint).toBe('matricula_viva_en_otro_centro')
    expect(await centroDe(k1)).toBe(A)
  })

  it('la policy sola (los triggers apagados) también lo para, y por ese mismo camino un niño sin matrícula viva sí cambia', () => {
    const control = comoSesionSinTriggers(
      dAB.id,
      `UPDATE public.ninos SET centro_id = '${B}', familia_id = '${fB}' WHERE id = '${k0}' RETURNING id`
    )
    expect(control).toEqual({ salida: expect.stringContaining(k0) })
    const r = comoSesionSinTriggers(
      dAB.id,
      `UPDATE public.ninos SET centro_id = '${B}', familia_id = '${fB}' WHERE id = '${k1}' RETURNING id`
    )
    expect(r).toEqual({ error: expect.stringContaining('row-level security') })
  })
})

describe('el cambio legítimo: sin matrícula viva', () => {
  it('dada de baja su matrícula, dAB lo mueve; sus cuotas de A se cierran y B le cobra solo lo suyo', async () => {
    const baja = await cA
      .from('matriculas')
      .update({ estado: 'baja', fecha_baja: ALTA, motivo_baja: 'se va' })
      .eq('nino_id', k2)
      .eq('curso_academico_id', SA)
      .select('id')
    expect(baja.error).toBeNull()
    expect(baja.data).toHaveLength(1)
    const r = await mover(cAB, k2)
    expect(r.error).toBeNull()
    expect(r.data).toHaveLength(1)
    expect(await centroDe(k2)).toBe(B)
    expect(await cuotasVivas(k2), 'la Cuota A se cierra al cambiar de centro').toEqual([])

    const m = await cB
      .from('matriculas')
      .insert({ estado: 'activa', nino_id: k2, aula_id: aSB, curso_academico_id: SB })
    expect(m.error).toBeNull()
    await proponer(cB, B)
    expect(await cuotasVivas(k2)).toEqual([cuotaB])
    expect(await factura(k2)).toEqual([cuotaB])
  })
})

describe('la matrícula del centro viejo no vuelve a la vida (20270215120000)', () => {
  const reactivar = (c: SupabaseClient<Database>) =>
    c
      .from('matriculas')
      .update({ estado: 'activa', fecha_baja: null, motivo_baja: null })
      .eq('nino_id', k2)
      .eq('curso_academico_id', SA)
      .select('id')

  it('premisa: k2 es de B y su matrícula en el curso de A está de baja; dB es Dirección de B y no de A', async () => {
    expect(await centroDe(k2)).toBe(B)
    expect((await matriculaDe(k2, SA)).estado).toBe('baja')
    const { data: roles } = await serviceClient
      .from('roles_usuario')
      .select('centro_id')
      .eq('usuario_id', dB.id)
      .is('deleted_at', null)
    expect((roles ?? []).map((r) => r.centro_id)).toEqual([B])
  })

  it('dB no la reactiva (23514, el trigger), ni la policy sola le deja, ni el servidor', async () => {
    const r = await reactivar(cB)
    expect(r.error?.code).toBe('23514')
    expect(r.error?.hint).toBe('matricula_de_otro_centro')
    const s = await reactivar(serviceClient)
    expect(s.error?.code).toBe('23514')
    const sola = comoSesionSinTriggers(
      dB.id,
      `UPDATE public.matriculas SET estado = 'activa', fecha_baja = NULL, motivo_baja = NULL
        WHERE nino_id = '${k2}' AND curso_academico_id = '${SA}' RETURNING id`
    )
    expect(sola).toEqual({ error: expect.stringContaining('row-level security') })
    expect((await matriculaDe(k2, SA)).estado).toBe('baja')
  })

  it('dB tampoco escribe nada en esa matrícula (los centros no se cruzan), y dA sigue escribiendo las suyas', async () => {
    const w = await cB
      .from('matriculas')
      .update({ motivo_baja: 'otro' })
      .eq('nino_id', k2)
      .eq('curso_academico_id', SA)
      .select('id')
    expect(w.error?.code).toBe('42501')
    expect((await matriculaDe(k2, SA)).motivo_baja).toBe('se va')
    const propia = await cA
      .from('matriculas')
      .insert({ nino_id: k1, aula_id: aDA, curso_academico_id: DA, estado: 'pendiente' })
      .select('id')
    expect(propia.error).toBeNull()
    expect(propia.data).toHaveLength(1)
    await serviceClient.from('matriculas').delete().eq('nino_id', k1).eq('curso_academico_id', DA)
  })
})

describe('la salida: el estado de antes, y Dirección del centro del curso lo da de baja', () => {
  beforeAll(() => {
    // El estado que dejaba el camino que cierra 20270214120000 (el niño en B con su matrícula activa en un
    // curso de A y su Cuota A viva). Ese camino ya no existe, así que se monta como postgres, con los
    // triggers apagados en esa sola sentencia. Solo la BD efímera del CI.
    comoPostgres(`SET session_replication_role = replica;
UPDATE public.ninos SET centro_id = '${B}', familia_id = '${fB}' WHERE id = '${k3}';`)
  })

  it('premisa: k3 es de B, con su matrícula activa en A y su Cuota A viva', async () => {
    expect(await centroDe(k3)).toBe(B)
    expect((await matriculaDe(k3, SA)).estado).toBe('activa')
    expect(await cuotasVivas(k3)).toEqual([cuotaA])
  })

  it('A la ve como ajena: matrícula, aula y fecha, sin el niño', async () => {
    const { data, error } = await cA.rpc('ninos_sin_resolver_rollover', { p_curso_destino_id: DA })
    expect(error).toBeNull()
    expect(JSON.stringify(data)).not.toContain(k3)
    const s = await getSinResolverCore(cA, DA)
    const mat = await matriculaDe(k3, SA)
    expect(s.ajenas).toEqual([{ matricula_id: mat.id, aula: aSA.nombre, fecha_alta: ALTA }])
    expect([...s.ninos]).toEqual([k1])
  })

  it('los niños activos del curso de A no traen a k3, y la pantalla de pasar de curso de A sale (20270219120000)', async () => {
    // Premisa: k3 es de B y su matrícula en el curso de A sigue activa; k1, de A y activa.
    expect(await centroDe(k3)).toBe(B)
    expect((await matriculaDe(k3, SA)).estado).toBe('activa')
    expect(await centroDe(k1)).toBe(A)
    // La función, con la sesión de dA: solo los niños del centro del curso. Ni el id ni el nombre de k3.
    const { data, error } = await cA.rpc('ninos_activos_del_curso', { p_curso_id: SA })
    expect(error).toBeNull()
    expect((data ?? []).map((r) => r.nino_id)).toEqual([k1])
    // La pantalla, como la compone la página: la lista y la regla del cierre cuadran; k3 solo como ajena.
    const estado = await getEstadoRolloverCore(cA, DA)
    const s = await getSinResolverCore(cA, DA)
    const filas = construirFilasRollover(
      estado!.ninosActivos,
      new Map(estado!.pendientes.map((p) => [p.nino_id, p.aula_id])),
      new Set(estado!.finalizados),
      s.ninos
    )
    expect(filas.map((f) => [f.nino_id, f.accion])).toEqual([[k1, 'sin_resolver']])
    expect(s.ajenas.map((j) => j.matricula_id)).toEqual([(await matriculaDe(k3, SA)).id])
  })

  it('solo Dirección del centro del curso la da de baja, y solo una ajena', async () => {
    const mat = await matriculaDe(k3, SA)
    const deB = await cB.rpc('dar_de_baja_matricula_ajena', { p_matricula_id: mat.id })
    expect(deB.error?.code).toBe('42501')
    const noExiste = await cA.rpc('dar_de_baja_matricula_ajena', {
      p_matricula_id: '00000000-0000-4000-8000-000000000000',
    })
    expect(noExiste.error?.code).toBe('42501')
    const propia = await cA.rpc('dar_de_baja_matricula_ajena', {
      p_matricula_id: (await matriculaDe(k1, SA)).id,
    })
    expect(propia.error?.code).toBe('P0001')
    expect(propia.error?.hint).toBe('no_es_ajena')
    expect((await matriculaDe(k3, SA)).estado).toBe('activa')
  })

  it('dA la da de baja: se cierran sus cuotas de A, deja de bloquear y B le cobra', async () => {
    const mat = await matriculaDe(k3, SA)
    const { data, error } = await cA.rpc('dar_de_baja_matricula_ajena', { p_matricula_id: mat.id })
    expect(error).toBeNull()
    expect(data).toMatchObject({ matricula_id: mat.id, asignaciones_cerradas: 1 })
    const despues = await matriculaDe(k3, SA)
    expect(despues.estado).toBe('baja')
    expect(despues.motivo_baja).toBe('el niño ya no es del centro')
    expect(await cuotasVivas(k3)).toEqual([])
    expect((await getSinResolverCore(cA, DA)).ajenas).toEqual([])

    const m = await cB
      .from('matriculas')
      .insert({ estado: 'activa', nino_id: k3, aula_id: aSB, curso_academico_id: SB })
    expect(m.error).toBeNull()
    await proponer(cB, B)
    expect(await factura(k3)).toEqual([cuotaB])
  })
})
