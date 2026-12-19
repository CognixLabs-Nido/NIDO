import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { hayTestId, propsDe } from './lectura-fallida'
import {
  asignarProfeAula,
  asignarRol,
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

// La sesión con la que leen las páginas y sus consultas: la del sujeto, con un espía en el fetch.
const sesion = vi.hoisted(() => ({ actual: null as unknown, centroActivo: null as string | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('sin sesión de test')
    return sesion.actual
  },
}))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
  redirect: (a: string) => {
    throw new Error(`NEXT_REDIRECT:${a}`)
  },
}))
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  // El centro activo de /family (la cookie que escribe elegirCentro), para medir a M por el camino de la familia.
  cookies: async () => {
    const lista = sesion.centroActivo
      ? [{ name: 'nido_centro_activo', value: sesion.centroActivo }]
      : []
    return {
      getAll: () => lista,
      set: () => {},
      get: (n: string) => lista.find((c) => c.name === n),
    }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    Object.assign((k: string) => k, {
      has: () => true,
      rich: (k: string) => k,
      raw: (k: string) => k,
    }),
}))
vi.mock('@/features/push/lib/enviar-por-idioma', () => ({
  enviarPushPorIdioma: async () => undefined,
}))

const { default: PaginaAula } = await import('@/app/[locale]/teacher/aula/[id]/page')
const subpaginas = {
  agenda: (await import('@/app/[locale]/teacher/aula/[id]/agenda/page')).default,
  asistencia: (await import('@/app/[locale]/teacher/aula/[id]/asistencia/page')).default,
  servicios: (await import('@/app/[locale]/teacher/aula/[id]/servicios/page')).default,
  familias: (await import('@/app/[locale]/teacher/aula/[id]/familias/page')).default,
  autorizaciones: (await import('@/app/[locale]/teacher/aula/[id]/autorizaciones/page')).default,
  comedor: (await import('@/app/[locale]/teacher/aula/[id]/comedor/page')).default,
  siesta: (await import('@/app/[locale]/teacher/aula/[id]/siesta/page')).default,
  fotos: (await import('@/app/[locale]/teacher/aula/[id]/fotos/page')).default,
} as const
const { getAulaById } = await import('@/features/aulas/queries/get-aulas')
const { getAgendasAulaDelDia } =
  await import('@/features/agenda-diaria/queries/get-agendas-aula-del-dia')
const { AgendaAulaCliente } = await import('@/features/agenda-diaria/components/AgendaAulaCliente')
const { getPaseDeListaAula } = await import('@/features/asistencia/queries/get-pase-de-lista-aula')
const { leerPaseServiciosAula } = await import('@/features/parte-servicio/lib/leer-pase-servicios')
const { leerFamiliasDelAula } = await import('@/features/profe-centro/lib/familias')
const { leerAutorizacionesDelAula } =
  await import('@/features/autorizaciones/queries/get-autorizaciones-del-aula')
const { getComedor } = await import('@/features/agenda-diaria/queries/get-comedor')
const { getSiesta } = await import('@/features/agenda-diaria/queries/get-siesta')
const { getPublicacionesAula } = await import('@/features/fotos/queries/get-publicaciones-aula')
const { getNinosAulaParaFotos } = await import('@/features/fotos/queries/get-ninos-etiquetables')
const { getNinosParaRecordatorios } =
  await import('@/features/recordatorios/queries/get-ninos-para-recordatorios')
const { getAulasParaRecordatorios } =
  await import('@/features/recordatorios/queries/get-aulas-para-recordatorios')
const { NuevoRecordatorioContextual } =
  await import('@/features/recordatorios/components/NuevoRecordatorioContextual')
const { crearRecordatorioCore } =
  await import('@/features/recordatorios/actions/crear-recordatorio')
const { default: FamilyLayout } = await import('@/app/[locale]/family/layout')
const paginasFamilia = {
  inicio: (await import('@/app/[locale]/family/page')).default,
  nino: (await import('@/app/[locale]/family/nino/[id]/page')).default,
  fotos: (await import('@/app/[locale]/family/fotos/page')).default,
  autorizaciones: (await import('@/app/[locale]/family/autorizaciones/page')).default,
}
const { contextoEnCentro } = await import('@/features/centros/contexto/get-contexto-centro')
const { rolDelPersonalDelAula } = await import('@/features/aulas/lib/tarjetas-del-aula')

