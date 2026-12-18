import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createTranslator } from 'next-intl'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import en from '../../../messages/en.json'
import es from '../../../messages/es.json'
import va from '../../../messages/va.json'

import {
  asignarRol,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  isRetryableAuthError,
  matricular,
  serviceClient,
  withRetry,
  type TestUser,
} from './setup'

import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'
import { recolectarNino, recolectarUsuario } from '@/features/export/lib/recolectar'
import { renderExportHtml, type Etiquetador } from '@/features/export/lib/render-html'
import type { DocumentoExport } from '@/features/export/types'
import { Constants, type Database } from '@/types/db'

/**
 * El export y las relaciones uno a uno (decisión del 2026-12-18,
 * `docs/specs/fallos-leidos-c/decisiones/2026-12-18-el-export-no-pierde-ninguna-relacion-uno-a-uno-medido-contra-la-base.md`).
 *
 * PostgREST entrega una relación embebida como LISTA si es uno a muchos y como OBJETO (o null) si es uno a uno; lo
 * decide la base (una UNIQUE sobre la FK). El export no se lee aquí en el código: se le llama de verdad contra la
 * base, por los dos caminos por los que sale (la Dirección, `recolectarNino` con centro; la familia, como en
 * `/export/me`: `recolectarUsuario` y `recolectarNino` sin centro), y se graba cada GET a `/rest/v1` con su respuesta.
 * De ahí, y no de una lista escrita a mano, salen:
 * - el CENSO: cuántas relaciones embebe el export y de qué forma llega cada una (impreso como «CENSO EXPORT»);
 * - DESAPARECE: lo que PostgREST devolvió en una relación y no está en lo recolectado (el `datos.json`);
 * - SIN TRADUCIR: un código de la base (un valor de enum) de una relación uno a uno que sale tal cual en el
 *   `datos.html`, en es, en y va. Se mide dos veces: sobre lo recolectado y sobre la forma cruda de PostgREST,
 *   para separar el fallo de `recolectar` del de `render-html`.
 * Una relación embebida de una tabla que el test no sabe dónde buscar en lo recolectado lo pone rojo: no se cuenta
 * como medida.
 */

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!
const HOY = hoyMadrid()
const MARCA_SIESTA = 'zz-marca-siesta-uno-a-uno'

interface Grabada {
  tabla: string
  select: string
  cuerpo: unknown
}

/** Un `fetch` que deja pasar la petición y apunta los GET a tablas (no a `rpc/`) con su respuesta. */
function grabadora(grabadas: Grabada[]): typeof fetch {
  return async (input, init) => {
    const res = await fetch(input, init)
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const url = new URL(href)
    const metodo = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    if (
      metodo === 'GET' &&
      url.pathname.startsWith('/rest/v1/') &&
      !url.pathname.startsWith('/rest/v1/rpc/')
    ) {
      grabadas.push({
        tabla: url.pathname.slice('/rest/v1/'.length),
        select: url.searchParams.get('select') ?? '*',
        cuerpo: await res
          .clone()
          .json()
          .catch(() => undefined),
      })
    }
    return res
  }
}

async function sesionGrabada(u: TestUser, grabadas: Grabada[]): Promise<SupabaseClient<Database>> {
  return withRetry(
    async () => {
      const c = createClient<Database>(URL_BASE, ANON, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: grabadora(grabadas) },
      })
      const { error } = await c.auth.signInWithPassword({ email: u.email, password: u.password })
      if (error)
        throw Object.assign(new Error(`signIn: ${error.message}`), { status: error.status })
      return c
    },
    { shouldRetry: isRetryableAuthError }
  )
}

function servicioGrabado(grabadas: Grabada[]): SupabaseClient<Database> {
  return createClient<Database>(URL_BASE, SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: grabadora(grabadas) },
  })
}

/**
 * Las relaciones embebidas de un `select` de PostgREST, con su profundidad: `alias:rel!pista(cols)` → la clave con
 * la que llega (el alias, o la relación). Una columna con cast (`col::text`) no abre paréntesis.
 */
function embebidas(select: string): Array<{ clave: string; profundidad: number }> {
  const out: Array<{ clave: string; profundidad: number }> = []
  let profundidad = 0
  let token = ''
  for (const ch of select) {
    if (ch === '(') {
      const t = token.trim()
      const [antes] = t.split('!')
      const clave = antes.includes(':') ? antes.split(':')[0] : antes
      out.push({ clave: clave.trim(), profundidad })
      profundidad++
      token = ''
    } else if (ch === ')') {
      profundidad--
      token = ''
    } else if (ch === ',') {
      token = ''
    } else {
      token += ch
    }
  }
  return out
}

