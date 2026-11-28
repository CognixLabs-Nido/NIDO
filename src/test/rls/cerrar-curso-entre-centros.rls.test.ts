import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { cursoDeTest } from './curso-de-test'
import {
  clientFor,
  createTestFamilia,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
  FECHA_INCORPORACION_DE_TEST,
} from './setup'

/**
 * Medición (2026-11-28), tercera tanda del pase de curso: ¿las lecturas del gate están acotadas al centro, o
 * pueden traer filas de varios centros? El caso: una misma persona admin de varios centros (la RLS la deja ver
 * los de todos), con más de 1000 filas entre todos y ningún centro grande. 21 centros creados con `crearCentro`,
 * la misma admin acepta la invitación de los 21, y en cada uno, con su sesión, las aulas, el curso destino, la
 * copia de la configuración, las propuestas y el «finaliza». Los niños y su matrícula activa los inserta el
 * servicio (volumen). Lo medido corre con la sesión real. Fixtures ficticios. Predicciones:
 * ~/nido-logs/18/cerrar-curso/PREDICCION-3.md.
 */
interface Lectura {
  tabla: string
  filas: unknown[]
}
const sesion = vi.hoisted(() => ({
  actual: null as SupabaseClient<Database> | null,
  lecturas: [] as Array<{ tabla: string; filas: unknown[] }>,
}))

// La sesión real, con cada respuesta de `from(tabla)…` anotada: qué tabla y qué filas trajo.
function anotada(c: SupabaseClient<Database>): SupabaseClient<Database> {
  const envuelve = (tabla: string, obj: object): object =>
    new Proxy(obj, {
      get(t, k, r) {
        const v = Reflect.get(t, k, r) as unknown
        if (k === 'then') {
          return (ok: (x: unknown) => unknown, ko?: (e: unknown) => unknown) =>
            (t as PromiseLike<{ data: unknown }>)
              .then((res) => {
                const d = res.data
                sesion.lecturas.push({ tabla, filas: Array.isArray(d) ? d : d ? [d] : [] })
                return res
              })
              .then(ok, ko)
        }
        if (typeof v === 'function')
          return (...a: unknown[]) => {
            const out = (v as (...x: unknown[]) => unknown).apply(t, a)
            return out && typeof out === 'object' && 'then' in out ? envuelve(tabla, out) : out
          }
        return v
      },
    })
  return new Proxy(c, {
    get(t, k, r) {
      if (k === 'from') return (tabla: string) => envuelve(tabla, t.from(tabla as never))
      const v = Reflect.get(t, k, r) as unknown
      return typeof v === 'function' ? (v as (...x: unknown[]) => unknown).bind(t) : v
    },
  })
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('test: falta la sesión de quien actúa')
    return anotada(sesion.actual)
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }),
}))
vi.mock('@/features/push/lib/enviar-push', () => ({ enviarPushANotificarUsuarios: async () => {} }))
vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ locale }: { locale: string }) =>
    (k: string) =>
      `${locale}:${k}`,
}))
vi.mock('@/shared/lib/correo/enviar-correo', () => ({
  enviarCorreo: async () => ({ enviado: true }),
}))
vi.mock('@/features/auth/lib/correo-invitacion', () => ({
  enviarCorreoInvitacion: async () => null,
}))

const { crearCentro } = await import('@/features/plataforma/actions/crear-centro')
const { acceptPendingInvitationCore } = await import('@/features/auth/actions/accept-invitation')
const { createAula } = await import('@/features/aulas/actions/create-aula')
const { createCurso } = await import('@/features/cursos/actions/create-curso')
const { copiarConfigCurso } = await import('@/features/pasar-de-curso/actions/copiar-config-curso')
const { proponerMatriculas } = await import('@/features/pasar-de-curso/actions/proponer-matriculas')
const { marcarFinaliza } = await import('@/features/pasar-de-curso/actions/marcar-finaliza')
const { confirmarRollover } = await import('@/features/pasar-de-curso/actions/confirmar-rollover')
const { getEstadoRolloverCore } =
  await import('@/features/pasar-de-curso/queries/get-estado-rollover')

