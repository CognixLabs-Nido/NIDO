import { readFileSync } from 'node:fs'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { consultaBase } from './columnas-vivas'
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
 * El curso no se cierra con un niño sin destino (censo C, 2026-11-28; `20270210120000`). «Sin destino» es UNA regla,
 * `privado.ninos_sin_resolver`: la pregunta `cerrar_curso` antes de escribir y la lee la pantalla
 * (`ninos_sin_resolver_rollover`). La acción no la calcula. La premisa de cada caso la monta la admin con las acciones
 * reales y su sesión; los niños y sus matrículas activas, el servicio. Fixtures ficticios.
 */
const fallos = vi.hoisted((): SesionConFallos & { llamadas: string[] } => ({
  actual: null,
  fallaTabla: null,
  fallaRpc: null,
  fallidas: 0,
  fallaSoloLaN: null,
  vistas: 0,
  llamadas: [],
}))
// La sesión real con los fallos de `clienteConFallos`, anotando cada `from` y cada `rpc` (el censo de D4).
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const c = clienteConFallos(fallos)
    return new Proxy(c, {
      get(t, p, r) {
        if (p === 'from' || p === 'rpc') {
          const f = Reflect.get(t, p, r) as (n: string, ...a: unknown[]) => unknown
          return (n: string, ...a: unknown[]) => {
            fallos.llamadas.push(`${String(p)}:${n}`)
            return f.call(t, n, ...a)
          }
        }
        return Reflect.get(t, p, r)
      },
    })
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

const { confirmarRollover } = await import('@/features/pasar-de-curso/actions/confirmar-rollover')
const { asignarAulaPropuesta } =
  await import('@/features/pasar-de-curso/actions/asignar-aula-propuesta')
const { marcarFinaliza } = await import('@/features/pasar-de-curso/actions/marcar-finaliza')
const { descartarPropuesta } = await import('@/features/pasar-de-curso/actions/descartar-propuesta')
const { getEstadoRolloverCore } =
  await import('@/features/pasar-de-curso/queries/get-estado-rollover')
const { getSinResolverCore } = await import('@/features/pasar-de-curso/queries/get-sin-resolver')
const { construirFilasRollover } = await import('@/features/pasar-de-curso/lib/proponer')
const { esLecturaFallida } = await import('@/shared/lib/lectura-fallida')

const { inicio: ALTA } = cursoDeTest()
const LIMITE = 1000 // supabase/config.toml [api] max_rows; producción, el mismo (Jose, panel, 2026-11-28)

interface Escenario {
  centroId: string
  salienteId: string
  destinoId: string
  aulaSId: string
  aulaDId: string
  A: string
  B: string
  C: string
}

let admin: TestUser
let cAdmin: SupabaseClient<Database>
const centros: string[] = []
const usuarios: string[] = []

const sinFallos = () => {
  fallos.actual = cAdmin
  fallos.fallaTabla = null
  fallos.fallaRpc = null
  fallos.fallidas = 0
  fallos.fallaSoloLaN = null
  fallos.vistas = 0
  fallos.llamadas = []
}

async function ninos(c: { centroId: string; salienteId: string; aulaSId: string }, n: number) {
  const familiaId = await createTestFamilia(c.centroId)
  const ids: string[] = []
  for (let i = 0; i < n; i += 400) {
    const { data, error } = await serviceClient
      .from('ninos')
      .insert(
        Array.from({ length: Math.min(400, n - i) }, (_, k) => ({
          requiere_ambos_firmantes: false,
          centro_id: c.centroId,
          familia_id: familiaId,
          nombre: `Nino ${i + k}`,
          primer_apellido: 'Curso Completo',
          fecha_nacimiento: '2024-03-15',
          fecha_incorporacion: FECHA_INCORPORACION_DE_TEST,
        }))
      )
      .select('id')
    if (error || !data) throw new Error(`niños: ${error?.message}`)
    const lote = data.map((d) => d.id)
    const m = await serviceClient
      .from('matriculas')
      .insert(
        lote.map((id) => ({
          estado: 'activa',
          nino_id: id,
          aula_id: c.aulaSId,
          curso_academico_id: c.salienteId,
          fecha_alta: ALTA,
        }))
      )
    if (m.error) throw new Error(`matrículas: ${m.error.message}`)
    ids.push(...lote)
  }
  return ids
}

