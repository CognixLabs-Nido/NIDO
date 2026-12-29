import { randomUUID } from 'crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import {
  asignarProfeAula,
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
 * La profesora que es madre en su mismo centro, con el perfil de familia (decisiones del 2026-12-28, «la profesora que
 * es madre en su mismo centro entra como familia», «las 8 consultas de familia se cierran en el mismo PR» y «las
 * comunicaciones con el perfil de familia»).
 *
 * La RLS no sabe con qué sombrero entra: le da la unión de sus permisos, lo de su aula (como profe) y lo de su hijo
 * (como madre). Cada caso afirma primero esa premisa con su sesión, sin acotar (si la RLS no le diera lo del aula, el
 * cierre no tendría nada que quitar y el test no mediría nada), y después lo que la consulta de la familia le enseña:
 * solo lo de su hijo y del aula de su hijo.
 *
 * El montaje: un centro, el aula P (la suya, como profe) y el aula H (la de su hijo). En P, un alumno SIN permiso de
 * imagen etiquetado en una foto: a las familias esa publicación se les oculta, y a ella como familia también.
 *
 * El perfil lo elige la cookie `nido_perfil` (aquí, `cookies()` de `next/headers`); `createClient` da su sesión.
 */

const sesion = vi.hoisted(() => ({
  actual: null as SupabaseClient<Database> | null,
  perfil: undefined as string | undefined,
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('test: falta la sesión de quien actúa')
    return sesion.actual
  },
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (nombre: string) =>
      nombre === 'nido_perfil' && sesion.perfil !== undefined
        ? { value: sesion.perfil }
        : undefined,
    getAll: () => [],
  }),
  headers: async () => new Headers(),
}))

const { ambitoFamiliar } = await import('@/features/centros/contexto/ambito-familiar')
const { getPublicacionesFamilia } =
  await import('@/features/fotos/queries/get-publicaciones-familia')
const { getInformesPublicadosFamilia } =
  await import('@/features/informes/queries/get-informes-familia')
const { getAutorizacionesFamilia } =
  await import('@/features/autorizaciones/queries/get-autorizaciones-familia')
const { getAvisosInicio } = await import('@/features/notificaciones/queries/get-avisos-inicio')
const { getAnunciosDelUsuario } = await import('@/features/messaging/queries/get-anuncios')
const { getAnuncioDetalle } = await import('@/features/messaging/queries/get-anuncio-detalle')
const { getConversacionDetalle } =
  await import('@/features/messaging/queries/get-conversacion-detalle')
const { countNoLeidos } = await import('@/features/messaging/queries/count-no-leidos')
const { getRecordatoriosPendientesDeUsuario } =
  await import('@/features/recordatorios/queries/get-recordatorios-usuario')
const { contarRecordatoriosPendientes } =
  await import('@/features/recordatorios/queries/contar-pendientes')
const { getCitasRango } = await import('@/features/agenda/queries/get-citas-rango')
const { contarInvitacionesPendientes } =
  await import('@/features/agenda/queries/contar-invitaciones-pendientes')

const ids = (filas: readonly { id: string }[]) => filas.map((f) => f.id).sort()

