import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import {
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
  type TestUser,
} from './setup'

/**
 * El detalle de un evento en la web (`getEventoDetalle`, detrás de `getEventoDetalleAction`), pedido por una familia
 * cualquiera con el id de un evento que no es suyo (tramo 2 de la app, 2026-12-31). La acción no tiene cierre de
 * familia propio: lo que la familia ve lo decide la RLS. Esto lo mide con la consulta de verdad y la sesión de la
 * familia, no leyendo las políticas.
 *
 * El montaje: el centro A con las aulas 1 y 2. La familia F tiene a su hijo en el aula 1; la familia G, a su hijo en
 * el aula 2; la familia H, a otro niño en el aula 1 (la misma que el hijo de F), que ha confirmado. El centro B, con
 * su aula, su niño y su familia, y un evento de cada ámbito.
 *
 * Lo que tiene que dar, para F:
 * - el evento del hijo de G, el del aula 2 y los tres del centro B: nada (`null`), como «no existe»;
 * - el del aula 1 y el del centro A, que sí son suyos: el evento, y en el roster solo a su hijo, sin el de H ni su
 *   confirmación.
 */

const sesion = vi.hoisted(() => ({ actual: null as SupabaseClient<Database> | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('test: falta la sesión de quien actúa')
    return sesion.actual
  },
}))

const { getEventoDetalle } = await import('@/features/eventos/queries/get-evento-detalle')

