import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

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
 * El cobro de cada centro es suyo, y cada centro en el que el niño tuvo matrícula en el mes le factura el mes
 * entero (`20270218120000`; decisiones `docs/specs/fallos-leidos-c/decisiones/2026-11-30-los-centros-no-se-cruzan.md`,
 * `2026-11-30-la-baja-a-mitad-de-mes-paga-el-mes.md`, `2026-12-01-el-mes-de-cada-centro-es-el-cien-por-cien.md` y
 * `2026-12-01-la-linea-del-centro-viejo-nombra-al-nino-que-se-fue.md`).
 *
 * Las escenas son las del ensayo en producción (terminado en RAISE), más la que el ensayo no podía ver: allí todo
 * iba en una transacción y `now()` era el mismo en todas las salidas; aquí cada sesión es la suya, así que el niño
 * que va de A a B, vuelve y se va otra vez (kR2) distingue «la última salida».
 *
 * Quién es quién: dA, admin de A; dAB, directora de A y admin de B (la que mueve a un niño de centro); dB, directora
 * de B. Los centros, cursos, aulas, familias, niños, sus matrículas de septiembre y el catálogo los pone el fixture,
 * como en los demás tests de recibos; lo que pasa en el mes (cuotas, partes, bajas, cambios de aula y de centro,
 * matrículas nuevas, la tanda y las líneas a mano) lo hace la sesión de quien lo hace en la app. El panel, el
 * detalle del recibo y la acción de generar son los de la app, con la sesión de dA. Fixtures ficticios.
 */

