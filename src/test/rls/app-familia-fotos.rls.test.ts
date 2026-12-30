import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  asignarProfeAula,
  asignarRol,
  clientFor,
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
  type TestUser,
} from './setup'

/**
 * Las fotos sin permiso de imagen no llegan a la app de la familia (decisión del 2026-12-30, «ninguna publicación con
 * un niño sin permiso de imagen llega a una pantalla de familia»; spec app-movil-familia.md, comportamiento 3). Por la
 * ruta de verdad (`GET /api/app/v1/familia/fotos`), con el `createClient` real y tokens de la base efímera.
 *
 * En el aula H hay dos publicaciones: una sin etiquetas (el ancla positiva, con su foto en el bucket) y otra con un
 * compañero sin permiso de imagen etiquetado (con su foto también en el bucket, para que una URL firmada fuera posible).
 * Tres sujetos: una familia normal del aula, la profesora-madre con el perfil de familia (su hijo está en H, y ella es
 * profe de H: como profe, la RLS le da las dos) y la profesora-madre con el perfil de profesora todavía puesto. En ninguno llega la del compañero, ni la
 * fila ni su URL; en los dos primeros llega la otra, con su URL firmada.
 */
const IP = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': IP }),
  cookies: async () => {
    throw new Error('cookies() en una petición de la app')
  },
}))

const { POST: entrar } = await import('@/app/api/app/v1/entrar/route')
const { GET: fotos } = await import('@/app/api/app/v1/familia/fotos/route')

const URL_APP = 'http://localhost/api/app/v1'
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0])

function peticion(
  ruta: string,
  o: { token?: string; centro?: string; perfil?: string; cuerpo?: unknown } = {}
) {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (o.token) headers.set('authorization', `Bearer ${o.token}`)
  if (o.centro) headers.set('x-nido-centro', o.centro)
  if (o.perfil) headers.set('x-nido-perfil', o.perfil)
  return new Request(`${URL_APP}/${ruta}`, {
    method: o.cuerpo === undefined ? 'GET' : 'POST',
    headers,
    body: o.cuerpo === undefined ? undefined : JSON.stringify(o.cuerpo),
  })
}

async function tokenDe(u: TestUser): Promise<string> {
  const r = await entrar(peticion('entrar', { cuerpo: { email: u.email, password: u.password } }))
  expect(r.status, `entrar como ${u.email}`).toBe(200)
  return ((await r.json()) as { data: { access_token: string } }).data.access_token
}

interface Publicacion {
  id: string
  media: { url: string | null; urlMiniatura: string | null }[]
}

