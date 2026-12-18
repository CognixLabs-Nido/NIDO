import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'

import { hayTestId, propsDe, type SesionConFallos } from './lectura-fallida'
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
 * El pase rápido no se pasa sobre lo que no se leyó (C, 2026-11-23, heredado del pase de comidas). Si falla la
 * lectura de las comidas o de las siestas ya apuntadas, una lista con esos niños en blanco haría que un clic pisara la
 * cantidad y el comentario que nadie vio: la acción escribe por clave (agenda y momento; agenda, en la siesta).
 *
 * La cadena: la PÁGINA real con la sesión real de la profe del aula, las props que le da al pase y la acción real con
 * lo que el pase manda en un clic (`PaseRapidoCliente`: la cantidad, el comentario de la fila y el menú). El clic en la
 * pantalla no se reproduce: el pase manda eso.
 *
 * Y la siesta desde el pase no pisa las horas: el pase no las enseña, así que no las manda (decisión del 2026-12-18:
 * las horas son opcionales y se ponen en la pantalla del niño).
 */
const sesion = vi.hoisted(
  (): SesionConFallos => ({ actual: null, fallaTabla: null, fallaRpc: null, fallidas: 0 })
)
vi.mock('@/lib/supabase/server', async () => {
  const { clienteConFallos: con } = await import('./lectura-fallida')
  return { createClient: async () => con(sesion) }
})
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
  redirect: (u: string) => {
    throw new Error(`REDIRECT ${u}`)
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/es/teacher',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    Object.assign((k: string) => k, { has: () => true, rich: (k: string) => k }),
}))

const { default: PaginaPase } = await import('@/app/[locale]/teacher/aula/[id]/pase-rapido/page')
const { PaseRapidoCliente } = await import('@/features/agenda-diaria/components/PaseRapidoCliente')
const { upsertComida } = await import('@/features/agenda-diaria/actions/upsert-comida')
const { upsertSueno } = await import('@/features/agenda-diaria/actions/upsert-sueno')
type PropsPase = Parameters<typeof PaseRapidoCliente>[0]

const HOY = hoyMadrid()
const [ANIO, MES] = HOY.split('-').map(Number)
const PRIMERO = 'Crema de calabaza'
const APUNTADA = { cantidad: 'poco', descripcion: 'Crema sin queso (la madre lo pidió)' } as const
const SIESTA = {
  cantidad: 'casi_toda',
  hora_inicio: '13:00:00',
  hora_fin: '14:30:00',
  observaciones: 'Se despertó con el ruido',
} as const