const sesion = vi.hoisted(() => ({ actual: null as SupabaseClient<Database> | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('test: falta la sesión de quien actúa')
    return sesion.actual
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { generarRecibosMes } = await import('@/features/recibos/actions/generar-recibos-mes')
const { getRecibosMesPanel } = await import('@/features/recibos/queries/get-recibos-mes-panel')
const { getReciboAdminDetalle } =
  await import('@/features/recibos/queries/get-recibo-admin-detalle')

// El mes: octubre del curso de test (todo él dentro del curso, del 1 de septiembre al 31 de agosto).
const ANIO = Number(cursoDeTest().inicio.slice(0, 4))
const MES = 10
const dia = (d: number) => `${ANIO}-10-${String(d).padStart(2, '0')}`
const FIN_SEPT = `${ANIO}-09-20`

let dA: TestUser
let dAB: TestUser
let dB: TestUser
let cA: SupabaseClient<Database>
let cAB: SupabaseClient<Database>
let cB: SupabaseClient<Database>
let A: string
let B: string
let SA: string
let DA: string
let SB: string
let aA1: string
let aA2: string
let aDA: string
let aB: string

/** id → etiqueta legible (niños y familias), para que los asertos digan quién. */
const etiqueta = new Map<string, string>()
/** etiqueta → id */
const id: Record<string, string> = {}
/** etiqueta del niño → su nombre y apellidos en la ficha (lo que se congela al salir). */
const nombre: Record<string, string> = {}

const nino = async (centro: string, et: string) => {
  const n = await createTestNino(centro, `Cobro ${et}`)
  id[et] = n.id
  etiqueta.set(n.id, et)
  nombre[et] = `Cobro ${et} Apellido Test`
  id[`f_${et}`] = n.familia_id
  etiqueta.set(n.familia_id, `f_${et}`)
  return n.id
}
const familia = async (centro: string, et: string) => {
  const f = await createTestFamilia(centro)
  id[et] = f
  etiqueta.set(f, et)
  return f
}
const concepto = async (
  centro: string,
  nombreC: string,
  importe: number,
  o: { diario?: boolean; manual?: boolean; signo?: 1 | -1; comedor?: boolean } = {}
) => {
  const { data, error } = await serviceClient
    .from('conceptos_cobro')
    .insert({
      centro_id: centro,
      nombre: nombreC,
      tipo_concepto: o.diario ? 'diario' : 'mensual',
      aplicacion: o.manual ? 'manual' : 'automatico',
      tipo_valor: 'fijo',
      signo: o.signo ?? 1,
      ambito: 'nino',
      importe_centimos: importe,
      servicio: o.diario || o.comedor ? 'comedor' : null,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`concepto ${nombreC}: ${error?.message}`)
  id[nombreC] = data.id
}

/** Un paso de la app con la sesión de quien lo hace: si falla, el test se para aquí, nombrándolo. */
async function paso(que: string, p: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await p
  if (error) throw new Error(`${que}: ${error.message}`)
}
const baja = (c: SupabaseClient<Database>, et: string, fecha: string) =>
  paso(
    `baja de ${et}`,
    c
      .from('matriculas')
      .update({ estado: 'baja', fecha_baja: fecha, motivo_baja: 'se va' })
      .eq('nino_id', id[et]!)
      .is('fecha_baja', null)
      .in('estado', ['activa', 'pendiente'])
  )
const mover = (et: string, centro: string, fam: string) =>
  paso(
    `${et} cambia de centro`,
    cAB.from('ninos').update({ centro_id: centro, familia_id: id[fam]! }).eq('id', id[et]!)
  )
const alta = (
  c: SupabaseClient<Database>,
  et: string,
  aula: string,
  curso: string,
  fecha: string,
  estado: 'activa' | 'pendiente' = 'activa'
) =>
  paso(
    `matrícula de ${et}`,
    c.from('matriculas').insert({
      nino_id: id[et]!,
      aula_id: aula,
      curso_academico_id: curso,
      fecha_alta: fecha,
      estado,
    })
  )
const asigna = (c: SupabaseClient<Database>, centro: string, et: string, conceptoNombre: string) =>
  paso(
    `${conceptoNombre} a ${et}`,
    c.from('asignacion_concepto').insert({
      cantidad_default: 1,
      centro_id: centro,
      concepto_id: id[conceptoNombre]!,
      nino_id: id[et]!,
      origen: 'manual',
    })
  )
const comedor = (c: SupabaseClient<Database>, centro: string, et: string, fecha: string) =>
  paso(
    `comedor de ${et} el ${fecha}`,
    c.from('parte_servicio_diario').insert({
      centro_id: centro,
      nino_id: id[et]!,
      fecha,
      servicio: 'comedor',
      presente: true,
    })
  )
const proponer = (c: SupabaseClient<Database>, centro: string) =>
  paso('proponer_asignaciones', c.rpc('proponer_asignaciones', { p_centro_id: centro }))
const generar = (c: SupabaseClient<Database>, centro: string) =>
  paso(
    'generar_recibos_mes',
    c.rpc('generar_recibos_mes', { p_centro_id: centro, p_anio: ANIO, p_mes: MES })
  )

interface LineaLeida {
  recibo_id: string
  nino_id: string | null
  nino_nombre: string | null
  descripcion: string
  importe_centimos: number
}
/** Los recibos regulares del mes de un centro (id → familia) y sus líneas, leídos con el servicio. */
async function mes(centro: string) {
  const { data: recibos, error } = await serviceClient
    .from('recibos')
    .select('id, familia_id')
    .eq('centro_id', centro)
    .eq('anio', ANIO)
    .eq('mes', MES)
    .eq('es_esporadico', false)
    .is('deleted_at', null)
  if (error) throw new Error(`recibos: ${error.message}`)
  const familiaDe = new Map((recibos ?? []).map((r) => [r.id, r.familia_id]))
  const ids = [...familiaDe.keys()]
  const { data: lineas, error: e2 } = ids.length
    ? await serviceClient
        .from('lineas_recibo')
        .select('recibo_id, nino_id, nino_nombre, descripcion, importe_centimos')
        .in('recibo_id', ids)
    : { data: [] as LineaLeida[], error: null }
  if (e2) throw new Error(`líneas: ${e2.message}`)
  return { familiaDe, lineas: (lineas ?? []) as LineaLeida[] }
}
/** «descripción=importe» de las líneas del niño en ese centro (o «nada»), ordenadas. */
async function de(centro: string, et: string, fam?: string) {
  const { familiaDe, lineas } = await mes(centro)
  const suyas = lineas
    .filter((l) => l.nino_id === id[et] && (!fam || familiaDe.get(l.recibo_id) === id[fam]))
    .map((l) => `${l.descripcion}=${l.importe_centimos}`)
    .sort()
  return suyas.length ? suyas.join(' ; ') : 'nada'
}
/** Las familias con recibo regular del mes en ese centro, por su etiqueta. */
async function recibosDe(centro: string) {
  const { familiaDe } = await mes(centro)
  return [...familiaDe.values()].map((f) => etiqueta.get(f) ?? 'ajena').sort()
}

beforeAll(async () => {
  ;[dA, dAB, dB] = await Promise.all([
    createTestUser({ nombre: 'Dirección cobro A' }),
    createTestUser({ nombre: 'Dirección cobro A y B' }),
    createTestUser({ nombre: 'Dirección cobro B' }),
  ])
  A = (await createTestCentro('Centro Cobro A')).id
  B = (await createTestCentro('Centro Cobro B')).id
  await asignarRol(dA.id, A, 'admin')
  await asignarRol(dAB.id, A, 'directora')
  await asignarRol(dAB.id, B, 'admin')
  await asignarRol(dB.id, B, 'directora')
  ;[cA, cAB, cB] = await Promise.all([clientFor(dA), clientFor(dAB), clientFor(dB)])
  SA = (await createTestCurso(A, 'activo')).id
  DA = (await createTestCurso(A, 'planificado')).id
  SB = (await createTestCurso(B, 'activo')).id
  aA1 = (await createTestAula(A, SA)).id
  aA2 = (await createTestAula(A, SA)).id
  aDA = (await createTestAula(A, DA)).id
  aB = (await createTestAula(B, SB)).id

  // Fixture: los niños de A con su matrícula de septiembre, kB0 en B (nunca estuvo en A) y el catálogo.
  for (const et of [
    'kSigue',
    'kBaja',
    'kNuevo',
    'kAula',
    'kM',
    'kM2',
    'kR',
    'kR2',
    'kDic',
    'kDic2',
    'kFeb',
  ])
    await nino(A, et)
  await nino(B, 'kB0')
  for (const [et, inc] of [
    ['kNuevo', dia(15)],
    ['kFeb', `${ANIO}-11-03`],
  ] as const) {
    const { error } = await serviceClient
      .from('ninos')
      .update({ fecha_incorporacion: inc })
      .eq('id', id[et]!)
    if (error) throw new Error(`incorporación de ${et}: ${error.message}`)
  }
  for (const et of [
    'kSigue',
    'kBaja',
    'kNuevo',
    'kAula',
    'kM',
    'kM2',
    'kR',
    'kR2',
    'kDic',
    'kDic2',
    'kFeb',
  ])
    await matricular(id[et]!, aA1, SA)
  await familia(B, 'fBM')
  await familia(B, 'fBM2')
  await familia(B, 'fBR')
  await familia(A, 'fR2')
  await familia(B, 'fBR2')
  await familia(A, 'fR2b')
  await concepto(A, 'Cuota A', 10000)
  await concepto(B, 'Cuota B', 20000)
  await concepto(A, 'Comedor A', 500, { diario: true })
  await concepto(B, 'Comedor B', 700, { diario: true })
  await concepto(A, 'Desc A', 1000, { manual: true, signo: -1 })
  await concepto(B, 'Desc B', 2000, { manual: true, signo: -1 })
  await concepto(A, 'Comedor mensual A', 3000, { manual: true, comedor: true })
  await concepto(B, 'Comedor mensual B', 3000, { manual: true, comedor: true })

  // Lo que pasó antes del mes: kDic, archivado el 20 de septiembre; kDic2, de baja ese día, y su propuesta del
  // curso que viene, pendiente, de baja el 5 de octubre sin haberse activado nunca.
  await proponer(cA, A)
  await paso(
    'kDic archivado',
    cA.rpc('archivar_nino', { p_nino_id: id.kDic!, p_motivo: 'se fue', p_fecha_baja: FIN_SEPT })
  )
  await baja(cA, 'kDic2', FIN_SEPT)
  await alta(cA, 'kDic2', aDA, DA, FIN_SEPT, 'pendiente')

  // Octubre, en A.
  await comedor(cA, A, 'kM2', dia(4))
  await comedor(cA, A, 'kM', dia(5))
  await asigna(cA, A, 'kM', 'Desc A')
  await asigna(cA, A, 'kM', 'Comedor mensual A')
  // dA quita a mano la Cuota A de kM2, como la app (`desasignar-concepto.ts`): con el reloj de quien la quita.
  await paso(
    'dA quita la Cuota A de kM2',
    cA
      .from('asignacion_concepto')
      .update({ deleted_at: new Date().toISOString() })
      .eq('nino_id', id.kM2!)
      .eq('concepto_id', id['Cuota A']!)
      .is('deleted_at', null)
  )
  await baja(cA, 'kDic2', dia(5))
  await paso(
    'kBaja archivado el 10',
    cA.rpc('archivar_nino', { p_nino_id: id.kBaja!, p_motivo: 'se va', p_fecha_baja: dia(10) })
  )
  await baja(cA, 'kAula', dia(12))
  await alta(cA, 'kAula', aA2, SA, dia(12))

  // kM y kM2 se van a B el 7.
  await baja(cA, 'kM', dia(7))
  await baja(cA, 'kM2', dia(7))
  await mover('kM', B, 'fBM')
  await mover('kM2', B, 'fBM2')
  await alta(cB, 'kM', aB, SB, dia(8))
  await alta(cB, 'kM2', aB, SB, dia(8), 'pendiente')
  await proponer(cB, B)
  await asigna(cB, B, 'kM', 'Desc B')
  await asigna(cB, B, 'kM2', 'Comedor mensual B')
  await asigna(cB, B, 'kM2', 'Cuota B')
  await comedor(cB, B, 'kM', dia(20))
  await comedor(cB, B, 'kM', dia(21))

  // kR: de A a B el 2 y vuelta a A el 5, con familia nueva.
  await baja(cA, 'kR', dia(2))
  await mover('kR', B, 'fBR')
  await alta(cB, 'kR', aB, SB, dia(3))
  await baja(cB, 'kR', dia(4))
  await mover('kR', A, 'fR2')
  await alta(cA, 'kR', aA1, SA, dia(5))
  await asigna(cA, A, 'kR', 'Cuota A')

  // kR2: de A a B, vuelta a A con otra familia (fR2b) y otra cuota, y otra vez a B.
  await baja(cA, 'kR2', dia(2))
  await mover('kR2', B, 'fBR2')
  await alta(cB, 'kR2', aB, SB, dia(3))
  await baja(cB, 'kR2', dia(4))
  await mover('kR2', A, 'fR2b')
  await alta(cA, 'kR2', aA1, SA, dia(5))
  await asigna(cA, A, 'kR2', 'Comedor mensual A')
  await baja(cA, 'kR2', dia(6))
  await mover('kR2', B, 'fBR2')
  await alta(cB, 'kR2', aB, SB, dia(7))

  // La tanda del 15, con la sesión de cada Dirección.
  await generar(cA, A)
  await generar(cB, B)
}, 240_000)

afterAll(async () => {
  comoPostgres(`DROP TRIGGER IF EXISTS zz_test_falla_cobro ON public.lineas_recibo;
DROP FUNCTION IF EXISTS public.test_falla_cobro();`)
  for (const c of [B, A]) {
    if (!c) continue
    await serviceClient.from('recibos_no_generados').delete().eq('centro_id', c)
    await serviceClient.from('cierre_mensual').delete().eq('centro_id', c)
    await serviceClient.from('lineas_recibo').delete().eq('centro_id', c)
    await serviceClient.from('recibos').delete().eq('centro_id', c)
    await serviceClient.from('asignacion_concepto').delete().eq('centro_id', c)
    await serviceClient.from('parte_servicio_diario').delete().eq('centro_id', c)
    await serviceClient.from('conceptos_cobro').delete().eq('centro_id', c)
  }
  // Los niños que se movieron son hoy de un centro que no es el de su primera familia: se borran por id.
  const ninos = Object.entries(id)
    .filter(([et]) => /^k/.test(et))
    .map(([, v]) => v)
  if (ninos.length) {
    await serviceClient.from('matriculas').delete().in('nino_id', ninos)
    await serviceClient.from('ninos').delete().in('id', ninos)
  }
  for (const c of [B, A]) if (c) await deleteTestCentro(c)
  for (const u of [dA, dAB, dB]) if (u) await deleteTestUser(u.id)
}, 120_000)

describe('premisas: los hechos del mes los hizo la sesión de cada uno', () => {
  it('las salidas quedaron apuntadas con el centro, la familia y el nombre que dejaron', () => {
    const filas =
      comoPostgres(`SELECT nino_id || '|' || centro_id || '|' || familia_id || '|' || nino_nombre
  FROM privado.salidas_de_centro WHERE nino_id IN ('${id.kM}', '${id.kM2}', '${id.kR}', '${id.kR2}') ORDER BY id;`)
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          const [n, c, f, nom] = l.split('|')
          return `${etiqueta.get(n!)}:${c === A ? 'A' : 'B'}:${etiqueta.get(f!)}:${nom === nombre[etiqueta.get(n!)!] ? 'nombre' : nom}`
        })
    expect(filas).toEqual([
      'kM:A:f_kM:nombre',
      'kM2:A:f_kM2:nombre',
      'kR:A:f_kR:nombre',
      'kR:B:fBR:nombre',
      'kR2:A:f_kR2:nombre',
      'kR2:B:fBR2:nombre',
      'kR2:A:fR2b:nombre',
    ])
  })

  it('la Dirección de A ya no puede leer la ficha de kM: por eso su nombre se congela', async () => {
    const { data, error } = await cA.from('ninos').select('id').eq('id', id.kM!)
    expect(error).toBeNull()
    expect(data).toEqual([])
  })
})

describe('cada centro en el que el niño tuvo matrícula en el mes le factura el mes entero', () => {
  it('control positivo: el que sigue y el que se incorpora el 15 cobran lo de siempre', async () => {
    expect(await de(A, 'kSigue')).toBe('Cuota A=10000')
    expect(await de(A, 'kNuevo')).toBe('Cuota A (17 de 31 días)=5484')
  })

  it('el de baja el 10, el mes entero; el que cambia de aula, una vez', async () => {
    expect(await de(A, 'kBaja')).toBe('Cuota A=10000')
    expect(await de(A, 'kAula')).toBe('Cuota A=10000')
  })

  it('el que no estuvo en el mes no se factura: baja en septiembre, nunca activo, incorporado en noviembre', async () => {
    expect([await de(A, 'kDic'), await de(A, 'kDic2'), await de(A, 'kFeb')]).toEqual([
      'nada',
      'nada',
      'nada',
    ])
  })

  it('el que se fue a B el 7: A le factura el mes entero a la familia que dejó, con sus cuotas de A', async () => {
    // kM tiene la mensual de comedor de A: su día de comedor de A no se cobra aparte (PR-4).
    expect(await de(A, 'kM', 'f_kM')).toBe('Comedor mensual A=3000 ; Cuota A=10000 ; Desc A=-1000')
    // kM2: su Cuota A se la quitó la Dirección a mano (no vuelve); su día de comedor de A, sí.
    expect(await de(A, 'kM2', 'f_kM2')).toBe('Comedor A (1 días)=500')
  })

  it('y B le factura su mes: solo sus días, sus cuotas y su descuento', async () => {
    expect(await de(B, 'kM')).toBe('Comedor B (2 días)=1400 ; Cuota B=20000 ; Desc B=-2000')
    expect(await de(B, 'kM2')).toBe('nada')
  })

  it('el que se fue y volvió: una vez, en la familia de ahora', async () => {
    expect(await de(A, 'kR', 'fR2')).toBe('Cuota A=10000')
    expect(await de(A, 'kR', 'f_kR')).toBe('nada')
  })

  it('el que se fue dos veces: a la familia de su última salida, con las cuotas que cerró esa salida', async () => {
    expect(await de(A, 'kR2', 'fR2b')).toBe('Comedor mensual A=3000')
    expect(await de(A, 'kR2', 'f_kR2')).toBe('nada')
  })

  it('los recibos de cada centro son los de sus familias de este mes', async () => {
    expect(await recibosDe(A)).toEqual([
      'fR2',
      'fR2b',
      'f_kAula',
      'f_kBaja',
      'f_kM',
      'f_kM2',
      'f_kNuevo',
      'f_kSigue',
    ])
    expect(await recibosDe(B)).toEqual(['fBM'])
  })
})

describe('la línea del niño que se fue lleva su nombre congelado', () => {
  it('las líneas de A del niño que se fue, con su nombre; las demás, sin él (sale de la ficha)', async () => {
    const { lineas } = await mes(A)
    const deKM = lineas.filter((l) => l.nino_id === id.kM)
    expect(deKM.length).toBe(3)
    expect(new Set(deKM.map((l) => l.nino_nombre))).toEqual(new Set([nombre.kM]))
    const deKSigue = lineas.filter((l) => l.nino_id === id.kSigue)
    expect(deKSigue.map((l) => l.nino_nombre)).toEqual([null])
  })

  it('el panel del mes de la Dirección de A enseña el recibo de la familia que dejó, con el nombre, y el de baja', async () => {
    sesion.actual = cA
    const panel = await getRecibosMesPanel(A, ANIO, MES)
    const fila = (et: string) => panel.filas.find((f) => f.familiaId === id[et])
    expect(
      fila('f_kM')?.recibo,
      'el recibo de la familia que dejó kM sale en el panel'
    ).toBeTruthy()
    expect(new Set(fila('f_kM')!.recibo!.lineas.map((l) => l.ninoNombre))).toEqual(
      new Set([nombre.kM])
    )
    expect(fila('f_kBaja')?.recibo, 'el recibo de kBaja sale en el panel').toBeTruthy()
    expect(new Set(fila('f_kBaja')!.recibo!.lineas.map((l) => l.ninoNombre))).toEqual(
      new Set([nombre.kBaja])
    )
    expect(new Set(fila('f_kSigue')!.recibo!.lineas.map((l) => l.ninoNombre))).toEqual(
      new Set([nombre.kSigue])
    )
    expect(panel.noGenerados).toEqual([])
  })

  it('el detalle del recibo, con la sesión de dA: el nombre que tenía, no un hueco', async () => {
    sesion.actual = cA
    const { familiaDe } = await mes(A)
    const recibo = [...familiaDe.entries()].find(([, f]) => f === id.f_kM)![0]
    const r = await getReciboAdminDetalle(recibo, id.f_kM!, A)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.desglose.gruposHijo.map((g) => g.ninoNombre)).toEqual([nombre.kM])
  })
})

describe('la tanda no se cae entera: lo que no puede facturar lo dice, con el nombre y el motivo', () => {
  // La falla se INYECTA (no hay hoy una familia que falle sola, y eso es lo bueno): un trigger que rechaza las
  // líneas de kSigue, solo en la BD efímera del CI. Se quita en este mismo bloque, y en el afterAll por si acaso.
  it('con una familia que falla, la acción de generar emite las demás y cuenta la que no', async () => {
    comoPostgres(`CREATE FUNCTION public.test_falla_cobro() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'falla inyectada por el test' USING ERRCODE = 'P0001'; END $f$;
CREATE TRIGGER zz_test_falla_cobro BEFORE INSERT ON public.lineas_recibo
  FOR EACH ROW WHEN (NEW.nino_id = '${id.kSigue}') EXECUTE FUNCTION public.test_falla_cobro();`)
    try {
      sesion.actual = cA
      const r = await generarRecibosMes({ anio: ANIO, mes: MES }, A)
      expect(r.success, 'la tanda no se cae entera').toBe(true)
      if (!r.success) return
      expect(r.data).toEqual({ generados: 7, noGenerados: 1 })
      expect(await de(A, 'kSigue')).toBe('nada')
      expect(await de(A, 'kM', 'f_kM')).toBe(
        'Comedor mensual A=3000 ; Cuota A=10000 ; Desc A=-1000'
      )

      const panel = await getRecibosMesPanel(A, ANIO, MES)
      expect(panel.noGenerados.map((n) => `${n.ninoNombre} · ${n.codigo} · ${n.motivo}`)).toEqual([
        `${nombre.kSigue} · P0001 · falla inyectada por el test`,
      ])
      const deB = await cB.from('recibos_no_generados').select('id').eq('centro_id', A)
      expect(deB.error).toBeNull()
      expect(deB.data, 'la Dirección de B no ve lo de A').toEqual([])
    } finally {
      comoPostgres(`DROP TRIGGER IF EXISTS zz_test_falla_cobro ON public.lineas_recibo;
DROP FUNCTION IF EXISTS public.test_falla_cobro();`)
    }
  })

  it('la tanda siguiente lo rehace: kSigue vuelve y el aviso se va', async () => {
    sesion.actual = cA
    const r = await generarRecibosMes({ anio: ANIO, mes: MES }, A)
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data).toEqual({ generados: 8, noGenerados: 0 })
    expect(await de(A, 'kSigue')).toBe('Cuota A=10000')
    expect((await getRecibosMesPanel(A, ANIO, MES)).noGenerados).toEqual([])
  })
})