async function centro() {
  const c = await createTestCentro('Centro Curso Completo')
  centros.push(c.id)
  await asignarRol(admin.id, c.id, 'admin')
  const saliente = await createTestCurso(c.id, 'activo')
  const destino = await createTestCurso(c.id, 'planificado')
  const aulaS = await createTestAula(c.id, saliente.id)
  const aulaD = await createTestAula(c.id, destino.id)
  return {
    centroId: c.id,
    salienteId: saliente.id,
    destinoId: destino.id,
    aulaSId: aulaS.id,
    aulaDId: aulaD.id,
  }
}

/** A continúa, B finaliza, C sin resolver (salvo `resolverC`); lo decide la admin con las acciones reales. */
async function escenario(resolverC = false): Promise<Escenario> {
  sinFallos()
  const c = await centro()
  const [A, B, C] = (await ninos(c, 3)) as [string, string, string]
  const a = await asignarAulaPropuesta({
    curso_destino_id: c.destinoId,
    nino_id: A,
    aula_id: c.aulaDId,
  })
  expect(a.success, 'premisa: la admin propone a A').toBe(true)
  const b = await marcarFinaliza({ curso_destino_id: c.destinoId, nino_id: B })
  expect(b.success, 'premisa: la admin marca a B como «finaliza»').toBe(true)
  if (resolverC) {
    const r = await asignarAulaPropuesta({
      curso_destino_id: c.destinoId,
      nino_id: C,
      aula_id: c.aulaDId,
    })
    expect(r.success, 'premisa: la admin propone a C').toBe(true)
  }
  return { ...c, A, B, C }
}

/** Lo que bloquea el cierre: los niños del centro y, si las hubiera, las matrículas de niños que ya no lo son. */
async function sinResolverSegunLaBase(destinoId: string) {
  const r = await getSinResolverCore(cAdmin, destinoId)
  return [...r.ninos, ...r.ajenas.map((a) => `ajena:${a.matricula_id}`)].sort()
}

/** Estado de los cursos y matrículas de cada niño, leído con el servicio. */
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

function intacto(f: Awaited<ReturnType<typeof foto>>) {
  expect(f.saliente, 'el saliente sigue activo').toBe('activo')
  expect(f.destino, 'el destino sigue planificado').toBe('planificado')
  for (const k of ['A', 'B', 'C'] as const) {
    expect(f[k], `${k} sigue con su matrícula del saliente`).toEqual({
      activas: ['saliente'],
      archivado: false,
    })
  }
}

beforeAll(async () => {
  admin = await createTestUser({ nombre: 'Admin Curso Completo' })
  usuarios.push(admin.id)
  cAdmin = await clientFor(admin)
}, 60_000)

afterAll(async () => {
  for (const id of centros) await deleteTestCentro(id)
  for (const id of usuarios) await deleteTestUser(id)
}, 300_000)