describe('La profesora-madre con el perfil de familia: lo de su hijo, no lo de su aula', () => {
  let centroId: string
  let cursoId: string
  let aulaP: string // la suya, como profe
  let aulaH: string // la de su hijo
  let admin: TestUser
  let profeMadre: TestUser
  let familiaP: TestUser // la familia de un alumno de P, sin otro rol: la regla de siempre
  let cProfeMadre: SupabaseClient<Database>
  let cFamiliaP: SupabaseClient<Database>
  let hijo: string // de la profe-madre, en H
  let alumnoSinPermiso: string // en P, sin permiso de imagen
  let alumnoP: string // en P, hijo de familiaP, con permiso

  // Las filas, una de cada lado.
  let pubP: string // P, sin etiquetas: del aula de ella
  let pubPSinPermiso: string // P, con el alumno sin permiso etiquetado
  let pubH: string // H, la del aula de su hijo
  let informeHijo: string
  let informeAlumno: string
  let autHijo: string
  let autAlumno: string
  let autAulaP: string
  let anuncioP: string
  let anuncioH: string
  let anuncioCentro: string
  let convHijo: string
  let convAlumno: string
  let recAulaP: string
  let recAulaH: string
  let recAlumno: string
  let recHijo: string
  let citaAlumno: string
  let citaHijo: string

  async function publicacion(aula: string, etiquetado?: string): Promise<string> {
    const { data, error } = await serviceClient
      .from('publicaciones')
      .insert({ centro_id: centroId, aula_id: aula, autor_id: admin.id, texto: 'Día en el cole' })
      .select('id')
      .single()
    if (error || !data) throw new Error(`publicación: ${error?.message}`)
    if (etiquetado) {
      const m = await serviceClient
        .from('media')
        .insert({
          publicacion_id: data.id,
          centro_id: centroId,
          bucket: 'aula-fotos',
          path: `${centroId}/${aula}/${data.id}/${randomUUID()}.jpg`,
          mime: 'image/jpeg',
        })
        .select('id')
        .single()
      if (m.error || !m.data) throw new Error(`media: ${m.error?.message}`)
      const e = await serviceClient
        .from('media_etiquetas')
        .insert({ media_id: m.data.id, nino_id: etiquetado, centro_id: centroId })
      if (e.error) throw new Error(`etiqueta: ${e.error.message}`)
    }
    return data.id
  }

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

  // Una instancia cuelga de su plantilla publicada (`autorizaciones_tipo_coherencia`): por niño, una recogida; por aula,
  // solo cabe la de imagen, sin firmar (no da permiso de imagen a nadie). La audiencia va por el ámbito, no por el tipo.
  async function plantillaAutorizacion(
    tipo: 'recogida' | 'autorizacion_imagenes'
  ): Promise<string> {
    const { data, error } = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: centroId,
        tipo,
        es_plantilla: true,
        titulo: `Plantilla ${tipo}`,
        texto: 'Texto de prueba de la plantilla, definitivo para el test.',
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: admin.id,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`plantilla de autorización: ${error?.message}`)
    return data.id
  }

  async function autorizacion(
    ambito:
      | { ambito: 'nino'; nino_id: string; plantilla_id: string }
      | { ambito: 'aula'; aula_id: string; plantilla_id: string }
  ): Promise<string> {
    const { data, error } = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: centroId,
        tipo: ambito.ambito === 'nino' ? 'recogida' : 'autorizacion_imagenes',
        es_plantilla: false,
        titulo: 'Autorización de prueba',
        texto: 'Texto de prueba de la autorización, definitivo para el test.',
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: admin.id,
        ...ambito,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`autorización: ${error?.message}`)
    return data.id
  }

  async function anuncio(a: { ambito: 'centro' } | { ambito: 'aula'; aula_id: string }) {
    const { data, error } = await serviceClient
      .from('anuncios')
      .insert({ centro_id: centroId, autor_id: admin.id, titulo: 'Anuncio', contenido: 'x', ...a })
      .select('id')
      .single()
    if (error || !data) throw new Error(`anuncio: ${error?.message}`)
    return data.id
  }

  async function conversacion(nino: string): Promise<string> {
    const { data, error } = await serviceClient
      .from('conversaciones')
      .insert({ centro_id: centroId, nino_id: nino, tipo_conversacion: 'profe_familia' })
      .select('id')
      .single()
    if (error || !data) throw new Error(`conversación: ${error?.message}`)
    const m = await serviceClient
      .from('mensajes')
      .insert({ conversacion_id: data.id, autor_id: admin.id, contenido: 'Hola' })
    if (m.error) throw new Error(`mensaje: ${m.error.message}`)
    return data.id
  }

  async function recordatorio(
    d:
      | { destinatario: 'familias_aula'; aula_id: string }
      | { destinatario: 'familia_individual'; nino_id: string }
  ): Promise<string> {
    const { data, error } = await serviceClient
      .from('recordatorios')
      .insert({ centro_id: centroId, creado_por: admin.id, titulo: 'Recordatorio', ...d })
      .select('id')
      .single()
    if (error || !data) throw new Error(`recordatorio: ${error?.message}`)
    return data.id
  }

  async function cita(nino: string): Promise<string> {
    const { data, error } = await serviceClient
      .from('citas')
      .insert({
        centro_id: centroId,
        organizador_id: admin.id,
        tipo: 'reunion_familia',
        titulo: 'Tutoría',
        fecha: '2099-06-01',
        hora_inicio: '10:00',
        nino_id: nino,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`cita: ${error?.message}`)
    const inv = await serviceClient
      .from('cita_invitados')
      .insert({ cita_id: data.id, centro_id: centroId, usuario_id: profeMadre.id })
    if (inv.error) throw new Error(`invitada: ${inv.error.message}`)
    return data.id
  }

  beforeAll(async () => {
    const centro = await createTestCentro('Centro Profe Madre')
    centroId = centro.id
    cursoId = (await createTestCurso(centroId)).id
    aulaP = (await createTestAula(centroId, cursoId, 'Aula de la profe')).id
    aulaH = (await createTestAula(centroId, cursoId, 'Aula del hijo')).id

    admin = await createTestUser({ nombre: 'Admin Profe Madre' })
    profeMadre = await createTestUser({ nombre: 'Profe Madre' })
    familiaP = await createTestUser({ nombre: 'Familia Aula P' })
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
    hijo = (await createTestNino(centroId, 'Hijo Profe Madre')).id
    await matricular(hijo, aulaH, cursoId)
    await crearVinculo(hijo, profeMadre.id, 'tutor_legal_principal', permisos)

    alumnoSinPermiso = (await createTestNino(centroId, 'Alumno Sin Permiso')).id
    await matricular(alumnoSinPermiso, aulaP, cursoId)
    alumnoP = (await createTestNino(centroId, 'Alumno Aula P')).id
    await matricular(alumnoP, aulaP, cursoId)
    await crearVinculo(alumnoP, familiaP.id, 'tutor_legal_principal', permisos)

    pubP = await publicacion(aulaP)
    pubPSinPermiso = await publicacion(aulaP, alumnoSinPermiso)
    pubH = await publicacion(aulaH)

    const { data: plantilla, error: pErr } = await serviceClient
      .from('plantillas_informe')
      .insert({ centro_id: centroId, creado_por: admin.id, titulo: 'Plantilla Profe Madre' })
      .select('id')
      .single()
    if (pErr || !plantilla) throw new Error(`plantilla: ${pErr?.message}`)
    informeHijo = await informe(hijo, plantilla.id)
    informeAlumno = await informe(alumnoP, plantilla.id)

    const plantillaRecogida = await plantillaAutorizacion('recogida')
    const plantillaImagen = await plantillaAutorizacion('autorizacion_imagenes')
    autHijo = await autorizacion({ ambito: 'nino', nino_id: hijo, plantilla_id: plantillaRecogida })
    autAlumno = await autorizacion({
      ambito: 'nino',
      nino_id: alumnoP,
      plantilla_id: plantillaRecogida,
    })
    autAulaP = await autorizacion({ ambito: 'aula', aula_id: aulaP, plantilla_id: plantillaImagen })

    anuncioP = await anuncio({ ambito: 'aula', aula_id: aulaP })
    anuncioH = await anuncio({ ambito: 'aula', aula_id: aulaH })
    anuncioCentro = await anuncio({ ambito: 'centro' })

    convHijo = await conversacion(hijo)
    convAlumno = await conversacion(alumnoP)

    recAulaP = await recordatorio({ destinatario: 'familias_aula', aula_id: aulaP })
    recAulaH = await recordatorio({ destinatario: 'familias_aula', aula_id: aulaH })
    recAlumno = await recordatorio({ destinatario: 'familia_individual', nino_id: alumnoP })
    recHijo = await recordatorio({ destinatario: 'familia_individual', nino_id: hijo })

    citaAlumno = await cita(alumnoP)
    citaHijo = await cita(hijo)

    cProfeMadre = await clientFor(profeMadre)
    cFamiliaP = await clientFor(familiaP)
  }, 120_000)

  afterAll(async () => {
    sesion.actual = null
    sesion.perfil = undefined
    await serviceClient.from('citas').delete().eq('centro_id', centroId)
    await serviceClient.from('recordatorios').delete().eq('centro_id', centroId)
    await serviceClient.from('publicaciones').delete().eq('centro_id', centroId)
    if (centroId) await deleteTestCentro(centroId)
    for (const u of [admin, profeMadre, familiaP]) if (u) await deleteTestUser(u.id)
  }, 120_000)

  /** Actúa la profe-madre con el perfil de familia. */
  function comoFamilia() {
    sesion.actual = cProfeMadre
    sesion.perfil = 'familia'
  }

  it('premisa: es profe de P y tutora legal de su hijo en H, y el alumno de P no tiene permiso de imagen', async () => {
    const { data: roles } = await serviceClient
      .from('roles_usuario')
      .select('rol')
      .eq('usuario_id', profeMadre.id)
      .eq('centro_id', centroId)
      .is('deleted_at', null)
    expect((roles ?? []).map((r) => r.rol).sort()).toEqual(['profe', 'tutor_legal'])
    const { data: esProfe } = await cProfeMadre.rpc('es_profe_de_aula', { p_aula_id: aulaP })
    expect(esProfe).toBe(true)
    const { data: esTutora } = await cProfeMadre.rpc('es_tutor_de', { p_nino_id: hijo })
    expect(esTutora).toBe(true)
    const { data: sinPermiso } = await serviceClient
      .from('ninos')
      .select('puede_aparecer_en_fotos')
      .eq('id', alumnoSinPermiso)
      .single()
    expect(sinPermiso?.puede_aparecer_en_fotos).toBe(false)
  })

  it('fotos: la RLS le da las tres; como familia, solo la del aula de su hijo, nunca la del niño sin permiso', async () => {
    const { data: todas } = await cProfeMadre
      .from('publicaciones')
      .select('id')
      .eq('centro_id', centroId)
    expect(ids(todas ?? [])).toEqual([pubP, pubPSinPermiso, pubH].sort())
    comoFamilia()
    expect(ids(await getPublicacionesFamilia(await ambitoFamiliar(centroId)))).toEqual([pubH])
  })

  it('fotos: para una familia sin otro rol, la función da lo mismo que la RLS (sin la del niño sin permiso)', async () => {
    const { data: rls } = await cFamiliaP
      .from('publicaciones')
      .select('id')
      .eq('centro_id', centroId)
    // Premisa: la RLS de la familia ya oculta la del niño sin permiso y le da la otra de su aula.
    expect(ids(rls ?? [])).toEqual([pubP])
    const { data: fn, error } = await cFamiliaP.rpc('publicaciones_de_la_familia', {
      p_centro_id: centroId,
      p_limite: 200,
    })
    expect(error).toBeNull()
    expect([...(fn ?? [])].sort()).toEqual([pubP])
    sesion.actual = cFamiliaP
    sesion.perfil = undefined
    expect(ids(await getPublicacionesFamilia(await ambitoFamiliar(centroId)))).toEqual([pubP])
  })

  it('informes: la RLS le da el de su alumno; como familia, solo el de su hijo', async () => {
    const { data: todos } = await cProfeMadre
      .from('informes_evolucion')
      .select('id')
      .eq('centro_id', centroId)
      .eq('estado', 'publicado')
    expect(ids(todos ?? [])).toEqual([informeHijo, informeAlumno].sort())
    comoFamilia()
    const enFamilia = await getInformesPublicadosFamilia(await ambitoFamiliar(centroId))
    expect(enFamilia.map((n) => n.ninoId)).toEqual([hijo])
  })

  it('autorizaciones: la RLS le da la de su alumno y la de su aula; como familia, solo la de su hijo', async () => {
    const { data: todas } = await cProfeMadre
      .from('autorizaciones')
      .select('id')
      .eq('centro_id', centroId)
      .eq('es_plantilla', false)
    expect(ids(todas ?? [])).toEqual([autHijo, autAlumno, autAulaP].sort())
    comoFamilia()
    expect(ids(await getAutorizacionesFamilia(await ambitoFamiliar(centroId)))).toEqual([autHijo])
  })

  it('avisos del Inicio de la familia: informes y fotos, contados solo sobre lo de su hijo', async () => {
    comoFamilia()
    const avisos = await getAvisosInicio('tutor_legal', centroId)
    expect(avisos.informesNuevos).toBe(1)
    expect(avisos.fotosNuevas).toBe(1)
  })

  it('anuncios: la RLS le da el de su aula; como familia, el del centro y el del aula de su hijo', async () => {
    const { data: todos } = await cProfeMadre
      .from('anuncios')
      .select('id')
      .eq('centro_id', centroId)
    expect(ids(todos ?? [])).toEqual([anuncioP, anuncioH, anuncioCentro].sort())
    comoFamilia()
    expect(ids(await getAnunciosDelUsuario(centroId))).toEqual([anuncioH, anuncioCentro].sort())
    expect(await getAnuncioDetalle(anuncioP, centroId)).toBeNull()
    expect((await getAnuncioDetalle(anuncioH, centroId))?.id).toBe(anuncioH)
  })

  it('anuncios: con el perfil de profesora, los ve todos, como siempre', async () => {
    sesion.actual = cProfeMadre
    sesion.perfil = 'profesora'
    expect(ids(await getAnunciosDelUsuario(centroId))).toEqual(
      [anuncioP, anuncioH, anuncioCentro].sort()
    )
  })

  it('conversaciones: la RLS le da la de su alumno; como familia, se abre la de su hijo y no la del alumno', async () => {
    const { data: todas } = await cProfeMadre
      .from('conversaciones')
      .select('id')
      .eq('centro_id', centroId)
    expect(ids(todas ?? [])).toEqual([convHijo, convAlumno].sort())
    comoFamilia()
    expect((await getConversacionDetalle(convHijo, centroId))?.header.id).toBe(convHijo)
    expect(await getConversacionDetalle(convAlumno, centroId)).toBeNull()
  })

  it('no leídos: como familia cuenta la conversación de su hijo y no la del alumno', async () => {
    sesion.actual = cProfeMadre
    sesion.perfil = 'profesora'
    const comoProfe = await countNoLeidos(centroId)
    comoFamilia()
    const comoMadre = await countNoLeidos(centroId)
    // Premisa: como profe le cuentan las dos conversaciones y los tres anuncios (nada leído, todo de la admin).
    expect(comoProfe).toEqual({ conversaciones: 2, anuncios: 3, total: 5 })
    expect(comoMadre).toEqual({ conversaciones: 1, anuncios: 2, total: 3 })
  })

  it('recordatorios: la RLS le da los de su aula y su alumno; como familia, los de su hijo y el aula de su hijo', async () => {
    const { data: todos } = await cProfeMadre
      .from('recordatorios')
      .select('id')
      .eq('centro_id', centroId)
    expect(ids(todos ?? [])).toEqual([recAulaP, recAulaH, recAlumno, recHijo].sort())
    comoFamilia()
    expect(ids(await getRecordatoriosPendientesDeUsuario(centroId))).toEqual(
      [recAulaH, recHijo].sort()
    )
    expect(await contarRecordatoriosPendientes(centroId)).toBe(2)
  })

  it('citas: invitada a las dos; como familia, la de su hijo', async () => {
    const { data: todas } = await cProfeMadre.from('citas').select('id').eq('centro_id', centroId)
    expect(ids(todas ?? [])).toEqual([citaAlumno, citaHijo].sort())
    comoFamilia()
    expect(ids(await getCitasRango(centroId, '2099-01-01', '2099-12-31'))).toEqual([citaHijo])
    expect(await contarInvitacionesPendientes(centroId)).toBe(1)
  })
})
