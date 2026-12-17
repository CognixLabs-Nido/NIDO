import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { leerAulasDelNino } from '@/features/profe-centro/lib/aulas-del-nino'
import type { Database } from '@/types/db'

import { consultaBase } from './columnas-vivas'
import { cursoDeTest } from './curso-de-test'
import { forzarCursoCerradoSinCerrarCurso } from './forzar-curso'
import {
  asignarProfeAula,
  asignarRol,
  clientFor,
  crearFamiliaTutor,
  crearVinculo,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestNino,
  type TestUser,
} from './setup'

/**
 * La profesora ve su centro (`20270228120000`; spec `docs/specs/profesora-ve-su-centro.md`, decisiones del
 * 2026-12-16). Un control negativo por cada defensa (L1–L9 de la spec), y cada test afirma antes su premisa
 * (CLAUDE.md, norma 13).
 *
 *   X: curso C1 activo y C2 planificado; aulas A1 y A2 (C1), A1 también en C2.
 *   Y: curso CY activo, aula AY.
 *   P1 profesora de A1/C1, P2 de A2/C1, PB de A1/C1 y dada de baja (en L4, con otro rol vivo en X), P3 solo
 *   en A1/C2, PX de AY (Y).
 *   K1 en A1/C1 (tutora T1, autorizado AU); K2 en A2/C1.
 *   AU es además segundo tutor de la familia de K1, con teléfono: lo único que le deja sin él en L9 es que su
 *   vínculo con K1 es de autorizado (la familia de K1 sí tiene su fila de familia_tutores).
 */

type Cliente = SupabaseClient<Database>
type Fallo = { code?: string } | null

const FICHA = [
  'direccion_calle',
  'direccion_ciudad',
  'direccion_cp',
  'direccion_numero',
  'direccion_provincia',
  'estado_civil_familia',
  'hermanos_lugar',
  'hermanos_total',
]
const TUTORES = [
  'descripcion_parentesco',
  'direccion_calle',
  'direccion_ciudad',
  'direccion_cp',
  'direccion_numero',
  'nombre',
  'parentesco',
  'telefono',
  'tipo_vinculo',
]
const FAMILIAS = [
  'aula_id',
  'aula_nombre',
  'nino_apellidos',
  'nino_id',
  'nino_nombre',
  'parentesco',
  'telefono',
  'tutor_nombre',
]
const ESTRUCTURA = ['aula_id', 'aula_nombre', 'persona_nombre', 'tipo_personal_aula']