describe('cerrar_curso: nadie se cierra sin destino', () => {
  it('D1 · cerrar_curso con C sin resolver: incompletos, y nada cambia', async () => {
    const e = await escenario()
    expect(await sinResolverSegunLaBase(e.destinoId), 'premisa: C sin destino').toEqual([e.C])
    const { data, error } = await cAdmin.rpc('cerrar_curso', { p_curso_destino_id: e.destinoId })
    expect(data).toBeNull()
    expect({ code: error?.code, hint: error?.hint }).toEqual({ code: 'P0001', hint: 'incompletos' })
    intacto(await foto(e))
  })

  it('D2 · la directora y una profe del centro: no autorizado, y nada cambia', async () => {
    const e = await escenario(true)
    const directora = await createTestUser({ nombre: 'Directora Curso Completo' })
    const profe = await createTestUser({ nombre: 'Profe Curso Completo' })
    usuarios.push(directora.id, profe.id)
    await asignarRol(directora.id, e.centroId, 'directora')
    await asignarRol(profe.id, e.centroId, 'profe')
    const cDir = await clientFor(directora)
    const { data: esDir } = await cDir.rpc('es_admin', { p_centro_id: e.centroId })
    expect(esDir, 'premisa: la directora es Dirección del centro').toBe(true)
    for (const c of [cDir, await clientFor(profe)]) {
      const { error } = await c.rpc('cerrar_curso', { p_curso_destino_id: e.destinoId })
      expect(error?.message).toContain('no autorizado')
    }
    intacto(await foto(e))
  })

  it('D3 · confirmarRollover con C sin resolver: incompletos, y lo decide la función', async () => {
    const e = await escenario()
    const r = await confirmarRollover({ curso_destino_id: e.destinoId })
    expect(r).toEqual({ success: false, error: 'rollover.errors.incompletos' })
    expect(fallos.llamadas, 'la acción llega a la función').toContain('rpc:cerrar_curso')
    intacto(await foto(e))
  })

  // Lo que lee la acción, entero: si se añade una lectura, este censo se pone rojo y le toca su caso en D5.
  const LO_QUE_LEE = ['from:cursos_academicos', 'from:roles_usuario', 'rpc:is_superadmin']
  it('D4 · censo: la acción lee el destino y los roles, y llama a la función; nada más', async () => {
    const e = await escenario()
    fallos.llamadas = []
    await confirmarRollover({ curso_destino_id: e.destinoId })
    expect([...fallos.llamadas].sort()).toEqual([...LO_QUE_LEE, 'rpc:cerrar_curso'].sort())
  })

  // `is_superadmin` caída: la admin cierra por su rol propio, sin depender de la tabla de superusuarios (decisión de
  // Jose del 2026-12-03); va aparte, en D5b.
  for (const que of [...LO_QUE_LEE.filter((q) => q !== 'rpc:is_superadmin'), 'rpc:cerrar_curso']) {
    it(`D5 · ${que} falla: no se cierra y nada cambia`, async () => {
      const e = await escenario(true)
      const [tipo, nombre] = que.split(':') as ['from' | 'rpc', string]
      if (tipo === 'from') fallos.fallaTabla = nombre
      else fallos.fallaRpc = nombre
      const r = await confirmarRollover({ curso_destino_id: e.destinoId })
      const entro = fallos.fallidas
      sinFallos()
      expect(entro, `premisa: ${que} falló de verdad`).toBe(1)
      expect(r.success).toBe(false)
      expect(r).toEqual({
        success: false,
        error:
          que === 'rpc:cerrar_curso' ? 'rollover.errors.confirmar_fallo' : 'common.lectura_fallida',
      })
      intacto(await foto(e))
    })
  }

  it('D5b · is_superadmin falla: la admin cierra por su rol propio, y la base sigue comprobando', async () => {
    const e = await escenario(true)
    fallos.fallaRpc = 'is_superadmin'
    const r = await confirmarRollover({ curso_destino_id: e.destinoId })
    const entro = fallos.fallidas
    sinFallos()
    expect(entro, 'premisa: is_superadmin falló de verdad').toBe(1)
    expect(r).toEqual({ success: true, data: undefined })
    expect((await foto(e)).saliente).toBe('cerrado')
  })

  it('D6 · control positivo: con todos resueltos, el curso pasa', async () => {
    const e = await escenario(true)
    expect(await sinResolverSegunLaBase(e.destinoId), 'premisa: nadie sin destino').toEqual([])
    const r = await confirmarRollover({ curso_destino_id: e.destinoId })
    const f = await foto(e)
    expect(r).toEqual({ success: true, data: undefined })
    expect([f.saliente, f.destino]).toEqual(['cerrado', 'activo'])
    expect(f.A.activas).toEqual(['destino'])
    expect(f.C.activas).toEqual(['destino'])
    expect(f.B.archivado).toBe(true)
  })
})

