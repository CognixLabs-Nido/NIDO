import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { componerFichaFirmada } from '@/features/alta/lib/ficha-pdf'
import { copiaFichaFirmadaSchema } from '@/features/alta/lib/ficha-pdf/tipos'
import { bajarFondoDeFirma } from '@/features/plantillas-fondo/lib/bajar-fondo-de-firma'
import { subirFondo } from '@/features/plantillas-fondo/lib/subir'
import { BUCKET_PLANTILLAS_FONDO, rutaFondo } from '@/shared/lib/adjuntos/storage'
import type { Database } from '@/types/db'

import { comoPostgres } from './documentos-centro-fixture'
import {
  asignarRol,
  clientFor,
  completarDatosAlta,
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

type Cliente = SupabaseClient<Database>
type Fondo = { id: string; sha256: string; ruta: string; bytes: Uint8Array }

/**
 * La ficha firma sobre el fondo del centro (punto 9, pieza 2, `20270306120000`; decisiones
 * `2026-12-22-fondo-*.md`). Con fondo de ficha vigente en el centro, la firma lleva la plantilla 2 y ese
 * fondo, y la copia firmada dice su sha256 y su ruta; sin él, la plantilla 1, como siempre (nunca bloquea).
 * Un fondo de mandato o de otro centro no cuenta. Lo firmado sigue con su fondo aunque se suba otro. La
 * sesión no lee la columna del fondo. El servidor sabe el fondo vigente del mandato, y nadie más.
 *
 * Cada `it` parte del estado que deja el anterior.
 */

const A4: [number, number] = [595.28, 841.89]

/** Un PDF A4 de dos páginas, distinto en cada llamada, para que cada uno tenga su hash. */
async function pdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Fondo de ensayo ${randomUUID()}`)
  doc.addPage(A4)
  doc.addPage(A4)
  return doc.save()
}

describe('la ficha firma sobre el fondo del centro (punto 9)', () => {
  let centro: { id: string }
  let otroCentro: { id: string }
  let direccion: TestUser
  let adminOtro: TestUser
  let tutorUno: TestUser
  let tutorDos: TestUser
  let N1: string
  let N2: string
  const s = {} as Record<'dir' | 'otro' | 'uno' | 'dos', Cliente>
  const ids: string[] = []
  let fondoMandato: Fondo
  let fondoOtro: Fondo
  let fondoUno: Fondo

  async function subir(c: Cliente, centroId: string, tipo: 'ficha' | 'mandato'): Promise<Fondo> {
    const bytes = await pdf()
    const r = await subirFondo(c, serviceClient, { centroId, tipo, bytes })
    if (!r.ok) throw new Error(`subir el fondo: ${r.error}`)
    return { ...r.data, ruta: rutaFondo(centroId, tipo, r.data.sha256), bytes }
  }

  /** El alta de N lista para que la firme su tutor: firmar es cerrarla (como `ficha-copia`). */
  async function prepararAlta(N: string, tutor: TestUser, c: Cliente): Promise<void> {
    await completarDatosAlta(N)
    const libro = await serviceClient
      .from('ninos')
      .update({ libro_familia_path: `${centro.id}/${N}/libro-demo.pdf` })
      .eq('id', N)
    if (libro.error) throw new Error(`libro: ${libro.error.message}`)
    const acuse = await serviceClient.from('consentimientos').insert({
      usuario_id: tutor.id,
      tipo: 'datos_medicos',
      version: 'v2.0',
      metodo_firma: 'digital',
      nino_id: N,
    })
    if (acuse.error) throw new Error(`acuse: ${acuse.error.message}`)
    const p = await serviceClient
      .from('matriculas')
      .update({ estado: 'pendiente' })
      .eq('nino_id', N)
    if (p.error) throw new Error(p.error.message)
    const o = await c.rpc('otorgar_consentimiento_imagen', {
      p_nino_id: N,
      p_tutor: tutor.id,
      p_version: 'v1.0',
      p_metodo: 'checkbox',
    })
    if (o.error) throw new Error(`imagen: ${o.error.message}`)
  }

  /**
   * La firma de la ficha, por el camino de verdad: ver y firmar. Devuelve el id de la firma y la plantilla que
   * dijo `ficha_para_firmar` al verla (decisión `2026-12-22-fondo-ficha-para-firmar-dice-la-plantilla-de-verdad.md`).
   */
  async function firmar(
    N: string,
    c: Cliente,
    nombre: string
  ): Promise<{ firma: string; dicha: number }> {
    const v = await c.rpc('ficha_para_firmar', { p_nino_id: N })
    if (v.error) throw new Error(`ver: ${v.error.message}`)
    const visto = v.data as { hash: string; plantilla_pdf_version: number }
    const f = await c.rpc('firmar_ficha', {
      p_nino_id: N,
      p_hash_visto: visto.hash,
      p_nombre_tecleado: nombre,
      p_firma_imagen: 'data:image/png;base64,iVBORw0KGgo=',
    })
    if (f.error) throw new Error(`firmar: ${f.error.message}`)
    return { firma: f.data as string, dicha: visto.plantilla_pdf_version }
  }

  const fila = (firma: string) =>
    comoPostgres(
      `SELECT plantilla_pdf_version || '|' || coalesce(plantilla_fondo_id::text, '-')
         FROM public.firmas_ficha WHERE id = '${firma}'`
    )
  const vigente = (centroId: string, tipo: string) =>
    comoPostgres(`SELECT coalesce((privado.fondo_vigente('${centroId}', '${tipo}')).id::text, '-')`)

  beforeAll(async () => {
    centro = await createTestCentro('Centro Ficha Fondo')
    otroCentro = await createTestCentro('Centro Ficha Fondo Otro')
    const curso = await createTestCurso(centro.id)
    const aula = await createTestAula(centro.id, curso.id)
    N1 = (await createTestNino(centro.id, 'Nino Fondo Uno')).id
    N2 = (await createTestNino(centro.id, 'Nino Fondo Dos')).id
    await matricular(N1, aula.id, curso.id)
    await matricular(N2, aula.id, curso.id)
    direccion = await createTestUser({ nombre: 'Direccion Fondo' })
    adminOtro = await createTestUser({ nombre: 'Admin Fondo Otro' })
    tutorUno = await createTestUser({ nombre: 'Tutor Fondo Uno' })
    tutorDos = await createTestUser({ nombre: 'Tutor Fondo Dos' })
    ids.push(direccion.id, adminOtro.id, tutorUno.id, tutorDos.id)
    await asignarRol(direccion.id, centro.id, 'admin')
    await asignarRol(adminOtro.id, otroCentro.id, 'admin')
    for (const u of [tutorUno, tutorDos]) await asignarRol(u.id, centro.id, 'tutor_legal')
    await crearVinculo(N1, tutorUno.id, 'tutor_legal_principal', { puede_ver_info_medica: true })
    await crearVinculo(N2, tutorDos.id, 'tutor_legal_principal', { puede_ver_info_medica: true })
    s.dir = await clientFor(direccion)
    s.otro = await clientFor(adminOtro)
    s.uno = await clientFor(tutorUno)
    s.dos = await clientFor(tutorDos)
    await prepararAlta(N1, tutorUno, s.uno)
    await prepararAlta(N2, tutorDos, s.dos)
    // Lo que NO es un fondo de ficha de este centro: el del mandato de este y el de la ficha de otro.
    fondoMandato = await subir(s.dir, centro.id, 'mandato')
    fondoOtro = await subir(s.otro, otroCentro.id, 'ficha')
  }, 240_000)

  afterAll(async () => {
    // Ni las firmas ni los fondos se borran por la app: la limpieza es de `postgres` con `replica`, solo en
    // la BD efímera (`comoPostgres`). Sin la fila, el fichero ya no está nombrado y el servicio lo borra.
    for (const c of [centro, otroCentro]) {
      if (!c) continue
      comoPostgres(
        `SET session_replication_role = replica;
         DELETE FROM public.firmas_ficha WHERE nino_id IN (SELECT id FROM public.ninos WHERE centro_id = '${c.id}');
         DELETE FROM public.plantillas_fondo WHERE centro_id = '${c.id}';`
      )
      for (const tipo of ['ficha', 'mandato']) {
        const { data } = await serviceClient.storage
          .from(BUCKET_PLANTILLAS_FONDO)
          .list(`${c.id}/${tipo}`)
        const rutas = (data ?? []).map((o) => `${c.id}/${tipo}/${o.name}`)
        if (rutas.length) await serviceClient.storage.from(BUCKET_PLANTILLAS_FONDO).remove(rutas)
      }
      await deleteTestCentro(c.id)
    }
    for (const id of ids) await deleteTestUser(id)
  }, 120_000)

  it('premisa: el centro no tiene fondo de ficha; tiene el del mandato, y el otro centro uno de ficha', () => {
    expect(vigente(centro.id, 'ficha')).toBe('-')
    expect(vigente(centro.id, 'mandato')).toBe(fondoMandato.id)
    expect(vigente(otroCentro.id, 'ficha')).toBe(fondoOtro.id)
    expect(
      comoPostgres(`SELECT count(*) FROM public.firmas_ficha WHERE nino_id IN ('${N1}', '${N2}')`)
    ).toBe('0')
  })

  it('sin fondo de ficha se firma con la plantilla 1, sin fondo, y la copia se compone como siempre', async () => {
    const { firma, dicha } = await firmar(N1, s.uno, 'Tutor Fondo Uno')
    expect(fila(firma)).toBe('1|-')
    // Ver para firmar dijo la plantilla con la que se firmó.
    expect(dicha).toBe(1)
    const r = await s.uno.rpc('leer_ficha_firmada', { p_firma_id: firma })
    expect(r.error).toBeNull()
    const d = r.data as Record<string, unknown>
    expect([d.plantilla_pdf_version, d.fondo_sha256, d.fondo_ruta]).toEqual([1, null, null])
    const copia = copiaFichaFirmadaSchema.parse(r.data)
    expect(copia.fondo).toBeNull()
    const bytes = await componerFichaFirmada(copia)
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('con fondo de ficha se firma con la plantilla 2 y ese fondo; la descarga lo baja, da su sha256 y compone', async () => {
    fondoUno = await subir(s.dir, centro.id, 'ficha')
    expect(vigente(centro.id, 'ficha')).toBe(fondoUno.id)
    const { firma, dicha } = await firmar(N2, s.dos, 'Tutor Fondo Dos')
    expect(fila(firma)).toBe(`2|${fondoUno.id}`)
    // Ver para firmar dijo la 2, la que de verdad se usó; hasta esta migración decía la 1.
    expect(dicha).toBe(2)
    const r = await s.dos.rpc('leer_ficha_firmada', { p_firma_id: firma })
    expect(r.error).toBeNull()
    const copia = copiaFichaFirmadaSchema.parse(r.data)
    expect(copia.plantillaPdfVersion).toBe(2)
    expect(copia.fondo).toEqual({ sha256: fondoUno.sha256, ruta: fondoUno.ruta })
    const fondo = await bajarFondoDeFirma(copia.fondo!)
    expect(Array.from(fondo)).toEqual(Array.from(fondoUno.bytes))
    const doc = await PDFDocument.load(await componerFichaFirmada(copia, fondo))
    // El impreso (2 páginas) y, detrás, el anexo con lo que el impreso no enseña.
    expect(doc.getPageCount()).toBeGreaterThan(2)
  })

  it('lo firmado sigue con su fondo aunque se suba otro; lo nuevo firmaría con el nuevo', async () => {
    const fondoDos = await subir(s.dir, centro.id, 'ficha')
    expect(vigente(centro.id, 'ficha')).toBe(fondoDos.id)
    const firma = comoPostgres(`SELECT id FROM public.firmas_ficha WHERE nino_id = '${N2}'`)
    expect(fila(firma)).toBe(`2|${fondoUno.id}`)
    const r = await s.dos.rpc('leer_ficha_firmada', { p_firma_id: firma })
    expect((r.data as Record<string, unknown>).fondo_sha256).toBe(fondoUno.sha256)
  })

  it('la base no deja una plantilla 2 sin fondo ni una 1 con fondo', () => {
    // Cada intento va en su transacción y se deshace: lo que entra no se queda.
    const meter = (version: number, fondo: string) =>
      comoPostgres(
        `BEGIN;
         INSERT INTO public.firmas_ficha
           (nino_id, firmante_id, rol_firmante, metodo_firma, nombre_tecleado, firma_imagen, ficha_version,
            plantilla_pdf_version, contenido_cifrado, contenido_sha256, plantilla_fondo_id)
         VALUES ('${N1}', '${tutorUno.id}', 'tutor_legal_principal', 'digital', 'Firma Demo',
                 'data:image/png;base64,iVBORw0KGgo=', 1, ${version}, '\\x00'::bytea, repeat('0', 64), ${fondo})
         RETURNING plantilla_pdf_version;
         ROLLBACK;`
      )
    // Premisa: la misma fila, con las dos parejas buenas, entra.
    expect(meter(1, 'NULL')).toBe('1')
    expect(meter(2, `'${fondoUno.id}'`)).toBe('2')
    expect(() => meter(2, 'NULL')).toThrow(/firmas_ficha_fondo_por_plantilla/)
    expect(() => meter(1, `'${fondoUno.id}'`)).toThrow(/firmas_ficha_fondo_por_plantilla/)
    expect(comoPostgres(`SELECT count(*) FROM public.firmas_ficha WHERE nino_id = '${N1}'`)).toBe(
      '1'
    )
  })

  it('la base no deja firmar sobre el fondo de otro centro (zz_centro_coherente)', () => {
    const meter = (fondo: string) =>
      comoPostgres(
        `BEGIN;
         INSERT INTO public.firmas_ficha
           (nino_id, firmante_id, rol_firmante, metodo_firma, nombre_tecleado, firma_imagen, ficha_version,
            plantilla_pdf_version, contenido_cifrado, contenido_sha256, plantilla_fondo_id)
         VALUES ('${N1}', '${tutorUno.id}', 'tutor_legal_principal', 'digital', 'Firma Demo',
                 'data:image/png;base64,iVBORw0KGgo=', 1, 2, '\\x00'::bytea, repeat('0', 64), '${fondo}')
         RETURNING plantilla_pdf_version;
         ROLLBACK;`
      )
    // Premisa: la misma fila con el fondo de su centro entra; solo cambia de quién es el fondo.
    expect(meter(fondoUno.id)).toBe('2')
    expect(() => meter(fondoOtro.id)).toThrow(
      /nino_id y plantilla_fondo_id no son del mismo centro/
    )
  })

  it('la sesión no lee de la tabla el fondo de la firma (sí las columnas de siempre)', async () => {
    const abierta = await s.dos.from('firmas_ficha').select('id').eq('nino_id', N2)
    expect(abierta.error).toBeNull()
    expect(abierta.data).toHaveLength(1)
    const cerrada = await s.dos.from('firmas_ficha').select('plantilla_fondo_id').eq('nino_id', N2)
    expect(cerrada.error?.code).toBe('42501')
  })

  it('el fondo vigente del mandato lo sabe el servidor, y nadie más', async () => {
    const r = await serviceClient.rpc('fondo_vigente_mandato', { p_centro_id: centro.id })
    expect(r.error).toBeNull()
    expect(r.data).toEqual([{ sha256: fondoMandato.sha256, ruta: fondoMandato.ruta }])
    const sinFondo = await serviceClient.rpc('fondo_vigente_mandato', {
      p_centro_id: otroCentro.id,
    })
    expect(sinFondo.error).toBeNull()
    expect(sinFondo.data).toEqual([])
    const admin = await s.dir.rpc('fondo_vigente_mandato', { p_centro_id: centro.id })
    expect(admin.error?.code).toBe('42501')
  })
})