describe('La profesora ve su centro: lo que abre y sus límites', () => {
  let x: { id: string }
  let y: { id: string }
  let c1: { id: string }
  let c2: { id: string }
  let a1: { id: string }
  let a2: { id: string }
  let ad: TestUser
  let p1: TestUser
  let p2: TestUser
  let pb: TestUser
  let p3: TestUser
  let px: TestUser
  let t1: TestUser
  let au: TestUser
  let k1: TestNino
  let k2: TestNino
  const cli: Record<string, Cliente> = {}

  const ficha = (c: Cliente, n: string) => c.rpc('ficha_nino_de_mi_aula', { p_nino_id: n })
  const tutores = (c: Cliente, n: string) => c.rpc('tutores_de_nino_de_mi_aula', { p_nino_id: n })
  const familias = (c: Cliente, centro: string) =>
    c.rpc('familias_de_mis_aulas', { p_centro_id: centro })
  const estructura = (c: Cliente, centro: string) =>
    c.rpc('estructura_del_centro', { p_centro_id: centro })
  const esProfe = async (c: Cliente, n: string) => {
    const { data, error } = await c.rpc('es_profe_de_nino', { p_nino_id: n })
    if (error) throw new Error(`es_profe_de_nino: ${error.message}`)
    return data
  }
  /** Las cuatro, con la sesión de c, sobre lo de X: el código de cada una. */
  const lasCuatro = async (c: Cliente) => {
    const r = await Promise.all([
      ficha(c, k1.id),
      tutores(c, k1.id),
      familias(c, x.id),
      estructura(c, x.id),
    ])
    return r.map((q) => (q.error as Fallo)?.code ?? 'PASA')
  }

  beforeAll(async () => {
    x = await createTestCentro('Centro Profe Ve X')
    y = await createTestCentro('Centro Profe Ve Y')
    c1 = await createTestCurso(x.id)
    c2 = await createTestCurso(x.id, 'planificado')
    const cy = await createTestCurso(y.id)
    a1 = await createTestAula(x.id, c1.id, 'Aula Demo A1')
    a2 = await createTestAula(x.id, c1.id, 'Aula Demo A2')
    const ay = await createTestAula(y.id, cy.id)
    const ac = await serviceClient
      .from('aulas_curso')
      .insert({ centro_id: x.id, aula_id: a1.id, curso_academico_id: c2.id, tramo_edad: [2025] })
    if (ac.error) throw new Error(ac.error.message)
    ;[ad, p1, p2, pb, p3, px, t1, au] = await Promise.all(
      [
        'Admin',
        'Profe Uno',
        'Profe Dos',
        'Profe Baja',
        'Profe Tres',
        'Profe Otro',
        'Tutora Uno',
        'Autorizado',
      ].map((n) => createTestUser({ nombre: `${n} Demo Ve Centro` }))
    )
    await asignarRol(ad.id, x.id, 'admin')
    for (const p of [p1, p2, pb, p3]) await asignarRol(p.id, x.id, 'profe')
    await asignarRol(px.id, y.id, 'profe')
    await asignarRol(t1.id, x.id, 'tutor_legal')
    await asignarRol(au.id, x.id, 'autorizado')
    await asignarProfeAula(p1.id, a1.id, c1.id)
    await asignarProfeAula(p2.id, a2.id, c1.id)
    await asignarProfeAula(pb.id, a1.id, c1.id)
    await asignarProfeAula(p3.id, a1.id, c2.id)
    await asignarProfeAula(px.id, ay.id, cy.id)

    k1 = await createTestNino(x.id, 'Niño Demo Uno')
    k2 = await createTestNino(x.id, 'Niño Demo Dos')
    const dir = await serviceClient
      .from('ninos')
      .update({
        direccion_calle: 'Calle Demo',
        direccion_provincia: 'Valencia',
        estado_civil_familia: 'casados',
        hermanos_total: 2,
        hermanos_lugar: 1,
      })
      .eq('id', k1.id)
    if (dir.error) throw new Error(dir.error.message)
    await matricular(k1.id, a1.id, c1.id)
    await matricular(k2.id, a2.id, c1.id)
    const ftT1 = await crearFamiliaTutor(k1.familia_id, t1.id)
    const ftAu = await crearFamiliaTutor(k1.familia_id, au.id, 'segundo_tutor')
    for (const [id, telefono] of [
      [ftT1, '600111222'],
      [ftAu, '600999888'],
    ]) {
      const r = await serviceClient
        .from('familia_tutores')
        .update({ telefono, direccion_calle: 'Calle Tutor Demo' })
        .eq('id', id!)
      if (r.error) throw new Error(r.error.message)
    }
    await crearVinculo(k1.id, t1.id, 'tutor_legal_principal')
    await crearVinculo(k1.id, au.id, 'autorizado')

    for (const [n, u] of Object.entries({ ad, p1, p2, pb, p3, px, t1, au }))
      cli[n] = await clientFor(u)
    const baja = await cli.ad!.rpc('dar_de_baja_profe', {
      p_centro_id: x.id,
      p_usuario_id: pb.id,
      p_motivo: 'baja_temporal',
    })
    if (baja.error) throw new Error(`dar_de_baja_profe: ${baja.error.message}`)
  })

  afterAll(async () => {
    await deleteTestCentro(x.id)
    await deleteTestCentro(y.id)
    for (const u of [ad, p1, p2, pb, p3, px, t1, au]) if (u) await deleteTestUser(u.id)
  })

  it('la ficha: P1 lee lo que se añade de K1, y solo esas columnas (L6)', async () => {
    expect(await esProfe(cli.p1!, k1.id)).toBe(true)
    const { data, error } = await ficha(cli.p1!, k1.id)
    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(Object.keys(data![0]!).sort()).toEqual(FICHA)
    expect(data![0]).toMatchObject({
      direccion_calle: 'Calle Demo',
      direccion_provincia: 'Valencia',
      estado_civil_familia: 'casados',
      hermanos_total: 2,
      hermanos_lugar: 1,
    })
  })

  it('la ficha: el aula de K1 sale por su nombre, con la lectura de la página (2026-12-17)', async () => {
    // La lectura que tiraba la ficha en producción: un embed a `aulas` que `matriculas` no tiene (PGRST200).
    expect(await esProfe(cli.p1!, k1.id)).toBe(true)
    expect(await leerAulasDelNino(cli.p1!, k1.id)).toEqual(['Aula Demo A1'])
  })

  it('los tutores: teléfono y dirección de la tutora; el autorizado, con nombre y sin teléfono (L9)', async () => {
    // Premisa de L9: el autorizado tiene teléfono en la familia de K1, la misma que lee la función.
    const ft = await serviceClient
      .from('familia_tutores')
      .select('familia_id, telefono')
      .eq('usuario_id', au.id)
      .single()
    expect(ft.data).toEqual({ familia_id: k1.familia_id, telefono: '600999888' })
    const { data, error } = await tutores(cli.p1!, k1.id)
    expect(error).toBeNull()
    expect(data!.map((r) => Object.keys(r).sort())).toEqual([TUTORES, TUTORES])
    const tutora = data!.find((r) => r.tipo_vinculo === 'tutor_legal_principal')
    const autorizado = data!.find((r) => r.tipo_vinculo === 'autorizado')
    expect(tutora).toMatchObject({ telefono: '600111222', direccion_calle: 'Calle Tutor Demo' })
    expect(autorizado?.nombre).toBeTruthy()
    expect(autorizado).toMatchObject({ telefono: null, direccion_calle: null })
  })

  it('las familias: K1 con su tutora y su teléfono; K2, de otra aula, no (L2)', async () => {
    const m = await serviceClient
      .from('matriculas')
      .select('aula_id, estado')
      .eq('nino_id', k2.id)
      .single()
    expect(m.data).toEqual({ aula_id: a2.id, estado: 'activa' })
    const { data, error } = await familias(cli.p1!, x.id)
    expect(error).toBeNull()
    expect(data!.map((r) => Object.keys(r).sort())).toEqual([FAMILIAS])
    expect(data![0]).toMatchObject({ nino_id: k1.id, parentesco: 'madre', telefono: '600111222' })
  })

  it('la estructura: las aulas del curso activo con su personal; sin la de baja ni la de otro curso', async () => {
    for (const c of [cli.p1!, cli.ad!]) {
      const { data, error } = await estructura(c, x.id)
      expect(error).toBeNull()
      expect(data!.map((r) => Object.keys(r).sort())).toEqual([ESTRUCTURA, ESTRUCTURA])
      expect(data!.map((r) => [r.aula_id, r.tipo_personal_aula])).toEqual([
        [a1.id, 'profesora'],
        [a2.id, 'profesora'],
      ])
    }
  })

  it('L1: P1 no lee la ficha ni los tutores de K2, de otra aula del mismo centro', async () => {
    expect(await esProfe(cli.p2!, k2.id)).toBe(true)
    expect((await ficha(cli.p1!, k2.id)).error?.code).toBe('42501')
    expect((await tutores(cli.p1!, k2.id)).error?.code).toBe('42501')
  })

  it('L3: la profesora de otro centro no lee nada de X, ni P1 la estructura de Y', async () => {
    expect((await estructura(cli.px!, y.id)).error).toBeNull()
    expect(await lasCuatro(cli.px!)).toEqual(['42501', '42501', '42501', '42501'])
    expect((await estructura(cli.p1!, y.id)).error?.code).toBe('42501')
  })

  it('L4: la profesora de baja no lee nada, tampoco con su asignación reabierta a mano y otro rol vivo en el centro', async () => {
    const rol = await serviceClient
      .from('roles_usuario')
      .select('deleted_at')
      .eq('usuario_id', pb.id)
      .eq('rol', 'profe')
      .single()
    expect(rol.data?.deleted_at).not.toBeNull()
    expect(await lasCuatro(cli.pb!)).toEqual(['42501', '42501', '42501', '42501'])
    const antes = await serviceClient
      .from('profes_aulas')
      .select('fecha_fin')
      .eq('profe_id', pb.id)
      .single()
    expect(antes.data?.fecha_fin).not.toBeNull()
    // Sigue en el centro con otro rol vivo (la profesora que además es madre de un niño del centro). Sin él,
    // `curso_activo_de_centro` ya le da NULL por no pertenecer al centro, y la línea de `es_profe_en_centro`
    // no se distinguía: la mutación que la quitaba salía verde (M3, 2026-12-16).
    const otroRol = await serviceClient
      .from('roles_usuario')
      .insert({ usuario_id: pb.id, centro_id: x.id, rol: 'tutor_legal' })
      .select('id')
      .single()
    expect(otroRol.error).toBeNull()
    const reabre = await serviceClient
      .from('profes_aulas')
      .update({ fecha_fin: null })
      .eq('profe_id', pb.id)
    try {
      expect(reabre.error).toBeNull()
      // Premisa: pertenece al centro y su asignación está abierta en el curso activo; solo no es profesora.
      expect((await cli.pb!.rpc('pertenece_a_centro', { p_centro_id: x.id })).data).toBe(true)
      expect((await cli.pb!.rpc('es_profe_en_centro', { p_centro_id: x.id })).data).toBe(false)
      expect((await cli.pb!.rpc('curso_activo_de_centro', { p_centro_id: x.id })).data).toBe(c1.id)
      expect((await ficha(cli.pb!, k1.id)).error?.code).toBe('42501')
    } finally {
      await serviceClient
        .from('profes_aulas')
        .update({ fecha_fin: antes.data!.fecha_fin })
        .eq('profe_id', pb.id)
      if (otroRol.data) await serviceClient.from('roles_usuario').delete().eq('id', otroRol.data.id)
    }
  })

  it('L5: con la asignación en un curso que no es el activo, ni la ficha ni las familias', async () => {
    const pa = await serviceClient
      .from('profes_aulas')
      .select('aula_id, curso_academico_id, fecha_fin')
      .eq('profe_id', p3.id)
      .single()
    expect(pa.data).toEqual({ aula_id: a1.id, curso_academico_id: c2.id, fecha_fin: null })
    expect((await ficha(cli.p3!, k1.id)).error?.code).toBe('42501')
    const f = await familias(cli.p3!, x.id)
    expect(f.error).toBeNull()
    expect(f.data).toEqual([])
  })

  it('L8: ni la tutora ni el autorizado del niño leen ninguna de las cuatro', async () => {
    const v = await serviceClient
      .from('vinculos_familiares')
      .select('usuario_id')
      .eq('nino_id', k1.id)
    expect(v.data!.map((r) => r.usuario_id).sort()).toEqual([t1.id, au.id].sort())
    expect(await lasCuatro(cli.t1!)).toEqual(['42501', '42501', '42501', '42501'])
    expect(await lasCuatro(cli.au!)).toEqual(['42501', '42501', '42501', '42501'])
  })

  it('la definición: una matrícula activa en la misma aula pero de otro curso no hace al niño «de mis aulas»', async () => {
    const m = await serviceClient
      .from('matriculas')
      .insert({ nino_id: k2.id, aula_id: a1.id, curso_academico_id: c2.id, estado: 'activa' })
      .select('id')
      .single()
    const pa = await serviceClient
      .from('profes_aulas')
      .insert({
        profe_id: p1.id,
        aula_id: a1.id,
        curso_academico_id: c2.id,
        fecha_inicio: '2027-09-01',
        tipo_personal_aula: 'profesora',
      })
      .select('id')
      .single()
    try {
      expect(m.error).toBeNull()
      expect(pa.error).toBeNull()
      expect(await esProfe(cli.p1!, k2.id)).toBe(false)
      expect((await ficha(cli.p1!, k2.id)).error?.code).toBe('42501')
    } finally {
      if (pa.data) await serviceClient.from('profes_aulas').delete().eq('id', pa.data.id)
      if (m.data) await serviceClient.from('matriculas').delete().eq('id', m.data.id)
    }
  })

  // El estado de partida ya no lo alcanza nadie por la API (la puerta del curso activo, L11): es el que dejaba
  // «Activar» antes de ella, y se monta como postgres en la BD efímera. Mide la línea del curso activo de la
  // definición única, que Jose decidió para ese estado.
  it('la alineación: con el curso que deja de ser el activo, P1 ya no es profesora de K1 por la puerta vieja', async () => {
    expect(await esProfe(cli.p1!, k1.id)).toBe(true)
    const r = await cli.p1!.rpc('es_redactor_de_nino', { p_nino_id: k1.id })
    expect(r.data).toBe(true)
    forzarCursoCerradoSinCerrarCurso(c1.id)
    try {
      const fuera = await serviceClient
        .from('cursos_academicos')
        .select('estado')
        .eq('id', c1.id)
        .single()
      expect(fuera.data?.estado).toBe('cerrado')
      const viva = await serviceClient
        .from('matriculas')
        .select('estado')
        .eq('nino_id', k1.id)
        .eq('curso_academico_id', c1.id)
        .single()
      expect(viva.data?.estado).toBe('activa')
      expect(await esProfe(cli.p1!, k1.id)).toBe(false)
      expect((await cli.p1!.rpc('es_redactor_de_nino', { p_nino_id: k1.id })).data).toBe(false)
      // La puerta vieja de la ficha: `ninos_profe_select` deja de dar la fila.
      const n = await cli.p1!.from('ninos').select('id').eq('id', k1.id)
      expect(n.error).toBeNull()
      expect(n.data).toEqual([])
    } finally {
      const vuelve = await serviceClient
        .from('cursos_academicos')
        .update({ estado: 'activo' })
        .eq('id', c1.id)
      expect(vuelve.error).toBeNull()
    }
  })

  it('L6 y L7: la salida exacta en el catálogo, y ninguna columna cerrada se abre', () => {
    const r = consultaBase(`SELECT
      pg_get_function_result('public.estructura_del_centro(uuid)'::regprocedure) || E'\\n' ||
      pg_get_function_result('public.familias_de_mis_aulas(uuid)'::regprocedure) || E'\\n' ||
      pg_get_function_result('public.ficha_nino_de_mi_aula(uuid)'::regprocedure) || E'\\n' ||
      pg_get_function_result('public.tutores_de_nino_de_mi_aula(uuid)'::regprocedure) || E'\\n' ||
      has_column_privilege('authenticated', 'public.ninos', 'dni', 'SELECT') || '/' ||
      has_column_privilege('authenticated', 'public.ninos', 'direccion_calle', 'SELECT') || '/' ||
      has_column_privilege('authenticated', 'public.familia_tutores', 'dni_numero', 'SELECT') || '/' ||
      has_column_privilege('authenticated', 'public.familia_tutores', 'telefono', 'SELECT') || '/' ||
      has_column_privilege('authenticated', 'public.ninos', 'nombre', 'SELECT')`).split('\n')
    expect(r).toEqual([
      'TABLE(aula_id uuid, aula_nombre text, persona_nombre text, tipo_personal_aula tipo_personal_aula)',
      'TABLE(aula_id uuid, aula_nombre text, nino_id uuid, nino_nombre text, nino_apellidos text, tutor_nombre text, parentesco parentesco, telefono text)',
      'TABLE(direccion_calle text, direccion_numero text, direccion_cp text, direccion_ciudad text, direccion_provincia text, estado_civil_familia estado_civil, hermanos_total smallint, hermanos_lugar smallint)',
      'TABLE(nombre text, tipo_vinculo tipo_vinculo, parentesco parentesco, descripcion_parentesco text, telefono text, direccion_calle text, direccion_numero text, direccion_cp text, direccion_ciudad text)',
      // Control positivo al final: la sesión sí lee una columna de identidad.
      'false/false/false/false/true',
    ])
  })
})