describe('una sola definición de «sin destino»', () => {
  it('D7 · la pantalla y el cierre dicen lo mismo, en cada estado al que llega la admin', async () => {
    const e = await escenario()
    const pantalla = async () => {
      const estado = await getEstadoRolloverCore(cAdmin, e.destinoId)
      const filas = construirFilasRollover(
        estado!.ninosActivos,
        new Map(estado!.pendientes.map((p) => [p.nino_id, p.aula_id])),
        new Set(estado!.finalizados),
        (await getSinResolverCore(cAdmin, e.destinoId)).ninos
      )
      return filas
        .filter((f) => f.accion === 'sin_resolver')
        .map((f) => f.nino_id)
        .sort()
    }
    const cierraLaFuncion = async () => {
      // La pregunta, sin cerrar: la función contesta incompletos antes de escribir nada.
      const { error } = await cAdmin.rpc('cerrar_curso', { p_curso_destino_id: e.destinoId })
      return error?.hint === 'incompletos' ? 'incompletos' : (error?.message ?? 'cierra')
    }

    // 1. C sin resolver.
    expect(await pantalla()).toEqual([e.C])
    expect(await cierraLaFuncion()).toBe('incompletos')
    // 2. La admin descarta la propuesta entera (las aulas y los «finaliza»): los tres sin destino.
    const d = await descartarPropuesta({ curso_destino_id: e.destinoId })
    expect(d.success, 'premisa: descarta').toBe(true)
    expect(await pantalla()).toEqual([e.A, e.B, e.C].sort())
    expect(await sinResolverSegunLaBase(e.destinoId)).toEqual([e.A, e.B, e.C].sort())
    expect(await cierraLaFuncion()).toBe('incompletos')
    // 3. Resuelve a todos: nadie sin destino, y la función cierra.
    for (const id of [e.A, e.C]) {
      const r = await asignarAulaPropuesta({
        curso_destino_id: e.destinoId,
        nino_id: id,
        aula_id: e.aulaDId,
      })
      expect(r.success).toBe(true)
    }
    const b = await marcarFinaliza({ curso_destino_id: e.destinoId, nino_id: e.B })
    expect(b.success).toBe(true)
    expect(await pantalla()).toEqual([])
    expect(await cierraLaFuncion()).toBe('cierra')
  })

  it('D8 · si la lectura de la regla falla, la pantalla no sale (nunca «nadie sin destino»)', async () => {
    const e = await escenario()
    fallos.fallaRpc = 'ninos_sin_resolver_rollover'
    const { createClient } = await import('@/lib/supabase/server')
    const x = await getSinResolverCore(await createClient(), e.destinoId).then(
      () => null,
      (err: unknown) => err
    )
    const entro = fallos.fallidas
    sinFallos()
    expect(entro, 'premisa: la lectura falló de verdad').toBe(1)
    expect(esLecturaFallida(x), String(x)).toBe(true)
  })

  it('D9 · la regla se la contesta a Dirección del centro; a la profe y a otro centro, 42501', async () => {
    const e = await escenario()
    const profe = await createTestUser({ nombre: 'Profe Regla' })
    const ajena = await createTestUser({ nombre: 'Admin Ajena Regla' })
    usuarios.push(profe.id, ajena.id)
    await asignarRol(profe.id, e.centroId, 'profe')
    const otro = await createTestCentro('Centro Ajeno Regla')
    centros.push(otro.id)
    await asignarRol(ajena.id, otro.id, 'admin')
    expect(await sinResolverSegunLaBase(e.destinoId), 'control: la admin sí').toEqual([e.C])
    for (const u of [profe, ajena]) {
      const { error } = await (
        await clientFor(u)
      ).rpc('ninos_sin_resolver_rollover', { p_curso_destino_id: e.destinoId })
      expect(error?.code).toBe('42501')
    }
  })

  it('D10 · el cierre y la pantalla preguntan a la misma regla, y la acción no la calcula', () => {
    const cuerpo = (fn: string) =>
      consultaBase(`SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('${fn}');`).replace(
        /--[^\n]*/g,
        ''
      )
    for (const fn of ['public.cerrar_curso(uuid)', 'public.ninos_sin_resolver_rollover(uuid)']) {
      expect(cuerpo(fn), fn).toContain('FROM privado.ninos_sin_resolver(p_curso_destino_id)')
    }
    // La acción no lee lo que haría falta para volver a calcularla.
    const accion = readFileSync('src/features/pasar-de-curso/actions/confirmar-rollover.ts', 'utf8')
    for (const t of ['matriculas', 'rollover_finaliza', 'getEstadoRollover', 'ninosSinResolver'])
      expect(accion, t).not.toContain(t)
  })
})