type Forma = 'lista' | 'objeto'

function filasDeRespuesta(cuerpo: unknown): Record<string, unknown>[] {
  if (Array.isArray(cuerpo)) return cuerpo as Record<string, unknown>[]
  if (cuerpo && typeof cuerpo === 'object') return [cuerpo as Record<string, unknown>]
  return []
}

/** Cuántas filas trae una relación embebida en una fila: la lista, su largo; el objeto, 1; null, 0. */
function cuantas(v: unknown): number {
  if (Array.isArray(v)) return v.length
  return v !== null && v !== undefined && typeof v === 'object' ? 1 : 0
}

interface Relacion {
  camino: string
  tabla: string
  clave: string
  profundidad: number
  formas: Set<Forma>
  /** Filas que PostgREST devolvió en la relación, sumadas sobre todas las filas de la tabla. */
  devueltas: number
  /** La forma cruda: las filas de la tabla tal como llegaron (para pintarlas sin pasar por `recolectar`). */
  crudas: Record<string, unknown>[]
}

/** Lo recolectado de cada tabla que embebe: dónde está en `rec.data`. Una tabla que no esté aquí, rojo. */
const DONDE: Record<string, (data: Record<string, unknown>) => unknown> = {
  agendas_diarias: (d) => d.agendas_diarias,
}

const TODOS_LOS_CODIGOS = new Set<string>(
  Object.values(Constants.public.Enums).flatMap((vs) => vs as readonly string[])
)

function traductor(messages: Record<string, unknown>, locale: string): Etiquetador {
  const t = createTranslator({ locale, messages, namespace: 'export' } as never) as unknown as (
    k: string
  ) => string
  return (k) => t(k)
}
const IDIOMAS: Array<[string, Etiquetador]> = [
  ['es', traductor(es, 'es')],
  ['en', traductor(en, 'en')],
  ['va', traductor(va, 'va')],
]

function documento(nino: Record<string, unknown>): DocumentoExport {
  return {
    _meta: {
      generado_en: '2026-12-18T00:00:00.000Z',
      derecho: 'acceso (art. 15) + portabilidad (art. 20)',
      formato: 'JSON estructurado + copia HTML legible',
      nota: 'test',
      solicitado_por: null,
    },
    nino,
  }
}

/** Los códigos de la base que una relación uno a uno trae en sus filas (lo que hay que ver traducido). */
function codigosDe(r: Relacion): string[] {
  const out = new Set<string>()
  for (const fila of r.crudas) {
    const v = fila[r.clave]
    for (const o of Array.isArray(v) ? v : v ? [v] : []) {
      for (const x of Object.values(o as Record<string, unknown>)) {
        if (typeof x === 'string' && TODOS_LOS_CODIGOS.has(x)) out.add(x)
      }
    }
  }
  return [...out]
}

function sinTraducir(html: string, codigos: string[]): string[] {
  return codigos.filter((c) => new RegExp(`>\\s*${c}\\s*<`).test(html))
}

