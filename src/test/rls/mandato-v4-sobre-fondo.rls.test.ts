import { createHash, randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { subirFondo } from '@/features/plantillas-fondo/lib/subir'
import { BUCKET_PLANTILLAS_FONDO } from '@/shared/lib/adjuntos/storage'
import type { Database } from '@/types/db'

import { comoPostgres } from './documentos-centro-fixture'
import { borrarMandatos } from './mandatos-como-postgres'
import {
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  crearFamiliaTutor,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * El mandato firma sobre el fondo del centro (punto 9, pieza 2; decisiones `2026-12-22-fondo-el-mandato-v4-esta-
 * en-castellano.md` y `2026-12-22-fondo-del-mandato-que-no-se-lee-no-firma.md`), contra la base de verdad y con la
 * función de la app: sin fondo, la v3 en el idioma de la página; con fondo de mandato, la base ACEPTA la plantilla 4
 * en castellano, el fichero del bucket es la plantilla 4 sobre ese fondo, y su sha256 es el del sello.
 *
 * Cada `it` parte del estado que deja el anterior.
 */

const h = vi.hoisted(() => ({ sesion: null as SupabaseClient<Database> | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!h.sesion) throw new Error('test: falta la sesión de quien actúa')
    return h.sesion
  },
}))

const { firmarMandatoDigital, mandatoSeFirmaSobreFondo } =
  await import('@/features/alta/lib/mandato-v3-servidor')
const { generarMandatoPdfV4 } = await import('@/features/alta/lib/mandato-pdf-v4')
const { acreedorDelCentro } = await import('@/features/alta/lib/mandato-v2-servidor')

const BUCKET = 'mandato-sepa'
const IBAN = 'ES9121000418450200051332'
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const A4: [number, number] = [595.28, 841.89]
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