describe('el pase rápido no se pasa sobre lo que no se leyó', () => {
  let centroId: string
  let aulaId: string
  let ninoId: string
  let menuDiaId: string
  let agendaId: string
  let profe: TestUser
  let admin: TestUser

  beforeAll(async () => {
    const centro = await createTestCentro('Centro Pase Rapido No Pisa')
    centroId = centro.id
    const curso = await createTestCurso(centro.id)
    const aula = await createTestAula(centro.id, curso.id)
    aulaId = aula.id
    ninoId = (await createTestNino(centro.id, 'Carla Pase No Pisa')).id
    await matricular(ninoId, aula.id, curso.id)
    admin = await createTestUser({ nombre: 'Admin Pase No Pisa' })
    await asignarRol(admin.id, centro.id, 'admin')
    profe = await createTestUser({ nombre: 'Profe Pase No Pisa' })
    await asignarRol(profe.id, centro.id, 'profe')
    await asignarProfeAula(profe.id, aula.id, curso.id)
    // Hoy, lectivo aunque la CI corra en fin de semana.
    const dia = await serviceClient
      .from('dias_centro')
      .insert({ centro_id: centro.id, fecha: HOY, tipo: 'lectivo' })
    if (dia.error) throw new Error(`día: ${dia.error.message}`)
    const p = await serviceClient
      .from('plantillas_menu_mensual')
      .insert({
        centro_id: centro.id,
        anio: ANIO,
        mes: MES,
        estado: 'publicada',
        creada_por: admin.id,
      })
      .select('id')
      .single()
    if (p.error || !p.data) throw new Error(`plantilla: ${p.error?.message}`)
    const m = await serviceClient
      .from('menu_dia')
      .insert({ plantilla_id: p.data.id, fecha: HOY, comida_primero: PRIMERO })
      .select('id')
      .single()
    if (m.error || !m.data) throw new Error(`menú: ${m.error?.message}`)
    menuDiaId = m.data.id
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
    await serviceClient.from('menu_dia').delete().eq('id', menuDiaId)
    await serviceClient.from('plantillas_menu_mensual').delete().eq('centro_id', centroId)
    await serviceClient.from('dias_centro').delete().eq('centro_id', centroId)
    await deleteTestCentro(centroId)
    if (profe) await deleteTestUser(profe.id)
    if (admin) await deleteTestUser(admin.id)
  }, 60_000)

  beforeEach(async () => {
    // La comida y la siesta de Carla, ya apuntadas (desde su agenda).
    await serviceClient.from('comidas').delete().eq('agenda_id', agendaId)
    await serviceClient.from('suenos').delete().eq('agenda_id', agendaId)
    const c = await serviceClient.from('comidas').insert({
      agenda_id: agendaId,
      momento: 'comida',
      menu_dia_id: menuDiaId,
      ...APUNTADA,
    })
    if (c.error) throw new Error(`comida apuntada: ${c.error.message}`)
    const z = await serviceClient.from('suenos').insert({ agenda_id: agendaId, ...SIESTA })
    if (z.error) throw new Error(`siesta apuntada: ${z.error.message}`)
    sesion.fallidas = 0
  })

  afterEach(() => {
    sesion.fallaTabla = null
  })

  async function comida() {
    const { data, error } = await serviceClient
      .from('comidas')
      .select('cantidad, descripcion')
      .eq('agenda_id', agendaId)
      .eq('momento', 'comida')
      .single()
    if (error) throw new Error(`leer la comida: ${error.message}`)
    return data
  }

  async function siesta() {
    const { data, error } = await serviceClient
      .from('suenos')
      .select('cantidad, hora_inicio, hora_fin, observaciones')
      .eq('agenda_id', agendaId)
      .single()
    if (error) throw new Error(`leer la siesta: ${error.message}`)
    return data
  }

  async function pagina() {
    return PaginaPase({
      params: Promise.resolve({ locale: 'es', id: aulaId }),
      searchParams: Promise.resolve({ fecha: HOY, momento: 'comida' }),
    })
  }

  it('control: con la lectura bien, el pase trae lo apuntado de Carla, comida y siesta', async () => {
    const props = propsDe<PropsPase>(await pagina(), PaseRapidoCliente)
    expect(props, 'premisa: la página pinta el pase').not.toBeNull()
    const s = props!.estado
    expect(s.kind, 'premisa: centro abierto y lista').toBe('listo')
    if (s.kind !== 'listo') return
    const carla = s.filas.find((f) => f.nino.id === ninoId)
    expect(carla, 'premisa: Carla está en la lista').toBeDefined()
    expect(carla!.comidas.comida).toEqual({
      cantidad: APUNTADA.cantidad,
      comentario: APUNTADA.descripcion,
    })
    expect(carla!.siesta).toEqual({ cantidad: SIESTA.cantidad, comentario: SIESTA.observaciones })
  })

  it.each([
    ['comidas', 'comida'],
    ['suenos', 'siesta'],
  ] as const)(
    'si falla la lectura de %s, el pase no sale y no se pasa sobre lo apuntado',
    async (tabla) => {
      sesion.fallaTabla = tabla
      let el: unknown
      try {
        el = await pagina()
      } catch (e) {
        el = e
      }
      expect(sesion.fallidas, `premisa: la lectura de ${tabla} falló`).toBeGreaterThan(0)
      const props = el instanceof Error ? null : propsDe<PropsPase>(el, PaseRapidoCliente)
      const s = props?.estado
      if (s && s.kind === 'listo' && s.filas.some((f) => f.nino.id === ninoId)) {
        // El pase ofrece a Carla en blanco: la profe pulsa «Todo», y se manda lo que el pase manda.
        sesion.fallaTabla = null
        const r =
          tabla === 'comidas'
            ? await upsertComida(
                ninoId,
                HOY,
                { momento: 'comida', cantidad: 'todo', descripcion: null },
                menuDiaId
              )
            : await upsertSueno(ninoId, HOY, { cantidad: 'toda', observaciones: null })
        expect(r.success, 'premisa: el guardado corrió').toBe(true)
        expect.soft(await comida(), 'la comida apuntada se conserva').toEqual(APUNTADA)
        expect.soft(await siesta(), 'la siesta apuntada se conserva').toEqual(SIESTA)
      } else {
        expect(el, 'la página se sirve: dice que no pudo leer').not.toBeInstanceOf(Error)
        expect(hayTestId(el, 'pase-rapido-no-leido'), 'el pase no sale en blanco: avisa').toBe(true)
        expect(await comida(), 'nada se tocó').toEqual(APUNTADA)
        expect(await siesta(), 'nada se tocó').toEqual(SIESTA)
      }
    }
  )

  it('la siesta desde el pase cambia la cantidad y el comentario, y no pisa las horas', async () => {
    expect(await siesta(), 'premisa: la siesta tiene horas').toEqual(SIESTA)
    const r = await upsertSueno(ninoId, HOY, { cantidad: 'poco', observaciones: 'Lloró un poco' })
    expect(r.success, 'el guardado corrió').toBe(true)
    expect(await siesta()).toEqual({
      cantidad: 'poco',
      hora_inicio: SIESTA.hora_inicio,
      hora_fin: SIESTA.hora_fin,
      observaciones: 'Lloró un poco',
    })
  })
})