describe('La puerta del curso activo: solo sale por pasar de curso', () => {
  let x: { id: string }
  let ad: TestUser
  let di: TestUser
  let p1: TestUser
  let k1: TestNino
  let c1: { id: string }
  let c2: { id: string }
  let a2: { id: string }
  let matC1: string

  beforeAll(async () => {
    x = await createTestCentro('Centro Puerta Curso')
    c1 = await createTestCurso(x.id)
    c2 = await createTestCurso(x.id, 'planificado')
    const a1 = await createTestAula(x.id, c1.id, 'Aula Puerta A1')
    a2 = await createTestAula(x.id, c2.id, 'Aula Puerta A2')
    ad = await createTestUser({ nombre: 'Admin Demo Puerta' })
    di = await createTestUser({ nombre: 'Directora Demo Puerta' })
    p1 = await createTestUser({ nombre: 'Profe Demo Puerta' })
    await asignarRol(ad.id, x.id, 'admin')
    await asignarRol(di.id, x.id, 'directora')
    await asignarRol(p1.id, x.id, 'profe')
    await asignarProfeAula(p1.id, a1.id, c1.id)
    k1 = await createTestNino(x.id, 'Niño Demo Puerta')
    matC1 = await matricular(k1.id, a1.id, c1.id)
  })

  afterAll(async () => {
    await deleteTestCentro(x.id)
    for (const u of [ad, di, p1]) if (u) await deleteTestUser(u.id)
  })

  async function estadoDeC1() {
    const c = await serviceClient
      .from('cursos_academicos')
      .select('estado, deleted_at')
      .eq('id', c1.id)
      .single()
    const m = await serviceClient.from('matriculas').select('estado').eq('id', matC1).single()
    return { curso: c.data, matricula: m.data?.estado }
  }

  it('L11: ni la admin ni la directora (sesión) ni la clave de servicio sacan el curso de activo por la API', async () => {
    const cAdmin = await clientFor(ad)
    const cDir = await clientFor(di)
    // Premisa: C1 es el activo, con K1 en él y P1 su profesora; y las dos sesiones escriben en la fila (ancla).
    expect((await serviceClient.rpc('curso_activo_de_centro', { p_centro_id: x.id })).data).toBe(
      c1.id
    )
    expect((await (await clientFor(p1)).rpc('es_profe_de_nino', { p_nino_id: k1.id })).data).toBe(
      true
    )
    for (const c of [cAdmin, cDir]) {
      const nombre = await c
        .from('cursos_academicos')
        .update({ nombre: `Curso puerta ${Math.random().toString(36).slice(2, 8)}` })
        .eq('id', c1.id)
        .select('id')
      expect(nombre.error).toBeNull()
      expect(nombre.data).toHaveLength(1)
    }

    const quienes = [
      ['la admin', cAdmin],
      ['la directora', cDir],
      ['la clave de servicio', serviceClient],
    ] as const
    const cambios = [
      ['cerrado', { estado: 'cerrado' as const }],
      ['planificado', { estado: 'planificado' as const }],
      ['borrado', { deleted_at: new Date().toISOString() }],
    ] as const
    const medido: string[] = []
    for (const [quien, c] of quienes) {
      for (const [que, cambio] of cambios) {
        const r = await c.from('cursos_academicos').update(cambio).eq('id', c1.id).select('id')
        medido.push(`${quien} ${que}: ${r.error?.code}/${r.error?.hint}`)
      }
    }
    expect(medido).toEqual([
      'la admin cerrado: 42501/pasar_de_curso',
      'la admin planificado: 42501/pasar_de_curso',
      'la admin borrado: 42501/pasar_de_curso',
      'la directora cerrado: 42501/pasar_de_curso',
      'la directora planificado: 42501/pasar_de_curso',
      'la directora borrado: 42501/pasar_de_curso',
      'la clave de servicio cerrado: 42501/pasar_de_curso',
      'la clave de servicio planificado: 42501/pasar_de_curso',
      'la clave de servicio borrado: 42501/pasar_de_curso',
    ])
    expect(await estadoDeC1()).toEqual({
      curso: { estado: 'activo', deleted_at: null },
      matricula: 'activa',
    })
  })

  it('L11: la sesión no puede poner el marcador: set_config no está en la API', async () => {
    const cAdmin = await clientFor(ad)
    // Ancla: la misma sesión sí llama a una función de la API.
    expect((await cAdmin.rpc('curso_activo_de_centro', { p_centro_id: x.id })).data).toBe(c1.id)
    const r = await cAdmin.rpc(
      'set_config' as never,
      {
        setting_name: 'app.cerrar_curso',
        new_value: c1.id,
        is_local: true,
      } as never
    )
    expect(r.error?.code).toBe('PGRST202')
    expect(r.data).toBeNull()
  })

  it('L12: la directora no borra el curso activo con una matrícula: 23503 de matriculas, y sigue', async () => {
    const cDir = await clientFor(di)
    const r = await cDir.from('cursos_academicos').delete().eq('id', c1.id).select('id')
    expect(r.error?.code).toBe('23503')
    expect(r.error?.message).toContain('"matriculas"')
    expect(await estadoDeC1()).toEqual({
      curso: { estado: 'activo', deleted_at: null },
      matricula: 'activa',
    })
  })

  it('L11, control positivo: pasar de curso (cerrar_curso, la admin) sí cierra C1, con lo suyo', async () => {
    const pend = await serviceClient
      .from('matriculas')
      .insert({
        estado: 'pendiente',
        nino_id: k1.id,
        aula_id: a2.id,
        curso_academico_id: c2.id,
        fecha_alta: cursoDeTest().inicio,
      })
      .select('id')
      .single()
    expect(pend.error).toBeNull()
    const cAdmin = await clientFor(ad)
    const r = await cAdmin.rpc('cerrar_curso', { p_curso_destino_id: c2.id })
    expect(r.error).toBeNull()
    expect((r.data as { cerrado: boolean }).cerrado).toBe(true)
    expect((await serviceClient.rpc('curso_activo_de_centro', { p_centro_id: x.id })).data).toBe(
      c2.id
    )
    expect(await estadoDeC1()).toEqual({
      curso: { estado: 'cerrado', deleted_at: null },
      matricula: 'baja',
    })
    const nueva = await serviceClient
      .from('matriculas')
      .select('estado')
      .eq('id', pend.data!.id)
      .single()
    expect(nueva.data?.estado).toBe('activa')
    const pa = await serviceClient
      .from('profes_aulas')
      .select('fecha_fin')
      .eq('profe_id', p1.id)
      .single()
    expect(pa.data?.fecha_fin).not.toBeNull()
  })
})