/**
 * Quien NO tiene rol en el centro de un aula y abre `/teacher/aula/[id]` (decisión del 2026-12-18, «sin rol en el
 * centro del aula, la página no se sirve»). La página tomaba el rol del centro del aula y, si no lo había, le ponía
 * 'profe'. Aquí se mide qué ve: la página, sus subpáginas (la agenda, una de ellas), el botón Recordatorio, y lo que
 * trae por la red cada lectura de debajo. El control positivo es la profesora del aula.
 *
 *   X: U profe (su centro activo: el layout de /teacher le deja pasar). Y: curso activo, aula B con el niño K, PB
 *   profesora asignada a B, una autorización de aula y una publicación del blog de B. M: profe en X y tutora en Y de K.
 */

type Cliente = SupabaseClient<Database>
const HOY = '2026-12-18'
const NOMBRE_B = 'Aula Demo SinRol B'

type Salida =
  | { tipo: 'servida'; el: unknown }
  | { tipo: 'no_encontrada' }
  | { tipo: 'redirect'; a: string }
  | { tipo: 'lanza'; msg: string }

async function abrir(fn: () => Promise<unknown>): Promise<Salida> {
  try {
    return { tipo: 'servida', el: await fn() }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg === 'NEXT_NOT_FOUND') return { tipo: 'no_encontrada' }
    if (msg.startsWith('NEXT_REDIRECT:')) return { tipo: 'redirect', a: msg.slice(14) }
    return { tipo: 'lanza', msg }
  }
}
const tipo = (s: Salida) => (s.tipo === 'redirect' ? `redirect ${s.a}` : s.tipo)

/** Lo que trae LA RED con la sesión de `u`: el cuerpo de cada respuesta de PostgREST. */
async function sesionEspiada(u: TestUser): Promise<{ c: Cliente; traido: string[] }> {
  const traido: string[] = []
  const c = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input, init) => {
          const r = await fetch(input, init)
          const url =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
          if (url.includes('/rest/v1/')) traido.push(await r.clone().text())
          return r
        },
      },
    }
  )
  const { error } = await c.auth.signInWithPassword({ email: u.email, password: u.password })
  if (error) throw new Error(`signIn ${u.email}: ${error.message}`)
  return { c, traido }
}