const ACTIVO = cursoDeTest()
const SIGUIENTE = cursoDeTest(undefined, 1)
const VECINOS = 20
const POR_CENTRO = 60
const LIMITE = 1000 // supabase/config.toml [api] max_rows; producción, el mismo (Jose, panel, 2026-11-28)
const sufijo = () => Math.random().toString(36).slice(2, 8)

interface Centro {
  centroId: string
  salienteId: string
  destinoId: string
  aulasS: string[]
  ninos: string[]
}

let superU: TestUser
let admin: TestUser
let cSuper: SupabaseClient<Database>
let cAdmin: SupabaseClient<Database>
const centros: Centro[] = []
let T: Centro
let B: string
let C: string

/** A qué centro pertenece cada id que puede salir en una lectura (niño, aula, curso). */
const duenoDe = new Map<string, string>()

async function ninos(c: Centro, n: number, anio: number) {
  const familiaId = await createTestFamilia(c.centroId)
  const { data, error } = await serviceClient
    .from('ninos')
    .insert(
      Array.from({ length: n }, (_, k) => ({
        centro_id: c.centroId,
        familia_id: familiaId,
        nombre: `Nino ${k}`,
        primer_apellido: 'Entre Centros',
        fecha_nacimiento: `${anio}-03-15`,
        fecha_incorporacion: FECHA_INCORPORACION_DE_TEST,
      }))
    )
    .select('id')
  if (error || !data) throw new Error(`niños: ${error?.message}`)
  const ids = data.map((d) => d.id)
  const { error: errM } = await serviceClient.from('matriculas').insert(
    ids.map((id, k) => ({
      nino_id: id,
      aula_id: c.aulasS[k % c.aulasS.length]!,
      curso_academico_id: c.salienteId,
      fecha_alta: ACTIVO.inicio,
    }))
  )
  if (errM) throw new Error(`matrículas: ${errM.message}`)
  for (const id of ids) duenoDe.set(id, c.centroId)
  c.ninos.push(...ids)
  return ids
}

/** Un centro como lo monta la app: plataforma, invitación aceptada por la admin, aulas, curso destino, copia. */
async function centro(nombre: string): Promise<Centro> {
  sesion.actual = cSuper
  const r = await crearCentro({
    nombre: `${nombre} ${sufijo()}`,
    direccion: 'Calle Demo 1',
    telefono: '600000000',
    email_contacto: 'contacto@example.test',
    idioma_default: 'es',
    curso_nombre: `Curso ${sufijo()}`,
    curso_inicio: ACTIVO.inicio,
    curso_fin: ACTIVO.fin,
    email_admin: admin.email,
  })
  if (!r.success) throw new Error(`crearCentro: ${r.error}`)
  const centroId = r.data.centroId
  const { data: inv } = await serviceClient
    .from('invitaciones')
    .select('id')
    .eq('centro_id', centroId)
    .eq('rol_objetivo', 'admin')
    .single()
  const acepta = await acceptPendingInvitationCore(
    { serviceClient, user: { id: admin.id, email: admin.email } },
    inv!.id
  )
  expect(acepta, 'premisa: la admin acepta la invitación de este centro').toEqual({
    success: true,
    data: { rol: 'admin' },
  })
  const { data: cursos } = await serviceClient
    .from('cursos_academicos')
    .select('id, estado')
    .eq('centro_id', centroId)
  expect(
    cursos?.map((c) => c.estado),
    'premisa: el centro nace con su curso activo'
  ).toEqual(['activo'])
  const salienteId = cursos![0]!.id
  sesion.actual = cAdmin
  const aulasS: string[] = []
  for (const n of ['Sala Uno', 'Sala Dos']) {
    const a = await createAula(centroId, salienteId, {
      nombre: n,
      cohorte_anos_nacimiento: [2024],
      capacidad_maxima: 40,
    })
    if (!a.success) throw new Error(`createAula: ${a.error}`)
    aulasS.push(a.data.id)
    duenoDe.set(a.data.id, centroId)
  }
  const d = await createCurso(centroId, {
    nombre: `Sig ${sufijo()}`,
    fecha_inicio: SIGUIENTE.inicio,
    fecha_fin: SIGUIENTE.fin,
  })
  if (!d.success) throw new Error(`createCurso: ${d.error}`)
  const cp = await copiarConfigCurso({ curso_destino_id: d.data.id, incluir_personal: false })
  expect(cp, 'premisa: se copia la configuración (2 aulas)').toMatchObject({
    success: true,
    data: { aulasCopiadas: 2 },
  })
  duenoDe.set(centroId, centroId)
  duenoDe.set(salienteId, centroId)
  duenoDe.set(d.data.id, centroId)
  const c: Centro = { centroId, salienteId, destinoId: d.data.id, aulasS, ninos: [] }
  centros.push(c)
  return c
}