describe('la excepción de la coherencia: una pata cada aserto', () => {
  const reciboDe = async (fam: string) => {
    const { familiaDe } = await mes(A)
    return [...familiaDe.entries()].find(([, f]) => f === id[fam])![0]
  }
  /** Una línea a mano en el recibo de A de esa familia, con la sesión de dA. */
  const lineaAMano = async (fam: string, et: string, ninoNombre?: string) =>
    cA
      .from('lineas_recibo')
      .insert({
        recibo_id: await reciboDe(fam),
        centro_id: A,
        nino_id: id[et]!,
        descripcion: 'A mano',
        cantidad: 1,
        precio_unitario_centimos: 100,
        importe_centimos: 100,
        origen: 'manual',
        ...(ninoNombre ? { nino_nombre: ninoNombre } : {}),
      })
      .select('id, nino_nombre')
      .single()
  const quitar = async (lineaId: string) => {
    const { error } = await cA.from('lineas_recibo').delete().eq('id', lineaId)
    expect(error).toBeNull()
  }

  it('un niño de B sin salida de A, en el recibo de una familia que sí tiene una: rechazada (23514)', async () => {
    const r = await lineaAMano('f_kM', 'kB0')
    expect(r.error?.code).toBe('23514')
    expect(r.error?.message).toContain('nino_id no es del centro de la fila')
  })

  it('el niño que se fue de A, en el recibo de otra familia de A: rechazada (23514)', async () => {
    const r = await lineaAMano('f_kSigue', 'kM')
    expect(r.error?.code).toBe('23514')
    expect(r.error?.message).toContain('nino_id no es del centro de la fila')
  })

  it('el niño que se fue de A, en el recibo de la familia que dejó: entra, con su nombre congelado', async () => {
    const r = await lineaAMano('f_kM', 'kM')
    expect(r.error).toBeNull()
    expect(r.data?.nino_nombre).toBe(nombre.kM)
    await quitar(r.data!.id)
  })

  it('control positivo: la línea normal entra sin nombre congelado, aunque la fila traiga uno', async () => {
    const r = await lineaAMano('f_kSigue', 'kSigue', 'Falso')
    expect(r.error).toBeNull()
    expect(r.data?.nino_nombre).toBeNull()
    await quitar(r.data!.id)
  })
})

describe('la purga RGPD borra el nombre congelado de lo que no es fiscal', () => {
  it('purgar a kM: [borrado] en su salida; las líneas ya emitidas lo conservan', async () => {
    comoPostgres(`SELECT privado.purgar_nino('${id.kM}')`)
    expect(
      comoPostgres(
        `SELECT string_agg(DISTINCT nino_nombre, ',') FROM privado.salidas_de_centro WHERE nino_id = '${id.kM}';`
      )
    ).toBe('[borrado]')
    const { lineas } = await mes(A)
    expect(new Set(lineas.filter((l) => l.nino_id === id.kM).map((l) => l.nino_nombre))).toEqual(
      new Set([nombre.kM])
    )
  })
})
