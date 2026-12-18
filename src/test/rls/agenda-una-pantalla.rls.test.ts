import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'

import type { SesionConFallos } from './lectura-fallida'
import {
  asignarProfeAula,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * La agenda en una pantalla (`20270302120000`, decisiones del 2026-12-18), en la base:
 * - una comida por niño y momento (UNIQUE (agenda_id, momento)): la doble grabación, por plato desde el pase y sin
 *   plato desde la ficha, ya no se puede dar; las acciones escriben por esa clave;
 * - una siesta por día (UNIQUE (agenda_id)), con su cantidad obligatoria en la escala de Jose y las horas opcionales;
 * - `comidas.tipo_plato` y `suenos.calidad` ya no existen.
 * Con la sesión real de la profe del aula, el día de hoy (la ventana de edición).
 */
const sesion = vi.hoisted(
  (): SesionConFallos => ({ actual: null, fallaTabla: null, fallaRpc: null, fallidas: 0 })
)
vi.mock('@/lib/supabase/server', async () => {
  const { clienteConFallos: con } = await import('./lectura-fallida')
  return { createClient: async () => con(sesion) }
})
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { upsertComida } = await import('@/features/agenda-diaria/actions/upsert-comida')
const { upsertSueno } = await import('@/features/agenda-diaria/actions/upsert-sueno')

const HOY = hoyMadrid()

describe('la agenda en una pantalla: una fila por momento y una siesta por día', () => {
  let centroId: string
  let ninoId: string
  let agendaId: string
  let profe: TestUser

  beforeAll(async () => {
    const centro = await createTestCentro('Centro Agenda Una Pantalla')
    centroId = centro.id
    const curso = await createTestCurso(centro.id)
    const aula = await createTestAula(centro.id, curso.id)
    ninoId = (await createTestNino(centro.id, 'Nora Una Pantalla')).id
    await matricular(ninoId, aula.id, curso.id)
    profe = await createTestUser({ nombre: 'Profe Una Pantalla' })
    await asignarRol(profe.id, centro.id, 'profe')
    await asignarProfeAula(profe.id, aula.id, curso.id)
    const a = await serviceClient
      .from('agendas_diarias')
      .insert({ nino_id: ninoId, fecha: HOY })
      .select('id')
      .single()
    if (a.error || !a.data) throw new Error(`agenda: ${a.error?.message}`)
    agendaId = a.data.id
    sesion.actual = await clientFor(profe)
  }, 60_000)

  afterAll(async () => {
    sesion.actual = null
    await serviceClient.from('comidas').delete().eq('agenda_id', agendaId)
    await serviceClient.from('suenos').delete().eq('agenda_id', agendaId)
    await serviceClient.from('agendas_diarias').delete().eq('id', agendaId)
    await deleteTestCentro(centroId)
    if (profe) await deleteTestUser(profe.id)
  }, 60_000)

  beforeEach(async () => {
    await serviceClient.from('comidas').delete().eq('agenda_id', agendaId)
    await serviceClient.from('suenos').delete().eq('agenda_id', agendaId)
  })

  it('premisa: la profe es de la niña y hoy está dentro de la ventana', async () => {
    const c = await clientFor(profe)
    const p = await c.rpc('es_profe_de_nino', { p_nino_id: ninoId })
    expect(p.error).toBeNull()
    expect(p.data, 'la profe es de Nora').toBe(true)
    const v = await c.rpc('dentro_de_ventana_edicion', { p_fecha: HOY })
    expect(v.data, 'hoy se puede escribir').toBe(true)
  })

  it('comidas: la profe apunta una por momento; la segunda del mismo momento la rechaza la base (23505)', async () => {
    const c = await clientFor(profe)
    const uno = await c
      .from('comidas')
      .insert({ agenda_id: agendaId, momento: 'comida', cantidad: 'poco' })
    expect(uno.error, 'control: la primera entra').toBeNull()
    const otra = await c
      .from('comidas')
      .insert({ agenda_id: agendaId, momento: 'merienda', cantidad: 'todo' })
    expect(otra.error, 'control: otro momento entra').toBeNull()
    const dos = await c
      .from('comidas')
      .insert({ agenda_id: agendaId, momento: 'comida', cantidad: 'todo' })
    expect(dos.error?.code).toBe('23505')
    expect(dos.error?.message).toContain('comidas_una_por_momento')
  })

  it('comidas: la acción cambia la del momento en vez de añadir otra', async () => {
    const r1 = await upsertComida(ninoId, HOY, {
      momento: 'comida',
      cantidad: 'poco',
      descripcion: null,
    })
    expect(r1.success, 'la primera se guarda').toBe(true)
    const r2 = await upsertComida(ninoId, HOY, {
      momento: 'comida',
      cantidad: 'mayoria',
      descripcion: 'Repitió el segundo',
    })
    expect(r2.success, 'la segunda se guarda').toBe(true)
    const { data, error } = await serviceClient
      .from('comidas')
      .select('cantidad, descripcion')
      .eq('agenda_id', agendaId)
      .eq('momento', 'comida')
    expect(error).toBeNull()
    expect(data).toEqual([{ cantidad: 'mayoria', descripcion: 'Repitió el segundo' }])
  })

  it('siesta: sin horas entra; la segunda del día la rechaza la base (23505); sin cantidad, 23502', async () => {
    const c = await clientFor(profe)
    const uno = await c.from('suenos').insert({ agenda_id: agendaId, cantidad: 'media_siesta' })
    expect(uno.error, 'una siesta sin horas entra').toBeNull()
    const dos = await c.from('suenos').insert({ agenda_id: agendaId, cantidad: 'toda' })
    expect(dos.error?.code).toBe('23505')
    expect(dos.error?.message).toContain('suenos_una_por_dia')
    await serviceClient.from('suenos').delete().eq('agenda_id', agendaId)
    // Sin cantidad: el tipo ya no lo deja escribir; se manda igual para medir la base.
    const sin = await c
      .from('suenos')
      .insert({ agenda_id: agendaId, hora_inicio: '13:00' } as never)
    expect(sin.error?.code).toBe('23502')
  })

  it('siesta: la escala es la de Jose; una calidad de antes no vale (22P02)', async () => {
    const c = await clientFor(profe)
    const r = await c.from('suenos').insert({
      agenda_id: agendaId,
      cantidad: 'tranquilo' as never,
    })
    expect(r.error?.code).toBe('22P02')
  })

  it('siesta: la acción cambia la del día en vez de añadir otra', async () => {
    expect(
      (await upsertSueno(ninoId, HOY, { cantidad: 'poco', observaciones: null })).success
    ).toBe(true)
    expect(
      (
        await upsertSueno(ninoId, HOY, {
          cantidad: 'casi_toda',
          hora_inicio: '13:00',
          hora_fin: '14:40',
          observaciones: null,
        })
      ).success
    ).toBe(true)
    const { data, error } = await serviceClient
      .from('suenos')
      .select('cantidad, hora_inicio, hora_fin')
      .eq('agenda_id', agendaId)
    expect(error).toBeNull()
    expect(data).toEqual([{ cantidad: 'casi_toda', hora_inicio: '13:00:00', hora_fin: '14:40:00' }])
  })

  it('tipo_plato y calidad ya no existen (42703)', async () => {
    const c = await clientFor(profe)
    const plato = await c
      .from('comidas')
      .select('tipo_plato' as never)
      .limit(1)
    expect(plato.error?.code).toBe('42703')
    const calidad = await c
      .from('suenos')
      .select('calidad' as never)
      .limit(1)
    expect(calidad.error?.code).toBe('42703')
    const control = await c.from('suenos').select('cantidad').limit(1)
    expect(control.error, 'control: la columna nueva se lee').toBeNull()
  })
})