describe('el detalle de un evento que no es de la familia', () => {
  let centroA: string
  let centroB: string
  let curso: string
  let aula1: string
  let aula2: string
  let aulaB: string
  let hijoF: string
  let hijoG: string
  let hijoH: string
  let ninoB: string
  let tutorF: TestUser
  let tutorG: TestUser
  let tutorH: TestUser
  let tutorB: TestUser
  let adminA: TestUser
  let adminB: TestUser
  const ev = {} as Record<
    'ninoG' | 'aula2' | 'aula1' | 'centroA' | 'centroB' | 'aulaB' | 'ninoB',
    string
  >

  async function crearEvento(fila: {
    ambito: 'centro' | 'aula' | 'nino'
    centro_id: string
    aula_id?: string
    nino_id?: string
    creado_por: string
  }): Promise<string> {
    const { data, error } = await serviceClient
      .from('eventos')
      .insert({
        tipo: 'excursion',
        titulo: 'Evento de prueba',
        fecha: '2099-06-10',
        requiere_confirmacion: true,
        ...fila,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`crearEvento: ${error?.message}`)
    return data.id
  }

  beforeAll(async () => {
    centroA = (await createTestCentro('Centro Detalle A')).id
    centroB = (await createTestCentro('Centro Detalle B')).id
    curso = (await createTestCurso(centroA)).id
    const cursoB = (await createTestCurso(centroB)).id
    aula1 = (await createTestAula(centroA, curso, 'Aula Detalle 1')).id
    aula2 = (await createTestAula(centroA, curso, 'Aula Detalle 2')).id
    aulaB = (await createTestAula(centroB, cursoB, 'Aula Detalle B')).id
    hijoF = (await createTestNino(centroA, 'Hijo F')).id
    hijoG = (await createTestNino(centroA, 'Hijo G')).id
    hijoH = (await createTestNino(centroA, 'Hijo H')).id
    ninoB = (await createTestNino(centroB, 'Nino B')).id
    await matricular(hijoF, aula1, curso)
    await matricular(hijoG, aula2, curso)
    await matricular(hijoH, aula1, curso)
    await matricular(ninoB, aulaB, cursoB)

    tutorF = await createTestUser({ nombre: 'Tutor F' })
    tutorG = await createTestUser({ nombre: 'Tutor G' })
    tutorH = await createTestUser({ nombre: 'Tutor H' })
    tutorB = await createTestUser({ nombre: 'Tutor B' })
    adminA = await createTestUser({ nombre: 'Admin A' })
    adminB = await createTestUser({ nombre: 'Admin B' })
    for (const u of [tutorF, tutorG, tutorH]) await asignarRol(u.id, centroA, 'tutor_legal')
    await asignarRol(tutorB.id, centroB, 'tutor_legal')
    await asignarRol(adminA.id, centroA, 'admin')
    await asignarRol(adminB.id, centroB, 'admin')
    await crearVinculo(hijoF, tutorF.id, 'tutor_legal_principal')
    await crearVinculo(hijoG, tutorG.id, 'tutor_legal_principal')
    await crearVinculo(hijoH, tutorH.id, 'tutor_legal_principal')
    await crearVinculo(ninoB, tutorB.id, 'tutor_legal_principal')

    ev.ninoG = await crearEvento({
      ambito: 'nino',
      centro_id: centroA,
      nino_id: hijoG,
      creado_por: adminA.id,
    })
    ev.aula2 = await crearEvento({
      ambito: 'aula',
      centro_id: centroA,
      aula_id: aula2,
      creado_por: adminA.id,
    })
    ev.aula1 = await crearEvento({
      ambito: 'aula',
      centro_id: centroA,
      aula_id: aula1,
      creado_por: adminA.id,
    })
    ev.centroA = await crearEvento({ ambito: 'centro', centro_id: centroA, creado_por: adminA.id })
    ev.centroB = await crearEvento({ ambito: 'centro', centro_id: centroB, creado_por: adminB.id })
    ev.aulaB = await crearEvento({
      ambito: 'aula',
      centro_id: centroB,
      aula_id: aulaB,
      creado_por: adminB.id,
    })
    ev.ninoB = await crearEvento({
      ambito: 'nino',
      centro_id: centroB,
      nino_id: ninoB,
      creado_por: adminB.id,
    })

    // H confirma el del aula 1 y el del centro A con su sesión: esas filas existen y F no tiene que verlas.
    const cH = await clientFor(tutorH)
    for (const e of [ev.aula1, ev.centroA]) {
      const { error } = await cH.from('confirmaciones_evento').insert({
        evento_id: e,
        nino_id: hijoH,
        estado: 'confirmado',
        confirmado_por: tutorH.id,
      })
      if (error) throw new Error(`confirmación de H: ${error.message}`)
    }

    sesion.actual = await clientFor(tutorF)
  })

  afterAll(async () => {
    sesion.actual = null
    await serviceClient.from('eventos').delete().in('id', Object.values(ev))
    await deleteTestCentro(centroA)
    await deleteTestCentro(centroB)
    for (const u of [tutorF, tutorG, tutorH, tutorB, adminA, adminB]) await deleteTestUser(u.id)
  })

  it('premisa: los siete eventos existen y cada niño es de su familia, en su aula', async () => {
    const { data: eventos } = await serviceClient
      .from('eventos')
      .select('id')
      .in('id', Object.values(ev))
    expect((eventos ?? []).length).toBe(7)
    const { data: vinculos } = await serviceClient
      .from('vinculos_familiares')
      .select('nino_id, usuario_id')
      .in('nino_id', [hijoF, hijoG, hijoH, ninoB])
      .is('deleted_at', null)
    const de = new Map((vinculos ?? []).map((v) => [v.nino_id, v.usuario_id]))
    expect(de.get(hijoF)).toBe(tutorF.id)
    expect(de.get(hijoG)).toBe(tutorG.id)
    expect(de.get(hijoH)).toBe(tutorH.id)
    expect(de.get(ninoB)).toBe(tutorB.id)
    const { data: confs } = await serviceClient
      .from('confirmaciones_evento')
      .select('evento_id')
      .eq('nino_id', hijoH)
    expect((confs ?? []).length).toBe(2)
  })

  it('su propio evento de aula: el evento, y en el roster solo su hijo (no el de H ni su confirmación)', async () => {
    const d = await getEventoDetalle(ev.aula1)
    expect(d?.evento.id).toBe(ev.aula1)
    expect(d!.roster.map((r) => r.nino_id)).toEqual([hijoF])
    expect(d!.roster[0]).toMatchObject({ estado: 'pendiente', puede_confirmar: true })
  })

  it('el evento de su centro: el evento, y en el roster solo su hijo', async () => {
    const d = await getEventoDetalle(ev.centroA)
    expect(d?.evento.id).toBe(ev.centroA)
    expect(d!.roster.map((r) => r.nino_id)).toEqual([hijoF])
  })

  it('el evento del hijo de otra familia de su centro: nada', async () => {
    expect(await getEventoDetalle(ev.ninoG)).toBeNull()
  })

  it('el evento de otra aula de su centro: nada', async () => {
    expect(await getEventoDetalle(ev.aula2)).toBeNull()
  })

  it('los tres eventos de otro centro (de centro, de aula y de un niño): nada', async () => {
    expect(await getEventoDetalle(ev.centroB)).toBeNull()
    expect(await getEventoDetalle(ev.aulaB)).toBeNull()
    expect(await getEventoDetalle(ev.ninoB)).toBeNull()
  })
})