describe('App de la familia: ninguna foto con un niño sin permiso de imagen llega, ni su URL', () => {
  let centroId: string
  let aulaH: string
  let admin: TestUser
  let profeMadre: TestUser
  let familiaH: TestUser
  let hijo: string
  let companeroSinPermiso: string
  let alumnoH: string
  let pubH: string
  let pubSinPermiso: string
  let rutaH: string
  let rutaSinPermiso: string
  let tProfeMadre: string
  let tFamiliaH: string

  // La base exige la ruta `{centro}/{aula}/{publicación}/{nombre}.jpg` (media_validar_ruta):
  // se compone con el id que acaba de nacer.
  async function publicacion(etiquetado?: string): Promise<{ id: string; ruta: string }> {
    const { data, error } = await serviceClient
      .from('publicaciones')
      .insert({ centro_id: centroId, aula_id: aulaH, autor_id: admin.id, texto: 'Día en el cole' })
      .select('id')
      .single()
    if (error || !data) throw new Error(`publicación: ${error?.message}`)
    const ruta = `${centroId}/${aulaH}/${data.id}/${randomUUID()}.jpg`
    const subida = await serviceClient.storage
      .from('aula-fotos')
      .upload(ruta, JPG, { contentType: 'image/jpeg', upsert: true })
    if (subida.error) throw new Error(`subida: ${subida.error.message}`)
    const m = await serviceClient
      .from('media')
      .insert({
        publicacion_id: data.id,
        centro_id: centroId,
        bucket: 'aula-fotos',
        path: ruta,
        mime: 'image/jpeg',
      })
      .select('id')
      .single()
    if (m.error || !m.data) throw new Error(`media: ${m.error?.message}`)
    if (etiquetado) {
      const e = await serviceClient
        .from('media_etiquetas')
        .insert({ media_id: m.data.id, nino_id: etiquetado, centro_id: centroId })
      if (e.error) throw new Error(`etiqueta: ${e.error.message}`)
    }
    return { id: data.id, ruta }
  }

  beforeAll(async () => {
    centroId = (await createTestCentro('Centro App Fotos')).id
    const cursoId = (await createTestCurso(centroId)).id
    aulaH = (await createTestAula(centroId, cursoId, 'Aula del hijo')).id

    admin = await createTestUser({ nombre: 'Admin App Fotos' })
    profeMadre = await createTestUser({ nombre: 'Profe Madre App Fotos' })
    familiaH = await createTestUser({ nombre: 'Familia Aula H' })
    await asignarRol(admin.id, centroId, 'admin')
    await asignarRol(profeMadre.id, centroId, 'profe')
    await asignarRol(profeMadre.id, centroId, 'tutor_legal')
    await asignarRol(familiaH.id, centroId, 'tutor_legal')
    await asignarProfeAula(profeMadre.id, aulaH, cursoId)

    const permisos = { puede_ver_fotos: true, puede_recibir_mensajes: true }
    hijo = (await createTestNino(centroId, 'Hijo Profe Madre')).id
    await matricular(hijo, aulaH, cursoId)
    await crearVinculo(hijo, profeMadre.id, 'tutor_legal_principal', permisos)
    alumnoH = (await createTestNino(centroId, 'Alumno Aula H')).id
    await matricular(alumnoH, aulaH, cursoId)
    await crearVinculo(alumnoH, familiaH.id, 'tutor_legal_principal', permisos)
    companeroSinPermiso = (await createTestNino(centroId, 'Compañero Sin Permiso')).id
    await matricular(companeroSinPermiso, aulaH, cursoId)
    ;({ id: pubH, ruta: rutaH } = await publicacion())
    ;({ id: pubSinPermiso, ruta: rutaSinPermiso } = await publicacion(companeroSinPermiso))

    tProfeMadre = await tokenDe(profeMadre)
    tFamiliaH = await tokenDe(familiaH)
  }, 120_000)

  afterAll(async () => {
    await serviceClient.storage.from('aula-fotos').remove([rutaH, rutaSinPermiso].filter(Boolean))
    await serviceClient.from('publicaciones').delete().eq('centro_id', centroId)
    if (centroId) await deleteTestCentro(centroId)
    for (const u of [admin, profeMadre, familiaH]) if (u) await deleteTestUser(u.id)
  }, 120_000)

  async function pedirFotos(token: string, perfil?: string) {
    const r = await fotos(peticion('familia/fotos', { token, centro: centroId, perfil }))
    const texto = await r.text()
    return { status: r.status, texto, cuerpo: JSON.parse(texto) as Record<string, unknown> }
  }

  it('premisa: el compañero no tiene permiso de imagen, y la profesora-madre, tutora del hijo y profe de H, lee con la RLS las dos publicaciones', async () => {
    const { data: ninos } = await serviceClient
      .from('ninos')
      .select('id, puede_aparecer_en_fotos')
      .in('id', [companeroSinPermiso])
    expect(ninos).toEqual([{ id: companeroSinPermiso, puede_aparecer_en_fotos: false }])
    // Como profe del centro, la RLS le da más de lo que le toca como familia: sin eso, el cierre no mediría nada.
    const cProfe = await clientFor(profeMadre)
    const { data: esTutora } = await cProfe.rpc('es_tutor_de', { p_nino_id: hijo })
    expect(esTutora).toBe(true)
    const { data: esProfeH } = await cProfe.rpc('es_profe_de_aula', { p_aula_id: aulaH })
    expect(esProfeH).toBe(true)
    const { data: todas } = await cProfe
      .from('publicaciones')
      .select('id')
      .eq('centro_id', centroId)
    expect((todas ?? []).map((p) => p.id).sort()).toEqual([pubH, pubSinPermiso].sort())
  })

  it('una familia normal del aula: llega la del aula con su URL firmada, y la del compañero sin permiso no, ni su URL', async () => {
    const r = await pedirFotos(tFamiliaH)
    expect(r.status).toBe(200)
    const pubs = (r.cuerpo.data as { publicaciones: Publicacion[] }).publicaciones
    expect(pubs.map((p) => p.id)).toEqual([pubH])
    expect(pubs[0]!.media[0]!.url).toContain(rutaH)
    expect(r.texto).not.toContain(pubSinPermiso)
    expect(r.texto).not.toContain(rutaSinPermiso)
  })

  it('la profesora-madre con el perfil de familia: lo mismo, sin lo que la RLS le daría como profe', async () => {
    const r = await pedirFotos(tProfeMadre, 'familia')
    expect(r.status).toBe(200)
    const pubs = (r.cuerpo.data as { publicaciones: Publicacion[] }).publicaciones
    expect(pubs.map((p) => p.id)).toEqual([pubH])
    expect(pubs[0]!.media[0]!.url).toContain(rutaH)
    expect(r.texto).not.toContain(pubSinPermiso)
    expect(r.texto).not.toContain(rutaSinPermiso)
  })

  it('la profesora-madre con el perfil de profesora puesto: 403, y no llega ninguna publicación ni URL', async () => {
    const r = await pedirFotos(tProfeMadre, 'profesora')
    expect(r.status).toBe(403)
    expect(r.cuerpo).toEqual({ success: false, error: 'app.otra_area' })
    expect(r.texto).not.toContain(pubH)
    expect(r.texto).not.toContain(rutaSinPermiso)
  })
})