describe('el export no pierde ni deja sin traducir ninguna relación uno a uno (medido contra la base)', () => {
  let centroId: string
  let ninoId: string
  let agendaId: string
  let admin: TestUser
  let tutor: TestUser
  const usuarios: string[] = []

  /** Por camino: lo grabado y lo recolectado. */
  const caminos: Array<{
    camino: string
    grabadas: Grabada[]
    ninoData: Record<string, unknown> | null
  }> = []
  const relaciones: Relacion[] = []

  beforeAll(async () => {
    const centro = await createTestCentro('Centro Export Uno a Uno')
    centroId = centro.id
    const curso = await createTestCurso(centro.id)
    const aula = await createTestAula(centro.id, curso.id, 'Aula Export Uno a Uno')
    ninoId = (await createTestNino(centro.id, 'Nino Export Uno a Uno')).id
    await matricular(ninoId, aula.id, curso.id)

    admin = await createTestUser({ nombre: 'Admin Export Uno a Uno' })
    usuarios.push(admin.id)
    await asignarRol(admin.id, centro.id, 'admin')
    tutor = await createTestUser({ nombre: 'Tutor Export Uno a Uno' })
    usuarios.push(tutor.id)
    await asignarRol(tutor.id, centro.id, 'tutor_legal')
    // Sin `puede_ver_agenda` la familia no lee la agenda (`agenda_select`) y su camino no mide nada.
    await crearVinculo(ninoId, tutor.id, 'tutor_legal_principal', { puede_ver_agenda: true })

    // Una fila en cada relación de la agenda: sin datos, la forma de una relación no se mide.
    const a = await serviceClient
      .from('agendas_diarias')
      .insert({ nino_id: ninoId, fecha: HOY })
      .select('id')
      .single()
    if (a.error || !a.data) throw new Error(`agenda: ${a.error?.message}`)
    agendaId = a.data.id
    const E = Constants.public.Enums
    const inserts = await Promise.all([
      serviceClient
        .from('comidas')
        .insert({ agenda_id: agendaId, momento: 'comida', cantidad: 'todo' }),
      serviceClient.from('biberones').insert({
        agenda_id: agendaId,
        hora: '10:00',
        cantidad_ml: 120,
        tipo: E.tipo_biberon[0],
        tomado_completo: true,
      }),
      serviceClient
        .from('suenos')
        .insert({ agenda_id: agendaId, cantidad: 'media_siesta', observaciones: MARCA_SIESTA }),
      serviceClient.from('deposiciones').insert({
        agenda_id: agendaId,
        tipo: E.tipo_deposicion[0],
        cantidad: E.cantidad_deposicion[0],
      }),
    ])
    for (const r of inserts) if (r.error) throw new Error(`fila de la agenda: ${r.error.message}`)

    // Camino 1: la Dirección exporta al niño desde su centro.
    {
      const g: Grabada[] = []
      const rec = await recolectarNino(await sesionGrabada(admin, g), servicioGrabado(g), ninoId, {
        centroId,
        incluirMotivoBaja: true,
      })
      caminos.push({ camino: 'direccion:nino', grabadas: g, ninoData: rec?.data ?? null })
    }
    // Camino 2: la familia, como `/export/me`: su persona y cada hijo sin centro.
    {
      const g: Grabada[] = []
      const sesion = await sesionGrabada(tutor, g)
      const servicio = servicioGrabado(g)
      await recolectarUsuario(sesion, servicio, tutor.id, { centroId: null })
      const rec = await recolectarNino(sesion, servicio, ninoId, { centroId: null })
      caminos.push({ camino: 'familia:me', grabadas: g, ninoData: rec?.data ?? null })
    }

    for (const { camino, grabadas } of caminos) {
      for (const gr of grabadas) {
        const filas = filasDeRespuesta(gr.cuerpo)
        for (const { clave, profundidad } of embebidas(gr.select)) {
          const r: Relacion = {
            camino,
            tabla: gr.tabla,
            clave,
            profundidad,
            formas: new Set(),
            devueltas: 0,
            crudas: filas,
          }
          for (const f of filas) {
            const v = f[clave]
            if (Array.isArray(v)) r.formas.add('lista')
            else if (v !== null && v !== undefined && typeof v === 'object') r.formas.add('objeto')
            r.devueltas += cuantas(v)
          }
          relaciones.push(r)
        }
      }
    }
    const filasCenso = relaciones.map(
      (r) =>
        `${r.camino}  ${r.tabla} → ${r.clave}  prof=${r.profundidad}  forma=${[...r.formas].join('+') || 'SIN DATOS'}  filas=${r.devueltas}`
    )
    console.warn(
      `CENSO EXPORT (${relaciones.length} relaciones embebidas en lo grabado)\n${filasCenso.join('\n')}`
    )
  }, 240_000)

  afterAll(async () => {
    if (agendaId) {
      for (const t of ['comidas', 'biberones', 'suenos', 'deposiciones'] as const)
        await serviceClient.from(t).delete().eq('agenda_id', agendaId)
      await serviceClient.from('agendas_diarias').delete().eq('id', agendaId)
    }
    if (ninoId) await serviceClient.from('vinculos_familiares').delete().eq('nino_id', ninoId)
    if (centroId) await deleteTestCentro(centroId)
    for (const u of usuarios) await deleteTestUser(u)
  }, 120_000)

  it('premisa: los dos caminos exportan al niño y la siesta está en la base', async () => {
    const s = await serviceClient
      .from('suenos')
      .select('cantidad, observaciones')
      .eq('agenda_id', agendaId)
    expect(s.error).toBeNull()
    expect(s.data).toEqual([{ cantidad: 'media_siesta', observaciones: MARCA_SIESTA }])
    expect(caminos.map((c) => [c.camino, c.ninoData !== null])).toEqual([
      ['direccion:nino', true],
      ['familia:me', true],
    ])
    // Cada camino leyó la agenda del niño con filas: sin ellas, la forma de sus relaciones no se mide.
    expect(
      caminos.map((c) => [
        c.camino,
        c.grabadas
          .filter((g) => g.tabla === 'agendas_diarias')
          .reduce((n, g) => n + filasDeRespuesta(g.cuerpo).length, 0),
      ])
    ).toEqual([
      ['direccion:nino', 1],
      ['familia:me', 1],
    ])
  })

  it('censo: cada relación embebida se midió con datos, y su tabla se sabe buscar en lo recolectado', () => {
    const sinDatos = relaciones
      .filter((r) => r.formas.size === 0)
      .map((r) => `${r.camino} ${r.tabla}→${r.clave}`)
    expect(sinDatos, 'relación sin datos en el fixture: su forma no se midió').toEqual([])
    const sinSitio = relaciones
      .filter((r) => r.profundidad > 0 || !(r.tabla in DONDE))
      .map((r) => `${r.camino} ${r.tabla}→${r.clave} (prof ${r.profundidad})`)
    expect(sinSitio, 'relación que este test no sabe buscar en lo recolectado').toEqual([])
    // El recuento, por relación distinta (tabla → clave), y cuántas llegan como objeto (uno a uno).
    const distintas = new Map<string, Set<Forma>>()
    for (const r of relaciones) {
      const k = `${r.tabla}→${r.clave}`
      const f = distintas.get(k) ?? new Set<Forma>()
      for (const x of r.formas) f.add(x)
      distintas.set(k, f)
    }
    const unoAUno = [...distintas].filter(([, f]) => f.has('objeto')).map(([k]) => k)
    console.warn(
      `CENSO EXPORT: ${distintas.size} relaciones distintas; uno a uno: ${unoAUno.length} (${unoAUno.join(', ')})`
    )
    expect([...distintas.keys()].sort()).toEqual([
      'agendas_diarias→biberones',
      'agendas_diarias→comidas',
      'agendas_diarias→deposiciones',
      'agendas_diarias→suenos',
    ])
    expect(unoAUno).toEqual(['agendas_diarias→suenos'])
  })

  it('desaparece: lo que PostgREST devolvió en cada relación está en lo recolectado (datos.json)', () => {
    const fallos: string[] = []
    for (const r of relaciones) {
      const c = caminos.find((x) => x.camino === r.camino)!
      const buscar = DONDE[r.tabla]
      if (!buscar || !c.ninoData) continue
      const filas = buscar(c.ninoData)
      const recolectadas = Array.isArray(filas)
        ? (filas as Record<string, unknown>[]).reduce((n, f) => n + cuantas(f[r.clave]), 0)
        : 0
      if (recolectadas !== r.devueltas)
        fallos.push(
          `${r.camino} ${r.tabla}→${r.clave} [${[...r.formas].join('+')}]: PostgREST ${r.devueltas}, recolectadas ${recolectadas}`
        )
    }
    console.warn(`DESAPARECE: ${fallos.length}\n${fallos.join('\n')}`)
    expect(fallos).toEqual([])
  })

  it('sin traducir: ningún código de una relación uno a uno sale tal cual en el datos.html (es, en, va)', () => {
    const unoAUno = relaciones.filter((r) => r.formas.has('objeto'))
    expect(
      unoAUno.length,
      'premisa: hay al menos una relación uno a uno que mirar'
    ).toBeGreaterThan(0)
    const enRecolectado: string[] = []
    const enCrudo: string[] = []
    const noPintada: string[] = []
    for (const r of unoAUno) {
      const codigos = codigosDe(r)
      expect(
        codigos.length,
        `premisa: ${r.tabla}→${r.clave} trae códigos que traducir`
      ).toBeGreaterThan(0)
      const c = caminos.find((x) => x.camino === r.camino)!
      for (const [locale, t] of IDIOMAS) {
        const html = renderExportHtml(documento(c.ninoData ?? {}), t, locale)
        const crudo = renderExportHtml(documento({ [r.tabla]: r.crudas }), t, locale)
        for (const x of sinTraducir(html, codigos))
          enRecolectado.push(`${r.camino} ${r.clave} ${locale}: ${x}`)
        for (const x of sinTraducir(crudo, codigos))
          enCrudo.push(`${r.camino} ${r.clave} ${locale}: ${x}`)
        if (r.clave === 'suenos' && !html.includes(MARCA_SIESTA))
          noPintada.push(`${r.camino} ${r.clave} ${locale}`)
      }
    }
    console.warn(
      `SIN TRADUCIR (recolectado): ${enRecolectado.length}\n${enRecolectado.join('\n')}\n` +
        `SIN TRADUCIR (forma cruda de PostgREST): ${enCrudo.length}\n${enCrudo.join('\n')}\n` +
        `NO PINTADA en el datos.html: ${noPintada.length}\n${noPintada.join('\n')}`
    )
    expect(enCrudo, 'render-html con la forma real de PostgREST').toEqual([])
    expect(enRecolectado, 'el datos.html de lo recolectado').toEqual([])
    expect(noPintada, 'la siesta tiene que verse en el datos.html').toEqual([])
  })
})
