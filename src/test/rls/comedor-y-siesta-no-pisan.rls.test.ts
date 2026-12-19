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
 * Comedor y Siesta no se pasan sobre lo que no se leyó (C, 2026-11-23, heredado del pase de comidas). Si falla la
 * lectura de las comidas o de las siestas ya apuntadas, una lista con esos niños en blanco haría que un clic pisara la
 * cantidad y el comentario que nadie vio: la acción escribe por clave (agenda y momento; agenda, en la siesta).
 *
 * La cadena: la PÁGINA real con la sesión real de la profe del aula, las props que le da a la pantalla y la acción
 * real con lo que la pantalla manda en un clic (`ComedorCliente`: la cantidad, el comentario de la fila y el menú;
 * `SiestaCliente`: la cantidad y el comentario). El clic en la pantalla no se reproduce: la pantalla manda eso.
 *
 * Y Siesta no pisa las horas: no las enseña, así que no las manda (decisión del 2026-12-18: las horas son opcionales
 * y se ponen en la pantalla del niño).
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

const { default: PaginaComedor } = await import('@/app/[locale]/teacher/aula/[id]/comedor/page')
const { default: PaginaSiesta } = await import('@/app/[locale]/teacher/aula/[id]/siesta/page')
const { ComedorCliente } = await import('@/features/agenda-diaria/components/ComedorCliente')
const { SiestaCliente } = await import('@/features/agenda-diaria/components/SiestaCliente')
const { upsertComida } = await import('@/features/agenda-diaria/actions/upsert-comida')
const { upsertSueno } = await import('@/features/agenda-diaria/actions/upsert-sueno')
type PropsComedor = Parameters<typeof ComedorCliente>[0]
type PropsSiesta = Parameters<typeof SiestaCliente>[0]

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

describe('Comedor y Siesta no se pasan sobre lo que no se leyó', () => {
  let centroId: string
  let aulaId: string
  let ninoId: string
  let menuDiaId: string
  let agendaId: string
  let profe: TestUser
  let admin: TestUser

  beforeAll(async () => {
    const centro = await createTestCentro('Centro Comedor Siesta No Pisa')
    centroId = centro.id
    const curso = await createTestCurso(centro.id)
    const aula = await createTestAula(centro.id, curso.id)
    aulaId = aula.id
    ninoId = (await createTestNino(centro.id, 'Carla Comedor No Pisa')).id
    await matricular(ninoId, aula.id, curso.id)
    admin = await createTestUser({ nombre: 'Admin Comedor No Pisa' })
    await asignarRol(admin.id, centro.id, 'admin')
    profe = await createTestUser({ nombre: 'Profe Comedor No Pisa' })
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

  const params = () => Promise.resolve({ locale: 'es', id: aulaId })
  const paginaComedor = () =>
    PaginaComedor({
      params: params(),
      searchParams: Promise.resolve({ fecha: HOY, momento: 'comida' }),
    })
  const paginaSiesta = () =>
    PaginaSiesta({ params: params(), searchParams: Promise.resolve({ fecha: HOY }) })

  it('control: con la lectura bien, Comedor trae la comida de Carla y Siesta su siesta', async () => {
    const pc = propsDe<PropsComedor>(await paginaComedor(), ComedorCliente)
    expect(pc, 'premisa: la página pinta Comedor').not.toBeNull()
    const c = pc!.estado
    expect(c.kind, 'premisa: centro abierto y lista').toBe('listo')
    if (c.kind !== 'listo') return
    const enComedor = c.filas.find((f) => f.nino.id === ninoId)
    expect(enComedor, 'premisa: Carla está en Comedor').toBeDefined()
    expect(enComedor!.comidas.comida).toEqual({
      cantidad: APUNTADA.cantidad,
      comentario: APUNTADA.descripcion,
    })

    const ps = propsDe<PropsSiesta>(await paginaSiesta(), SiestaCliente)
    expect(ps, 'premisa: la página pinta Siesta').not.toBeNull()
    const z = ps!.estado
    expect(z.kind, 'premisa: centro abierto y lista').toBe('listo')
    if (z.kind !== 'listo') return
    const enSiesta = z.filas.find((f) => f.nino.id === ninoId)
    expect(enSiesta, 'premisa: Carla está en Siesta').toBeDefined()
    expect(enSiesta!.siesta).toEqual({
      cantidad: SIESTA.cantidad,
      comentario: SIESTA.observaciones,
    })
  })

  it.each([
    ['comidas', 'comedor'],
    ['suenos', 'siesta'],
  ] as const)(
    'si falla la lectura de %s, %s no sale y no se pasa sobre lo apuntado',
    async (tabla, pantalla) => {
      sesion.fallaTabla = tabla
      let el: unknown
      try {
        el = pantalla === 'comedor' ? await paginaComedor() : await paginaSiesta()
      } catch (e) {
        el = e
      }
      expect(sesion.fallidas, `premisa: la lectura de ${tabla} falló`).toBeGreaterThan(0)
      const s =
        el instanceof Error
          ? undefined
          : pantalla === 'comedor'
            ? propsDe<PropsComedor>(el, ComedorCliente)?.estado
            : propsDe<PropsSiesta>(el, SiestaCliente)?.estado
      if (s && s.kind === 'listo' && s.filas.some((f) => f.nino.id === ninoId)) {
        // La pantalla ofrece a Carla en blanco: la profe pulsa «Todo», y se manda lo que la pantalla manda.
        sesion.fallaTabla = null
        const r =
          pantalla === 'comedor'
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
        expect(hayTestId(el, `${pantalla}-no-leido`), 'no sale en blanco: avisa').toBe(true)
        expect(await comida(), 'nada se tocó').toEqual(APUNTADA)
        expect(await siesta(), 'nada se tocó').toEqual(SIESTA)
      }
    }
  )

  it('Siesta cambia la cantidad y el comentario, y no pisa las horas', async () => {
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