describe('el límite de filas de la API', () => {
  it(`D11 · ${LIMITE + 1} activos y ${LIMITE} propuestos: no se cierra, y el que falta sigue en el saliente`, async () => {
    sinFallos()
    const c = await centro()
    const ids = await ninos(c, LIMITE + 1)
    const { count } = await serviceClient
      .from('matriculas')
      .select('id', { count: 'exact', head: true })
      .eq('curso_academico_id', c.salienteId)
      .eq('estado', 'activa')
    expect(count, 'premisa: límite + 1 activos').toBe(LIMITE + 1)
    for (let i = 0; i < LIMITE; i += 400) {
      const { error } = await serviceClient.from('matriculas').insert(
        ids.slice(i, Math.min(i + 400, LIMITE)).map((id) => ({
          nino_id: id,
          aula_id: c.aulaDId,
          curso_academico_id: c.destinoId,
          estado: 'pendiente' as const,
          fecha_alta: ALTA,
        }))
      )
      if (error) throw new Error(error.message)
    }
    // La pantalla no sale con la lista cortada.
    const x = await getEstadoRolloverCore(cAdmin, c.destinoId).then(
      () => null,
      (err: unknown) => err
    )
    expect(String(x)).toContain('cortada')
    // La regla, en un solo valor, ve al que falta.
    expect(await sinResolverSegunLaBase(c.destinoId)).toEqual([ids[LIMITE]])
    const r = await confirmarRollover({ curso_destino_id: c.destinoId })
    expect(r).toEqual({ success: false, error: 'rollover.errors.incompletos' })
    const { data: queda } = await serviceClient
      .from('matriculas')
      .select('estado')
      .eq('nino_id', ids[LIMITE]!)
      .eq('curso_academico_id', c.salienteId)
      .single()
    expect(queda?.estado).toBe('activa')
  }, 180_000)

  it(`D12 · control positivo: ${LIMITE + 1} activos todos propuestos, el curso pasa con los ${LIMITE + 1}`, async () => {
    sinFallos()
    const c = await centro()
    const ids = await ninos(c, LIMITE + 1)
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
      if (error) throw new Error(error.message)
    }
    expect(await sinResolverSegunLaBase(c.destinoId)).toEqual([])
    const r = await confirmarRollover({ curso_destino_id: c.destinoId })
    expect(r).toEqual({ success: true, data: undefined })
    const { count } = await serviceClient
      .from('matriculas')
      .select('id', { count: 'exact', head: true })
      .eq('curso_academico_id', c.destinoId)
      .eq('estado', 'activa')
    expect(count).toBe(LIMITE + 1)
  }, 180_000)
})