/** El id por el que cada lectura se atribuye a un centro. */
function idsDe(l: Lectura): string[] {
  return l.filas.map((f) => {
    const r = f as Record<string, unknown>
    const nino = r.nino as { id?: string } | undefined
    return (nino?.id ?? r.nino_id ?? r.aula_id ?? r.id) as string
  })
}

function informe(lecturas: Lectura[], propio: string) {
  return lecturas.map((l) => {
    const ids = idsDe(l)
    const ajenas = ids.filter((id) => duenoDe.get(id) !== propio).length
    return { tabla: l.tabla, filas: ids.length, ajenas }
  })
}

async function cuenta(curso: string, estado: 'activa' | 'pendiente') {
  const { count, error } = await serviceClient
    .from('matriculas')
    .select('id', { count: 'exact', head: true })
    .eq('curso_academico_id', curso)
    .eq('estado', estado)
    .is('deleted_at', null)
  expect(error).toBeNull()
  return count ?? -1
}

beforeAll(async () => {
  superU = await createTestUser({ nombre: 'Superusuario Entre Centros' })
  admin = await createTestUser({ nombre: 'Admin Entre Centros' })
  const { error } = await serviceClient.from('platform_admins').insert({ usuario_id: superU.id })
  if (error) throw new Error(error.message)
  cSuper = await clientFor(superU)
  cAdmin = await clientFor(admin)

  // Los 20 vecinos primero, cada uno con sus 60 propuestos por la acción real.
  for (let i = 0; i < VECINOS; i++) {
    const c = await centro(`Vecino ${i}`)
    await ninos(c, POR_CENTRO, 2024)
    sesion.actual = cAdmin
    const p = await proponerMatriculas({ curso_destino_id: c.destinoId })
    expect(p, `premisa: el vecino ${i} propone a sus 60`).toMatchObject({
      success: true,
      data: { insertadas: POR_CENTRO },
    })
  }
  // T el último: 59 niños propuestos, B «finaliza», y C se matricula DESPUÉS de proponer (alta tardía).
  T = await centro('Centro T')
  await ninos(T, POR_CENTRO - 1, 2024)
  sesion.actual = cAdmin
  const p = await proponerMatriculas({ curso_destino_id: T.destinoId })
  expect(p, 'premisa: T propone a sus 59').toMatchObject({
    success: true,
    data: { insertadas: POR_CENTRO - 1 },
  })
  B = T.ninos[0]!
  const b = await marcarFinaliza({ curso_destino_id: T.destinoId, nino_id: B })
  expect(b.success, 'premisa: la admin marca a B como «finaliza»').toBe(true)
  ;[C] = await ninos(T, 1, 2024)
}, 900_000)

afterAll(async () => {
  for (const c of centros) await deleteTestCentro(c.centroId)
  await serviceClient.from('platform_admins').delete().eq('usuario_id', superU.id)
  await deleteTestUser(admin.id)
  await deleteTestUser(superU.id)
}, 900_000)

