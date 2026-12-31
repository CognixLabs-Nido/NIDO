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
 * Los cuatro cierres de página, por la app (spec app-movil-familia.md, comportamiento 2; decisión del 2026-12-28, «la
 * profesora que es madre en su mismo centro entra como familia»). Por las rutas de verdad de `/api/app/v1/familia`,
 * con el `createClient` real y tokens de la base efímera: el informe (y su PDF), la autorización, la ficha del niño y
 * el calendario (la lista del mes y el detalle del evento).
 *
 * El montaje es el de `profe-madre.rls.test.ts`: un centro, el aula P (la suya, como profe) y el aula H (la de su
 * hijo). La RLS le da la unión de sus permisos: lo de su aula y lo de su hijo. La premisa se afirma primero con su
 * sesión, sin acotar (si la RLS no le diera lo del alumno, el cierre no tendría nada que quitar y el test no mediría
 * nada). Con el perfil de familia, la app le enseña lo de su hijo y no lo del alumno: 404 `app.no_encontrado`.
 *
 * El control positivo: la familia del alumno abre lo del alumno por las mismas rutas. Sin él, un 404 podría ser una
 * ruta rota para todos.
 */
const IP = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': IP }),
  cookies: async () => {
    throw new Error('cookies() en una petición de la app')
  },
}))

const { POST: entrar } = await import('@/app/api/app/v1/entrar/route')
const rutas = {
  informe: (await import('@/app/api/app/v1/familia/informes/[id]/route')).GET,
  pdf: (await import('@/app/api/app/v1/familia/informes/[id]/pdf/route')).GET,
  autorizacion: (await import('@/app/api/app/v1/familia/autorizaciones/[id]/route')).GET,
  nino: (await import('@/app/api/app/v1/familia/nino/[id]/route')).GET,
  calendario: (await import('@/app/api/app/v1/familia/calendario/route')).GET,
  evento: (await import('@/app/api/app/v1/familia/calendario/evento/[id]/route')).GET,
}

const URL_APP = 'http://localhost/api/app/v1'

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