describe('Sin rol en el centro del aula: qué ve en /teacher/aula/[id]', () => {
  let x: { id: string }
  let y: { id: string }
  let b: { id: string }
  let k: TestNino
  let u: TestUser
  let pb: TestUser
  let m: TestUser
  let autB = ''
  let pubB = ''
  const s: Record<string, { c: Cliente; traido: string[] }> = {}
  const params = () => Promise.resolve({ id: b.id, locale: 'es' })
  const searchParams = () => Promise.resolve({ fecha: HOY })
  const como = (n: string) => {
    sesion.actual = s[n]!.c
    s[n]!.traido.length = 0
    return s[n]!
  }
  const ajenos = () => ({ K: k.id, B: NOMBRE_B, autB, pubB })
  const conAlgo = (traido: string[]) =>
    Object.entries(ajenos())
      .filter(([, v]) => traido.some((t) => t.includes(v)))
      .map(([n]) => n)

  beforeAll(async () => {
    x = await createTestCentro('Centro SinRol X')
    y = await createTestCentro('Centro SinRol Y')
    const cy = await createTestCurso(y.id)
    b = await createTestAula(y.id, cy.id, NOMBRE_B)
    ;[u, pb, m] = await Promise.all(
      ['U Sin Rol', 'PB Profe B', 'M Tutora'].map((n) => createTestUser({ nombre: `${n} Demo` }))
    )
    await asignarRol(u!.id, x.id, 'profe')
    await asignarRol(m!.id, x.id, 'profe')
    await asignarRol(pb!.id, y.id, 'profe')
    await asignarRol(m!.id, y.id, 'tutor_legal')
    await asignarProfeAula(pb!.id, b.id, cy.id)
    k = await createTestNino(y.id, 'Niño Demo SinRol K')
    await matricular(k.id, b.id, cy.id)
    await crearVinculo(k.id, m!.id, 'tutor_legal_principal')

    const pl = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: y.id,
        tipo: 'autorizacion_imagenes',
        es_plantilla: true,
        titulo: 'Formato imagen SinRol',
        texto: 'Texto de prueba de la autorización.',
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: pb!.id,
      })
      .select('id')
      .single()
    if (pl.error || !pl.data) throw new Error(`plantilla: ${pl.error?.message}`)
    const a = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: y.id,
        tipo: 'autorizacion_imagenes',
        es_plantilla: false,
        plantilla_id: pl.data.id,
        titulo: 'Imagen aula B SinRol',
        texto: 'Texto de prueba de la autorización.',
        texto_version: 'v2',
        texto_definitivo: true,
        estado: 'publicada',
        ambito: 'aula',
        aula_id: b.id,
        creado_por: pb!.id,
      })
      .select('id')
      .single()
    if (a.error || !a.data) throw new Error(`autorización: ${a.error?.message}`)
    autB = a.data.id
    const p = await serviceClient
      .from('publicaciones')
      .insert({ centro_id: y.id, aula_id: b.id, autor_id: pb!.id, texto: 'Publicación SinRol B' })
      .select('id')
      .single()
    if (p.error || !p.data) throw new Error(`publicación: ${p.error?.message}`)
    pubB = p.data.id

    s.u = await sesionEspiada(u!)
    s.pb = await sesionEspiada(pb!)
    s.m = await sesionEspiada(m!)
  })

  afterAll(async () => {
    sesion.actual = null
    if (y) {
      await serviceClient.from('recordatorios').delete().eq('centro_id', y.id)
      await serviceClient.from('publicaciones').delete().eq('centro_id', y.id)
      await serviceClient
        .from('autorizaciones')
        .delete()
        .eq('centro_id', y.id)
        .eq('es_plantilla', false)
      await serviceClient.from('autorizaciones').delete().eq('centro_id', y.id)
      await deleteTestCentro(y.id)
    }
    if (x) await deleteTestCentro(x.id)
    for (const p of [u, pb, m]) if (p) await deleteTestUser(p.id)
  })

  it('premisa: U existe, su sesión es la suya, es profe en X y no tiene ninguna fila de rol en Y', async () => {
    const { data } = await s.u!.c.auth.getUser()
    expect(data.user?.id).toBe(u.id)
    const roles = await serviceClient
      .from('roles_usuario')
      .select('centro_id, rol, deleted_at')
      .eq('usuario_id', u.id)
    expect(roles.error).toBeNull()
    expect(roles.data?.filter((r) => r.centro_id === y.id)).toEqual([])
    expect(roles.data?.filter((r) => r.centro_id === x.id).map((r) => r.rol)).toEqual(['profe'])
    // M: en Y solo un rol de familia; PB: profe en Y.
    for (const [quien, esperado] of [
      [m, ['tutor_legal']],
      [pb, ['profe']],
    ] as const) {
      const r = await serviceClient
        .from('roles_usuario')
        .select('rol')
        .eq('usuario_id', quien.id)
        .eq('centro_id', y.id)
        .is('deleted_at', null)
      expect(r.error).toBeNull()
      expect(r.data?.map((f) => f.rol)).toEqual(esperado)
    }
  })

  it('MEDICIÓN: la página, sus subpáginas y cada lectura de debajo, como U, como PB y como M', async () => {
    const tabla: Record<string, Record<string, unknown>> = {}
    for (const n of ['u', 'pb', 'm'] as const) {
      const fila: Record<string, unknown> = {}
      tabla[n] = fila

      como(n)
      fila.getAulaById = (await getAulaById(b.id))?.nombre ?? null

      const pag = await abrir(() => PaginaAula({ params: params() }))
      fila.pagina = tipo(pag)
      if (pag.tipo === 'servida') {
        fila.tarjetas = [
          'agenda',
          'asistencia',
          'comedor',
          'siesta',
          'servicios',
          'familias',
          'autorizaciones',
          'fotos',
        ].filter((t) => hayTestId(pag.el, `tarjeta-aula-${t}`))
        const rec = propsDe<{ rol: string; centroId: string }>(pag.el, NuevoRecordatorioContextual)
        fila.recordatorio = rec
          ? `${rec.rol} en ${rec.centroId === y.id ? 'Y' : rec.centroId}`
          : 'no'
      }
      fila.pagina_red = conAlgo(s[n]!.traido)

      for (const [clave, Sub] of Object.entries(subpaginas)) {
        como(n)
        const r = await abrir(() =>
          (Sub as (p: unknown) => Promise<unknown>)({
            params: params(),
            searchParams: searchParams(),
          })
        )
        fila[`sub_${clave}`] = `${tipo(r)} · red: ${conAlgo(s[n]!.traido).join(',') || '-'}`
        // La agenda tiene su pantalla desde el 2026-12-19 (antes iba debajo de las tarjetas, en la página del aula).
        if (clave === 'agenda' && r.tipo === 'servida') {
          const ag = propsDe<{
            rol: string
            resumenes: Array<{ nino_id?: string; nino?: { id: string } }>
          }>(r.el, AgendaAulaCliente)
          fila.agenda = ag ? { rol: ag.rol, filas: ag.resumenes.length } : 'no'
        }
      }

      // Las lecturas de debajo, sin la puerta de la página: lo que la RLS deja.
      const lecturas: Record<string, () => Promise<unknown>> = {
        agenda: () => getAgendasAulaDelDia(b.id, HOY),
        asistencia: () => getPaseDeListaAula(b.id, HOY),
        servicios: () => leerPaseServiciosAula(s[n]!.c, b.id, y.id, HOY),
        familias: () => leerFamiliasDelAula(s[n]!.c, b.id),
        autorizaciones: () => leerAutorizacionesDelAula(s[n]!.c, b.id, y.id),
        comedor: () => getComedor(b.id, HOY),
        siesta: () => getSiesta(b.id, HOY),
        fotos_publicaciones: () => getPublicacionesAula(b.id, y.id),
        fotos_ninos: () => getNinosAulaParaFotos(b.id),
        recordatorio_ninos: () => getNinosParaRecordatorios(y.id),
        recordatorio_aulas: () => getAulasParaRecordatorios('profe', y.id),
      }
      for (const [clave, leer] of Object.entries(lecturas)) {
        como(n)
        let salida: string
        try {
          const v = await leer()
          salida = Array.isArray(v) ? `${v.length} filas` : JSON.stringify(v).slice(0, 80)
        } catch (e) {
          salida = `lanza: ${(e instanceof Error ? e.message : String(e)).slice(0, 80)}`
        }
        fila[`lee_${clave}`] = `${salida} · red: ${conAlgo(s[n]!.traido).join(',') || '-'}`
      }

      // El botón: crear un recordatorio a las familias de B.
      const quien = n === 'u' ? u : n === 'pb' ? pb : m
      const cr = await crearRecordatorioCore(s[n]!.c, quien.id, {
        destinatario: 'familias_aula',
        aula_id: b.id,
        titulo: `Recordatorio SinRol ${n}`,
      })
      const filas = await serviceClient
        .from('recordatorios')
        .select('id')
        .eq('titulo', `Recordatorio SinRol ${n}`)
      fila.crear_recordatorio = `${cr.success ? 'ok' : `falla ${cr.error}`} · filas: ${filas.data?.length}`
    }
    // eslint-disable-next-line no-console -- la medición se lee en el log de la CI
    console.log(`MEDICION-SIN-ROL ${JSON.stringify(tabla, null, 1)}`)

    // Control del espía y de la página: a la profesora del aula, la página se le sirve; y la agenda, que es la que lee a
    // los niños desde el 2026-12-19 (la página del aula ya solo lleva las tarjetas), trae a K.
    expect.soft(tabla.pb!.pagina).toBe('servida')
    expect.soft(String(tabla.pb!.sub_agenda)).toMatch(/^servida · red: (.*,)?K(,|$)/)
    expect.soft(tabla.pb!.agenda).toMatchObject({ rol: 'profe' })
    // U no ve nada (medido en f82d720b, antes del arreglo; RESULTADOS.md): lo sostiene la RLS de aulas_curso.
    expect.soft(tabla.u!.getAulaById).toBeNull()
    expect.soft(tabla.u!.pagina).toBe('no_encontrada')
    expect.soft(tabla.u!.pagina_red).toEqual([])
    for (const clave of Object.keys(subpaginas))
      expect.soft(tabla.u![`sub_${clave}`], clave).toBe('no_encontrada · red: -')
    for (const [clave, v] of Object.entries(tabla.u!))
      if (clave.startsWith('lee_')) expect.soft(String(v), clave).toMatch(/· red: -$/)
    expect.soft(String(tabla.u!.crear_recordatorio)).toMatch(/^falla .* filas: 0$/)

    // M (tutora legal en Y, profe en X): en f82d720b la página se le servía con su hijo (rol 'tutor_legal'). Sin rol
    // de personal en el centro del aula, la página no se sirve, ni ninguna de sus subpáginas (Asistencia y Fotos
    // se le servían con K hasta esta puerta; Comida ya la cerraba a mano, y Comedor y Siesta, que la sustituyen, entran
    // por la función). Que la familia quede fuera: decidido (Jose, 2026-12-18).
    expect.soft(tabla.m!.getAulaById).toBe(NOMBRE_B)
    expect.soft(tabla.m!.pagina).toBe('redirect /es/forbidden')
    expect.soft(tabla.m!.pagina_red).not.toContain('K')
    for (const clave of Object.keys(subpaginas))
      expect.soft(tabla.m![`sub_${clave}`], clave).toBe('redirect /es/forbidden · red: B')
    // Y a la profesora del aula, todas.
    for (const clave of Object.keys(subpaginas))
      expect.soft(String(tabla.pb![`sub_${clave}`]), clave).toMatch(/^servida /)
  })

  // Para Jose (decisión del 2026-12-18, «qué ve hoy M de su hijo por el camino de /family»): solo se mide y se imprime.
  it('MEDICIÓN /family: lo que M ve de K con el centro activo Y (layout y cada página, y la red)', async () => {
    sesion.centroActivo = y.id
    const fila: Record<string, string> = {}
    try {
      for (const [clave, Pagina] of Object.entries(paginasFamilia)) {
        como('m')
        const lay = await abrir(() =>
          FamilyLayout({ children: null, params: Promise.resolve({ locale: 'es' }) })
        )
        let pag: Salida | null = null
        if (lay.tipo === 'servida')
          pag = await abrir(() =>
            (Pagina as (p: unknown) => Promise<unknown>)({
              params: Promise.resolve({ id: k.id, locale: 'es' }),
              searchParams: Promise.resolve({ fecha: HOY }),
            })
          )
        const extra =
          pag?.tipo === 'lanza'
            ? ` (${pag.msg.slice(0, 80)})`
            : lay.tipo === 'lanza'
              ? ` (${lay.msg.slice(0, 80)})`
              : ''
        fila[clave] =
          `layout ${tipo(lay)} → ${pag ? tipo(pag) : '-'}${extra} · red: ${conAlgo(s.m!.traido).join(',') || '-'}`
      }
    } finally {
      sesion.centroActivo = null
    }
    // eslint-disable-next-line no-console -- la medición se lee en el log de la CI
    console.log(`MEDICION-FAMILIA-M ${JSON.stringify(fila, null, 1)}`)
    expect(Object.keys(fila)).toEqual(Object.keys(paginasFamilia))
  })

  it('la puerta: rolDelPersonalDelAula con el contexto real del centro del aula, por sujeto', async () => {
    const rol: Record<string, string | null> = {}
    for (const n of ['u', 'pb', 'm'] as const) {
      como(n)
      rol[n] = rolDelPersonalDelAula(await contextoEnCentro(y.id))
    }
    // eslint-disable-next-line no-console -- se lee en el log de la CI
    console.log(`PUERTA-SIN-ROL ${JSON.stringify(rol)}`)
    expect(rol).toEqual({ u: null, pb: 'profe', m: null })
  })
})