describe('pase de curso con una admin de 21 centros (medición)', () => {
  it('X0 · control de volumen: sin filtro de curso, la admin ve las de todos y la lectura se corta en 1000', async () => {
    const r: Record<string, unknown> = {}
    for (const estado of ['activa', 'pendiente'] as const) {
      const { data, error } = await cAdmin
        .from('matriculas')
        .select('id')
        .eq('estado', estado)
        .is('deleted_at', null)
      const { count } = await cAdmin
        .from('matriculas')
        .select('id', { count: 'exact', head: true })
        .eq('estado', estado)
        .is('deleted_at', null)
      expect(error).toBeNull()
      r[estado] = { devueltas: data?.length, enBase: count }
    }
    console.warn('MEDIDA X0', JSON.stringify(r))
    expect(r.activa).toEqual({ devueltas: LIMITE, enBase: (VECINOS + 1) * POR_CENTRO })
    expect(r.pendiente).toEqual({
      devueltas: LIMITE,
      enBase: VECINOS * POR_CENTRO + POR_CENTRO - 2,
    })
  })

  it('X1 · las lecturas del gate de T, una a una: filas devueltas y cuántas son de otro centro', async () => {
    sesion.lecturas = []
    const e = await getEstadoRolloverCore(anotada(cAdmin), T.destinoId)
    const inf = informe(sesion.lecturas, T.centroId)
    console.warn('MEDIDA X1', JSON.stringify(inf))
    console.warn(
      'MEDIDA X1 estado',
      JSON.stringify({
        activos: e?.ninosActivos.length,
        pendientes: e?.pendientes.length,
        finalizados: e?.finalizados.length,
        aulas: e?.aulasDestino.length,
      })
    )
    expect(inf.map((l) => [l.tabla, l.filas])).toEqual([
      ['cursos_academicos', 1],
      ['cursos_academicos', 1],
      ['aulas_curso', 2],
      ['matriculas', POR_CENTRO],
      ['aulas', 2],
      ['matriculas', POR_CENTRO - 2],
      ['rollover_finaliza', 1],
    ])
    expect(inf.every((l) => l.ajenas === 0)).toBe(true)
  })

  it('X2 · confirmarRollover de T con C sin resolver: incompletos, y nada cambia en ningún centro', async () => {
    sesion.actual = cAdmin
    sesion.lecturas = []
    const r = await confirmarRollover({ curso_destino_id: T.destinoId })
    const inf = informe(sesion.lecturas, T.centroId)
    console.warn('MEDIDA X2', JSON.stringify(r), JSON.stringify(inf))
    expect(r).toEqual({ success: false, error: 'rollover.errors.incompletos' })
    expect(inf.every((l) => l.ajenas === 0)).toBe(true)
    expect(await cuenta(T.salienteId, 'activa')).toBe(POR_CENTRO)
  })

  it('X3 · control positivo: con C resuelto, T pasa de curso y los 20 vecinos quedan intactos', async () => {
    sesion.actual = cAdmin
    const c = await marcarFinaliza({ curso_destino_id: T.destinoId, nino_id: C })
    expect(c.success, 'premisa: C resuelto').toBe(true)
    sesion.lecturas = []
    const r = await confirmarRollover({ curso_destino_id: T.destinoId })
    const inf = informe(sesion.lecturas, T.centroId)
    const vecinos = await Promise.all(
      centros
        .filter((x) => x !== T)
        .map(async (x) => {
          const { data } = await serviceClient
            .from('cursos_academicos')
            .select('estado')
            .eq('id', x.salienteId)
            .single()
          return [
            data?.estado,
            await cuenta(x.salienteId, 'activa'),
            await cuenta(x.destinoId, 'pendiente'),
          ]
        })
    )
    const { data: cursosT } = await serviceClient
      .from('cursos_academicos')
      .select('id, estado')
      .in('id', [T.salienteId, T.destinoId])
    console.warn(
      'MEDIDA X3',
      JSON.stringify(r),
      JSON.stringify(inf),
      JSON.stringify(
        cursosT?.map((x) => (x.id === T.salienteId ? 'saliente:' : 'destino:') + x.estado)
      ),
      JSON.stringify(
        vecinos.filter(
          (v) => JSON.stringify(v) !== JSON.stringify(['activo', POR_CENTRO, POR_CENTRO])
        ).length
      )
    )
    expect(r).toEqual({ success: true, data: undefined })
    expect(inf.every((l) => l.ajenas === 0)).toBe(true)
    expect(cursosT?.find((x) => x.id === T.salienteId)?.estado).toBe('cerrado')
    expect(await cuenta(T.destinoId, 'activa')).toBe(POR_CENTRO - 2)
    expect(vecinos).toEqual(
      Array.from({ length: VECINOS }, () => ['activo', POR_CENTRO, POR_CENTRO])
    )
  })
})