type RutaConId = (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>

describe('App de la familia: la profesora-madre abre lo de su hijo y no lo de su alumno, en los cuatro cierres', () => {
  let centroId: string
  let cursoId: string
  let aulaP: string
  let aulaH: string
  let admin: TestUser
  let profeMadre: TestUser
  let familiaP: TestUser
  let hijo: string
  let alumnoP: string
  let informeHijo: string
  let informeAlumno: string
  let autHijo: string
  let autAlumno: string
  let eventoP: string
  let eventoH: string
  let tProfeMadre: string
  let tFamiliaP: string

  async function informe(nino: string, plantilla: string): Promise<string> {
    const { data, error } = await serviceClient
      .from('informes_evolucion')
      .insert({
        centro_id: centroId,
        curso_academico_id: cursoId,
        nino_id: nino,
        plantilla_id: plantilla,
        creado_por: admin.id,
        periodo: 'trimestre_1',
        estructura_snapshot: [],
        estado: 'publicado',
        publicado_at: new Date().toISOString(),
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`informe: ${error?.message}`)
    return data.id
  }

  async function recogida(nino: string, plantilla: string): Promise<string> {
    const { data, error } = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: centroId,
        tipo: 'recogida',
        es_plantilla: false,
        titulo: 'Autorización de prueba',
        texto: 'Texto de prueba de la autorización, definitivo para el test.',
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: admin.id,
        ambito: 'nino',
        nino_id: nino,
        plantilla_id: plantilla,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`autorización: ${error?.message}`)
    return data.id
  }

  async function evento(aula: string): Promise<string> {
    const { data, error } = await serviceClient
      .from('eventos')
      .insert({
        centro_id: centroId,
        creado_por: admin.id,
        ambito: 'aula',
        aula_id: aula,
        tipo: 'otro',
        titulo: 'Evento del aula',
        fecha: '2099-06-10',
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`evento: ${error?.message}`)
    return data.id
  }

  beforeAll(async () => {
    centroId = (await createTestCentro('Centro App Profe Madre')).id
    cursoId = (await createTestCurso(centroId)).id
    aulaP = (await createTestAula(centroId, cursoId, 'Aula de la profe')).id
    aulaH = (await createTestAula(centroId, cursoId, 'Aula del hijo')).id

    admin = await createTestUser({ nombre: 'Admin App Profe Madre' })
    profeMadre = await createTestUser({ nombre: 'Profe Madre App' })
    familiaP = await createTestUser({ nombre: 'Familia Aula P App' })
    await asignarRol(admin.id, centroId, 'admin')
    await asignarRol(profeMadre.id, centroId, 'profe')
    await asignarRol(profeMadre.id, centroId, 'tutor_legal')
    await asignarRol(familiaP.id, centroId, 'tutor_legal')
    await asignarProfeAula(profeMadre.id, aulaP, cursoId)

    const permisos = {
      puede_ver_fotos: true,
      puede_recibir_mensajes: true,
      puede_firmar_autorizaciones: true,
    }
    hijo = (await createTestNino(centroId, 'Hijo Profe Madre App')).id
    await matricular(hijo, aulaH, cursoId)
    await crearVinculo(hijo, profeMadre.id, 'tutor_legal_principal', permisos)
    alumnoP = (await createTestNino(centroId, 'Alumno Aula P App')).id
    await matricular(alumnoP, aulaP, cursoId)
    await crearVinculo(alumnoP, familiaP.id, 'tutor_legal_principal', permisos)

    const { data: plantilla, error: pErr } = await serviceClient
      .from('plantillas_informe')
      .insert({ centro_id: centroId, creado_por: admin.id, titulo: 'Plantilla App Profe Madre' })
      .select('id')
      .single()
    if (pErr || !plantilla) throw new Error(`plantilla: ${pErr?.message}`)
    informeHijo = await informe(hijo, plantilla.id)
    informeAlumno = await informe(alumnoP, plantilla.id)

    const { data: pRecogida, error: rErr } = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: centroId,
        tipo: 'recogida',
        es_plantilla: true,
        titulo: 'Plantilla recogida',
        texto: 'Texto de prueba de la plantilla, definitivo para el test.',
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: admin.id,
      })
      .select('id')
      .single()
    if (rErr || !pRecogida) throw new Error(`plantilla de recogida: ${rErr?.message}`)
    autHijo = await recogida(hijo, pRecogida.id)
    autAlumno = await recogida(alumnoP, pRecogida.id)

    eventoP = await evento(aulaP)
    eventoH = await evento(aulaH)

    tProfeMadre = await tokenDe(profeMadre)
    tFamiliaP = await tokenDe(familiaP)
  }, 120_000)

  afterAll(async () => {
    await serviceClient.from('eventos').delete().eq('centro_id', centroId)
    if (centroId) await deleteTestCentro(centroId)
    for (const u of [admin, profeMadre, familiaP]) if (u) await deleteTestUser(u.id)
  }, 120_000)

  function pedir(ruta: RutaConId, camino: string, id: string, token: string) {
    // El perfil lo elige quien tiene dos: la familia del alumno no manda ninguno, como la app.
    const perfil = token === tProfeMadre ? 'familia' : undefined
    return ruta(peticion(camino, { token, centro: centroId, perfil }), {
      params: Promise.resolve({ id }),
    })
  }

  async function estado(ruta: RutaConId, camino: string, id: string, token: string) {
    const r = await pedir(ruta, camino, id, token)
    return { status: r.status, texto: await r.text() }
  }

  it('premisa: la RLS le da, con su sesión, el informe, la autorización, la ficha y el evento de su alumno', async () => {
    const c = await clientFor(profeMadre)
    const { data: esProfe } = await c.rpc('es_profe_de_aula', { p_aula_id: aulaP })
    expect(esProfe).toBe(true)
    const { data: esTutora } = await c.rpc('es_tutor_de', { p_nino_id: hijo })
    expect(esTutora).toBe(true)
    const inf = await c.from('informes_evolucion').select('id').eq('id', informeAlumno)
    expect(inf.data?.map((f) => f.id)).toEqual([informeAlumno])
    const aut = await c.from('autorizaciones').select('id').eq('id', autAlumno)
    expect(aut.data?.map((f) => f.id)).toEqual([autAlumno])
    const nino = await c.from('ninos').select('id').eq('id', alumnoP)
    expect(nino.data?.map((f) => f.id)).toEqual([alumnoP])
    const ev = await c.from('eventos').select('id').eq('id', eventoP)
    expect(ev.data?.map((f) => f.id)).toEqual([eventoP])
  })

  it('el informe: el de su hijo, 200; el de su alumno, 404', async () => {
    const h = await estado(
      rutas.informe,
      `familia/informes/${informeHijo}`,
      informeHijo,
      tProfeMadre
    )
    expect(h.status, h.texto).toBe(200)
    expect(h.texto).toContain(informeHijo)
    const a = await estado(
      rutas.informe,
      `familia/informes/${informeAlumno}`,
      informeAlumno,
      tProfeMadre
    )
    expect(a.status).toBe(404)
    expect(JSON.parse(a.texto)).toEqual({ success: false, error: 'app.no_encontrado' })
  })

  it('el PDF del informe: el de su hijo sale en PDF; el de su alumno, 404 sin bytes', async () => {
    const h = await pedir(
      rutas.pdf,
      `familia/informes/${informeHijo}/pdf`,
      informeHijo,
      tProfeMadre
    )
    expect(h.status).toBe(200)
    expect(h.headers.get('content-type')).toBe('application/pdf')
    expect(
      Buffer.from(await h.arrayBuffer())
        .subarray(0, 5)
        .toString()
    ).toBe('%PDF-')
    const a = await pedir(
      rutas.pdf,
      `familia/informes/${informeAlumno}/pdf`,
      informeAlumno,
      tProfeMadre
    )
    expect(a.status).toBe(404)
    expect(a.headers.get('content-type')).not.toBe('application/pdf')
  })

  it('la autorización: la de su hijo, 200; la de su alumno, 404', async () => {
    const h = await estado(
      rutas.autorizacion,
      `familia/autorizaciones/${autHijo}`,
      autHijo,
      tProfeMadre
    )
    expect(h.status, h.texto).toBe(200)
    expect(h.texto).toContain(autHijo)
    const a = await estado(
      rutas.autorizacion,
      `familia/autorizaciones/${autAlumno}`,
      autAlumno,
      tProfeMadre
    )
    expect(a.status).toBe(404)
    expect(JSON.parse(a.texto)).toEqual({ success: false, error: 'app.no_encontrado' })
  })

  it('la ficha del niño: la de su hijo, 200; la de su alumno, 404', async () => {
    const h = await estado(rutas.nino, `familia/nino/${hijo}`, hijo, tProfeMadre)
    expect(h.status, h.texto).toBe(200)
    expect(h.texto).toContain(hijo)
    const a = await estado(rutas.nino, `familia/nino/${alumnoP}`, alumnoP, tProfeMadre)
    expect(a.status).toBe(404)
    expect(JSON.parse(a.texto)).toEqual({ success: false, error: 'app.no_encontrado' })
  })

  it('el calendario del mes: trae el evento del aula de su hijo y no el de su aula', async () => {
    const r = await rutas.calendario(
      peticion('familia/calendario?anio=2099&mes=6', {
        token: tProfeMadre,
        centro: centroId,
        perfil: 'familia',
      })
    )
    const texto = await r.text()
    expect(r.status, texto).toBe(200)
    const eventos = (JSON.parse(texto) as { data: { eventos: { id: string }[] } }).data.eventos
    expect(eventos.map((e) => e.id)).toEqual([eventoH])
    expect(texto).not.toContain(eventoP)
  })

  // Aparte de la lista: el cierre del detalle es otra línea, y un rojo en la lista no dejaría correr este.
  it('el detalle del evento: el del aula de su hijo, 200; el de su aula, 404', async () => {
    const h = await estado(
      rutas.evento,
      `familia/calendario/evento/${eventoH}`,
      eventoH,
      tProfeMadre
    )
    expect(h.status, h.texto).toBe(200)
    const a = await estado(
      rutas.evento,
      `familia/calendario/evento/${eventoP}`,
      eventoP,
      tProfeMadre
    )
    expect(a.status).toBe(404)
    expect(JSON.parse(a.texto)).toEqual({ success: false, error: 'app.no_encontrado' })
  })

  it('control positivo: la familia del alumno abre por las mismas rutas lo que a la profesora-madre se le niega', async () => {
    const inf = await estado(
      rutas.informe,
      `familia/informes/${informeAlumno}`,
      informeAlumno,
      tFamiliaP
    )
    expect(inf.status, inf.texto).toBe(200)
    const pdf = await pedir(
      rutas.pdf,
      `familia/informes/${informeAlumno}/pdf`,
      informeAlumno,
      tFamiliaP
    )
    expect(pdf.status).toBe(200)
    expect(pdf.headers.get('content-type')).toBe('application/pdf')
    const aut = await estado(
      rutas.autorizacion,
      `familia/autorizaciones/${autAlumno}`,
      autAlumno,
      tFamiliaP
    )
    expect(aut.status, aut.texto).toBe(200)
    const nino = await estado(rutas.nino, `familia/nino/${alumnoP}`, alumnoP, tFamiliaP)
    expect(nino.status, nino.texto).toBe(200)
    const ev = await estado(
      rutas.evento,
      `familia/calendario/evento/${eventoP}`,
      eventoP,
      tFamiliaP
    )
    expect(ev.status, ev.texto).toBe(200)
  })
})
