import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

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

// Las lecturas reciben el cliente; el de la página (la sesión de Next) no hace falta aquí.
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    throw new Error('el test pasa su cliente')
  },
}))

const { leerFamiliasDelAula } = await import('@/features/profe-centro/lib/familias')
const { leerPaseServiciosAula, leerPaseServicios } =
  await import('@/features/parte-servicio/lib/leer-pase-servicios')
const { leerAutorizacionesDelAula } =
  await import('@/features/autorizaciones/queries/get-autorizaciones-del-aula')
const { puedeVerFamiliasDelAula } = await import('@/features/aulas/lib/tarjetas-del-aula')

/**
 * La pantalla del aula con tarjetas (`20270301120000`; spec `docs/specs/aula-tarjetas.md`, decisiones del 2026-12-18).
 * Cada consulta trae solo lo del aula, y la de Familias la lee quien tiene asignación viva en el aula (cualquier
 * categoría) o Dirección. Cada test afirma antes su premisa (CLAUDE.md, norma 13).
 *
 *   X: curso C1 activo; aulas A1 y A2. K1 en A1 (tutora T1, con teléfono); K2 en A2.
 *   AD admin. PA de apoyo en A1; P1 profesora en A1; P2 profesora en A2; PC técnico en A1 con la asignación cerrada.
 *   Autorizaciones publicadas: imagen de K1, de K2, del aula A1, del aula A2 y del centro; recogida de K1 y de K2;
 *   salida de un evento de A1 y de uno de A2.
 */

type Cliente = SupabaseClient<Database>
const TEXTO = 'Texto de prueba de la autorización del aula.'
const HOY = '2026-12-18'