describe('el mandato firma sobre el fondo del centro (punto 9, plantilla 4)', () => {
  let centro: { id: string }
  let familia: string
  let nino: { id: string }
  let admin: TestUser
  let tutora: TestUser
  let cTutora: SupabaseClient<Database>
  let fondo: Uint8Array
  let fondoSha: string
  const usuarios: TestUser[] = []
  const ficheros: string[] = []

  async function firmar() {
    h.sesion = cTutora
    const acreedor = await acreedorDelCentro(cTutora, centro.id)
    if (!acreedor?.cid) throw new Error('test: el centro de prueba no tiene CID')
    return firmarMandatoDigital(cTutora, {
      familiaId: familia,
      centroId: centro.id,
      ninoId: nino.id,
      usuarioId: tutora.id,
      acreedor: { ...acreedor, cid: acreedor.cid },
      iban: IBAN,
      titular: 'Titular Demo',
      titularDocumento: 'X1234567L',
      titularDireccion: 'Calle Demo 1',
      nombreTecleado: 'Titular Demo',
      firmaImagen: PNG,
      // La página en valenciano: con fondo, el documento sigue siendo el del centro, en castellano.
      idioma: 'va',
      ipAddress: null,
      userAgent: 'vitest',
      via: 'registrar',
    })
  }

  const fila = async (id: string) => {
    const { data, error } = await serviceClient
      .from('mandatos_sepa')
      .select(
        'version_canonico, plantilla_pdf_version, documento_idioma, documento_path, documento_sha256, identificador_mandato, fecha_firma'
      )
      .eq('id', id)
      .single()
    if (error) throw new Error(`test: leer el mandato: ${error.message}`)
    ficheros.push(data.documento_path!)
    return data
  }

  const vigente = async () => {
    const r = await serviceClient.rpc('fondo_vigente_mandato', { p_centro_id: centro.id })
    if (r.error) throw new Error(`test: fondo vigente: ${r.error.message}`)
    return (r.data ?? []) as { sha256: string; ruta: string }[]
  }

  beforeAll(async () => {
    centro = await createTestCentro('Mandato v4 fondo')
    const curso = await createTestCurso(centro.id)
    const aula = await createTestAula(centro.id, curso.id)
    nino = await createTestNino(centro.id)
    await matricular(nino.id, aula.id, curso.id)
    // En su alta: el mandato se registra directo (con el alta validada iría a la cola).
    const pend = await serviceClient
      .from('matriculas')
      .update({ estado: 'pendiente' })
      .eq('nino_id', nino.id)
    if (pend.error) throw new Error(`en alta: ${pend.error.message}`)
    const { data: n } = await serviceClient
      .from('ninos')
      .select('familia_id')
      .eq('id', nino.id)
      .single()
    familia = n!.familia_id
    admin = await createTestUser({ nombre: 'Admin Mandato V4' })
    tutora = await createTestUser({ nombre: 'Tutora Mandato V4' })
    usuarios.push(admin, tutora)
    await asignarRol(admin.id, centro.id, 'admin')
    await asignarRol(tutora.id, centro.id, 'tutor_legal')
    await crearVinculo(nino.id, tutora.id, 'tutor_legal_principal', {})
    await crearFamiliaTutor(familia, tutora.id, 'titular')
    cTutora = await clientFor(tutora)
    const doc = await PDFDocument.create()
    doc.setTitle(`Fondo del mandato de ensayo ${randomUUID()}`)
    doc.addPage(A4)
    doc.addPage(A4)
    fondo = await doc.save()
  }, 120_000)

  afterAll(async () => {
    h.sesion = null
    if (ficheros.length > 0) await serviceClient.storage.from(BUCKET).remove(ficheros)
    borrarMandatos('centro_id', centro.id)
    // Los fondos no se borran por la app: la limpieza es de `postgres` con `replica`, solo en la BD efímera.
    comoPostgres(
      `SET session_replication_role = replica;
       DELETE FROM public.plantillas_fondo WHERE centro_id = '${centro.id}';`
    )
    const { data } = await serviceClient.storage
      .from(BUCKET_PLANTILLAS_FONDO)
      .list(`${centro.id}/mandato`)
    const rutas = (data ?? []).map((o) => `${centro.id}/mandato/${o.name}`)
    if (rutas.length) await serviceClient.storage.from(BUCKET_PLANTILLAS_FONDO).remove(rutas)
    await deleteTestCentro(centro.id)
    for (const u of usuarios) await deleteTestUser(u.id)
  }, 120_000)

  it('sin fondo: la v3 con la plantilla 1, en el idioma de la página', async () => {
    // Premisa: el centro no tiene fondo de mandato, y la pantalla no avisaría del castellano.
    expect(await vigente()).toEqual([])
    expect(await mandatoSeFirmaSobreFondo(centro.id)).toBe(false)
    const r = await firmar()
    expect(r.error?.message ?? null).toBeNull()
    const m = await fila(r.mandatoId!)
    expect([m.version_canonico, m.plantilla_pdf_version, m.documento_idioma]).toEqual([3, 1, 'va'])
  })

  it('con fondo: la base acepta la plantilla 4 en castellano, y el fichero es esa plantilla sobre ese fondo', async () => {
    const subido = await subirFondo(await clientFor(admin), serviceClient, {
      centroId: centro.id,
      tipo: 'mandato',
      bytes: fondo,
    })
    if (!subido.ok) throw new Error(`test: subir el fondo: ${subido.error}`)
    fondoSha = subido.data.sha256
    // Premisa: el servidor ve ESE fondo como el vigente, y la pantalla avisaría del castellano.
    expect((await vigente()).map((f) => f.sha256)).toEqual([fondoSha])
    expect(fondoSha).toBe(sha256(fondo))
    expect(await mandatoSeFirmaSobreFondo(centro.id)).toBe(true)

    const r = await firmar()
    expect(r.error?.message ?? null).toBeNull()
    const m = await fila(r.mandatoId!)
    expect([m.version_canonico, m.plantilla_pdf_version, m.documento_idioma]).toEqual([3, 4, 'es'])

    const { data: blob, error } = await serviceClient.storage
      .from(BUCKET)
      .download(m.documento_path!)
    expect(error?.message ?? null).toBeNull()
    const guardado = new Uint8Array(await blob!.arrayBuffer())
    expect(sha256(guardado)).toBe(m.documento_sha256)
    expect((await PDFDocument.load(guardado)).getPageCount()).toBe(2)

    // El mismo fichero sale de la plantilla 4 con los datos de la fila y el fondo subido.
    const acreedor = await acreedorDelCentro(cTutora, centro.id)
    const recompuesto = await generarMandatoPdfV4(
      {
        identificadorMandato: m.identificador_mandato,
        iban: IBAN,
        titular: 'Titular Demo',
        titularDocumento: 'X1234567L',
        titularDireccion: 'Calle Demo 1',
        acreedorDireccion: acreedor!.direccion,
        acreedorCid: acreedor!.cid!,
        firmaDataUrl: PNG,
        fechaFirmaIso: m.fecha_firma!,
        nombreTecleado: 'Titular Demo',
      },
      fondo
    )
    expect(sha256(recompuesto)).toBe(m.documento_sha256)
  })
})