describe('La pantalla del aula: cada tarjeta trae solo lo del aula', () => {
  let x: { id: string }
  let c1: { id: string }
  let a1: { id: string }
  let a2: { id: string }
  let ad: TestUser
  let pa: TestUser
  let p1: TestUser
  let p2: TestUser
  let pc: TestUser
  let t1: TestUser
  let k1: TestNino
  let k2: TestNino
  const cli: Record<string, Cliente> = {}
  const aut: Record<string, string> = {}

  const esProfeDeAula = async (c: Cliente, aula: string) => {
    const { data, error } = await c.rpc('es_profe_de_aula', { p_aula_id: aula })
    if (error) throw new Error(`es_profe_de_aula: ${error.message}`)
    return data
  }

  /**
   * Lo que trae LA RED, no lo que sale de la función: un cliente con la sesión de `c` cuyo fetch guarda el cuerpo de
   * cada respuesta de PostgREST. Una consulta que trae el centro y filtra después da la misma salida; aquí no.
   */
  const espiado = async (c: Cliente) => {
    const { data } = await c.auth.getSession()
    const token = data.session?.access_token
    if (!token) throw new Error('espiado: sin sesión')
    const traido: string[] = []
    const espia = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          headers: { Authorization: `Bearer ${token}` },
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
    return { c: espia, traido }
  }
  const conId = (traido: string[], id: string) => traido.filter((t) => t.includes(id))

  async function insertarAut(
    clave: string,
    fila: Database['public']['Tables']['autorizaciones']['Insert']
  ) {
    const { data, error } = await serviceClient
      .from('autorizaciones')
      .insert(fila)
      .select('id')
      .single()
    if (error || !data) throw new Error(`autorización ${clave}: ${error?.message}`)
    aut[clave] = data.id
  }

  beforeAll(async () => {
    x = await createTestCentro('Centro Aula Tarjetas')
    c1 = await createTestCurso(x.id)
    a1 = await createTestAula(x.id, c1.id, 'Aula Demo Tarjetas A1')
    a2 = await createTestAula(x.id, c1.id, 'Aula Demo Tarjetas A2')
    ;[ad, pa, p1, p2, pc, t1] = await Promise.all(
      ['Admin', 'Apoyo', 'Profe Uno', 'Profe Dos', 'Profe Cerrada', 'Tutora Uno'].map((n) =>
        createTestUser({ nombre: `${n} Demo Tarjetas` })
      )
    )
    await asignarRol(ad.id, x.id, 'admin')
    for (const p of [pa, p1, p2, pc]) await asignarRol(p.id, x.id, 'profe')
    await asignarRol(t1.id, x.id, 'tutor_legal')
    const asigPa = await asignarProfeAula(pa.id, a1.id, c1.id)
    await asignarProfeAula(p1.id, a1.id, c1.id)
    await asignarProfeAula(p2.id, a2.id, c1.id)
    const asigPc = await asignarProfeAula(pc.id, a1.id, c1.id)
    for (const [id, cambio] of [
      [asigPa, { tipo_personal_aula: 'apoyo' as const }],
      [asigPc, { tipo_personal_aula: 'tecnico' as const, fecha_fin: '2026-10-01' }],
    ] as const) {
      const r = await serviceClient.from('profes_aulas').update(cambio).eq('id', id)
      if (r.error) throw new Error(r.error.message)
    }

    k1 = await createTestNino(x.id, 'Niño Demo Tarjetas Uno')
    k2 = await createTestNino(x.id, 'Niño Demo Tarjetas Dos')
    await matricular(k1.id, a1.id, c1.id)
    await matricular(k2.id, a2.id, c1.id)
    const ft = await crearFamiliaTutor(k1.familia_id, t1.id)
    const tel = await serviceClient
      .from('familia_tutores')
      .update({ telefono: '600123456' })
      .eq('id', ft)
    if (tel.error) throw new Error(tel.error.message)
    await crearVinculo(k1.id, t1.id, 'tutor_legal_principal')

    // Las plantillas y las instancias.
    const plantilla = async (tipo: 'autorizacion_imagenes' | 'recogida') => {
      const { data, error } = await serviceClient
        .from('autorizaciones')
        .insert({
          centro_id: x.id,
          tipo,
          es_plantilla: true,
          titulo: `Formato ${tipo}`,
          texto: TEXTO,
          texto_version: 'v1',
          texto_definitivo: true,
          estado: 'publicada',
          creado_por: ad.id,
        })
        .select('id')
        .single()
      if (error || !data) throw new Error(`plantilla ${tipo}: ${error?.message}`)
      return data.id
    }
    const plImg = await plantilla('autorizacion_imagenes')
    const plRec = await plantilla('recogida')
    const base = {
      centro_id: x.id,
      es_plantilla: false,
      texto: TEXTO,
      texto_definitivo: true,
      estado: 'publicada' as const,
      creado_por: ad.id,
    }
    const img = { ...base, tipo: 'autorizacion_imagenes' as const, plantilla_id: plImg }
    await insertarAut('imgK1', {
      ...img,
      titulo: 'Imagen K1',
      texto_version: 'v1',
      ambito: 'nino',
      nino_id: k1.id,
    })
    await insertarAut('imgK2', {
      ...img,
      titulo: 'Imagen K2',
      texto_version: 'v1',
      ambito: 'nino',
      nino_id: k2.id,
    })
    await insertarAut('imgA1', {
      ...img,
      titulo: 'Imagen A1',
      texto_version: 'v2',
      ambito: 'aula',
      aula_id: a1.id,
    })
    await insertarAut('imgA2', {
      ...img,
      titulo: 'Imagen A2',
      texto_version: 'v3',
      ambito: 'aula',
      aula_id: a2.id,
    })
    await insertarAut('imgC', {
      ...img,
      titulo: 'Imagen centro',
      texto_version: 'v4',
      ambito: 'centro',
    })
    const rec = {
      ...base,
      tipo: 'recogida' as const,
      plantilla_id: plRec,
      ambito: 'nino' as const,
      texto_version: 'v1',
    }
    await insertarAut('recK1', { ...rec, titulo: 'Recogida K1', nino_id: k1.id })
    await insertarAut('recK2', { ...rec, titulo: 'Recogida K2', nino_id: k2.id })
    for (const [clave, aula] of [
      ['salA1', a1.id],
      ['salA2', a2.id],
    ] as const) {
      const ev = await serviceClient
        .from('eventos')
        .insert({
          centro_id: x.id,
          ambito: 'aula',
          aula_id: aula,
          tipo: 'excursion',
          titulo: clave,
          fecha: HOY,
          creado_por: ad.id,
        })
        .select('id')
        .single()
      if (ev.error || !ev.data) throw new Error(`evento ${clave}: ${ev.error?.message}`)
      await insertarAut(clave, {
        ...base,
        tipo: 'salida',
        titulo: `Salida ${clave}`,
        texto_version: 'v1',
        evento_id: ev.data.id,
      })
    }

    for (const [n, u] of Object.entries({ ad, pa, p1, p2, pc, t1 })) cli[n] = await clientFor(u)
  })

  afterAll(async () => {
    // Las instancias primero, después las plantillas y los eventos: las de aula y centro no cuelgan de un niño.
    const ids = Object.values(aut)
    if (ids.length) await serviceClient.from('autorizaciones').delete().in('id', ids)
    if (x) {
      await serviceClient.from('autorizaciones').delete().eq('centro_id', x.id)
      await serviceClient.from('eventos').delete().eq('centro_id', x.id)
      await deleteTestCentro(x.id)
    }
    for (const u of [ad, pa, p1, p2, pc, t1]) if (u) await deleteTestUser(u.id)
  })

  // ─── Familias ────────────────────────────────────────────────────────────────────────────────
  it('Familias: la de apoyo asignada al aula SÍ las lee, y solo las del aula', async () => {
    expect(await esProfeDeAula(cli.pa!, a1.id)).toBe(true)
    const r = await leerFamiliasDelAula(cli.pa!, a1.id)
    expect(r).toEqual({
      estado: 'ok',
      ninos: [
        {
          id: k1.id,
          nombre: expect.any(String),
          apellidos: expect.any(String),
          tutores: [{ nombre: expect.any(String), parentesco: 'madre', telefono: '600123456' }],
        },
      ],
    })
  })

  it('Familias: la profesora de otra aula del mismo centro NO (42501)', async () => {
    const { data: enCentro } = await cli.p2!.rpc('es_profe_en_centro', { p_centro_id: x.id })
    expect(enCentro).toBe(true)
    expect(await esProfeDeAula(cli.p2!, a1.id)).toBe(false)
    expect(await esProfeDeAula(cli.p2!, a2.id)).toBe(true)
    expect(await leerFamiliasDelAula(cli.p2!, a1.id)).toEqual({ estado: 'no_autorizado' })
    // Y la suya sí, con su niño y sin el de A1.
    const suya = await leerFamiliasDelAula(cli.p2!, a2.id)
    expect(suya.estado === 'ok' && suya.ninos.map((n) => n.id)).toEqual([k2.id])
  })

  it('Familias: con la asignación cerrada NO; la Dirección SÍ; la tutora NO', async () => {
    const { data: enCentro } = await cli.pc!.rpc('es_profe_en_centro', { p_centro_id: x.id })
    expect(enCentro).toBe(true)
    expect(await esProfeDeAula(cli.pc!, a1.id)).toBe(false)
    expect(await leerFamiliasDelAula(cli.pc!, a1.id)).toEqual({ estado: 'no_autorizado' })
    const dir = await leerFamiliasDelAula(cli.ad!, a1.id)
    expect(dir.estado === 'ok' && dir.ninos.map((n) => n.id)).toEqual([k1.id])
    expect(await leerFamiliasDelAula(cli.t1!, a1.id)).toEqual({ estado: 'no_autorizado' })
  })

  it('La tarjeta Familias: la ve quien la base deja leerlas, y nadie más', async () => {
    const { data: enCentro } = await cli.p2!.rpc('es_profe_en_centro', { p_centro_id: x.id })
    expect(enCentro).toBe(true)
    const casos: Array<[string, Cliente, string, boolean]> = [
      ['PA apoyo asignada', cli.pa!, 'profe', true],
      ['P2 de otra aula', cli.p2!, 'profe', false],
      ['PC asignación cerrada', cli.pc!, 'profe', false],
      ['AD Dirección', cli.ad!, 'admin', true],
    ]
    for (const [n, c, rol, ve] of casos) {
      expect(await puedeVerFamiliasDelAula(c, rol, a1.id), n).toBe(ve)
      // La tarjeta sale si y solo si la lectura de Familias deja.
      expect((await leerFamiliasDelAula(c, a1.id)).estado === 'ok', `${n}: lectura`).toBe(ve)
    }
  })

  // ─── Servicios ───────────────────────────────────────────────────────────────────────────────
  it('Servicios: la del aula trae solo los niños del aula; la del centro, los dos', async () => {
    const centro = await leerPaseServicios(cli.p2!, x.id, HOY)
    expect(centro.map((f) => f.ninoId).sort()).toEqual([k1.id, k2.id].sort())
    const aula = await leerPaseServiciosAula(cli.p2!, a1.id, x.id, HOY)
    expect(aula.map((f) => f.ninoId)).toEqual([k1.id])
    const otra = await leerPaseServiciosAula(cli.ad!, a2.id, x.id, HOY)
    expect(otra.map((f) => f.ninoId)).toEqual([k2.id])
  })

  it('Servicios: lo que trae la red para el aula, sin los niños de otra aula', async () => {
    const { c, traido } = await espiado(cli.p2!)
    // Premisa y control del espía: el pase del centro trae a K2 por la red.
    await leerPaseServicios(c, x.id, HOY)
    expect(conId(traido, k2.id).length).toBeGreaterThan(0)
    traido.length = 0
    const aula = await leerPaseServiciosAula(c, a1.id, x.id, HOY)
    expect(aula.map((f) => f.ninoId)).toEqual([k1.id])
    expect(conId(traido, k1.id).length).toBeGreaterThan(0)
    expect(conId(traido, k2.id)).toEqual([])
  })

  // ─── Autorizaciones ──────────────────────────────────────────────────────────────────────────
  it('Autorizaciones: las de K1, de A1, del centro y la salida de A1; ninguna de A2 ni de K2', async () => {
    // Premisa: la Dirección ve las nueve del centro.
    const todas = await cli.ad!.from('autorizaciones').select('id').in('id', Object.values(aut))
    expect(todas.error).toBeNull()
    expect(todas.data).toHaveLength(9)

    const r = await leerAutorizacionesDelAula(cli.ad!, a1.id, x.id)
    const ids = new Set(r.map((a) => a.id))
    for (const c of ['imgK1', 'imgA1', 'imgC', 'recK1', 'salA1'])
      expect(ids.has(aut[c]!), c).toBe(true)
    for (const c of ['imgK2', 'imgA2', 'recK2', 'salA2']) expect(ids.has(aut[c]!), c).toBe(false)
    expect(r).toHaveLength(5)
    // La del centro, con la firma solo de los niños de A1.
    const centro = r.find((a) => a.id === aut.imgC)
    expect(centro?.roster.map((n) => n.nino_id)).toEqual([k1.id])
    expect(centro?.roster[0]?.estado).toBe('pendiente')
  })

  it('Autorizaciones: desde A2, la Dirección ve las de A2 y la del centro con K2, y no las de A1', async () => {
    const r = await leerAutorizacionesDelAula(cli.ad!, a2.id, x.id)
    const ids = new Set(r.map((a) => a.id))
    for (const c of ['imgK2', 'imgA2', 'imgC', 'recK2', 'salA2'])
      expect(ids.has(aut[c]!), c).toBe(true)
    for (const c of ['imgK1', 'imgA1', 'recK1', 'salA1']) expect(ids.has(aut[c]!), c).toBe(false)
    expect(r.find((a) => a.id === aut.imgC)?.roster.map((n) => n.nino_id)).toEqual([k2.id])
  })

  it('Autorizaciones: lo que trae la red para A1, nada de A2 ni de K2', async () => {
    const { c, traido } = await espiado(cli.ad!)
    // Premisa y control del espía: pedidas a pelo, las de A2 y K2 llegan por la red.
    const todas = await c.from('autorizaciones').select('id').in('id', Object.values(aut))
    expect(todas.data).toHaveLength(9)
    expect(conId(traido, aut.imgK2!).length).toBeGreaterThan(0)
    traido.length = 0
    const r = await leerAutorizacionesDelAula(c, a1.id, x.id)
    expect(r).toHaveLength(5)
    expect(conId(traido, aut.imgK1!).length).toBeGreaterThan(0)
    const ajenos = {
      imgK2: aut.imgK2!,
      imgA2: aut.imgA2!,
      recK2: aut.recK2!,
      salA2: aut.salA2!,
      K2: k2.id,
    }
    for (const [n, id] of Object.entries(ajenos)) expect(conId(traido, id), n).toEqual([])
  })
})
