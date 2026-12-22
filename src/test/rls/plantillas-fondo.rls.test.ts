import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { rutaVersion, sha256Hex } from '@/features/documentos-centro/lib/versiones'
import { subirFondo } from '@/features/plantillas-fondo/lib/subir'
import { barrerAdjuntosHuerfanos } from '@/features/retencion/lib/adjuntos-huerfanos'
import {
  BUCKET_DOCUMENTOS_CENTRO,
  BUCKET_PLANTILLAS_FONDO,
  borrarObjetosBucket,
  rutaFondo,
} from '@/shared/lib/adjuntos/storage'
import type { Database } from '@/types/db'

import { comoPostgres } from './documentos-centro-fixture'
import {
  asignarRol,
  clientFor,
  createTestCentro,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
} from './setup'

type Client = SupabaseClient<Database>
type Fichero = [bucket: string, ruta: string]

/**
 * El fondo de la ficha y del mandato (punto 9, `20270305120000`; decisiones `2026-12-22-fondo-*.md`).
 *
 * Lo que se mide primero es lo que pidió el responsable, «medido, no escrito»: que un fondo registrado no se
 * borra, ni con el barrido nocturno de huérfanos (el de verdad, `barrerAdjuntosHuerfanos`, con el fondo fechado
 * hace dos días) ni con el borrado del servicio, que es el que usan el barrido, el olvido y la retención. El
 * control positivo va al lado: el mismo barrido sí borra un huérfano igual de viejo en un bucket que recorre, y el
 * mismo borrado sí borra un fichero del bucket que ninguna fila nombra.
 *
 * Después, la pantalla: solo la admin sube y lee; el rechazo dice lo esperado y lo recibido; el vigente es el
 * último; la fila no cambia ni se borra.
 */

const A4: [number, number] = [595.28, 841.89]

/** Un PDF A4 de las páginas pedidas, distinto en cada llamada (su título), para que cada uno tenga su hash. */
async function pdf(paginas: [number, number][] = [A4, A4]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Fondo de ensayo ${randomUUID()}`)
  for (const p of paginas) doc.addPage(p)
  return doc.save()
}

async function existe([bucket, ruta]: Fichero): Promise<boolean> {
  const corte = ruta.lastIndexOf('/')
  const { data, error } = await serviceClient.storage
    .from(bucket)
    .list(ruta.slice(0, corte), { limit: 1000, search: ruta.slice(corte + 1) })
  if (error) throw new Error(`listar ${bucket}: ${error.message}`)
  return (data ?? []).some((o) => o.name === ruta.slice(corte + 1))
}

const filas = (centroId: string) =>
  Number(
    comoPostgres(`SELECT count(*) FROM public.plantillas_fondo WHERE centro_id = '${centroId}';`)
  )

describe('el fondo de la ficha y del mandato', () => {
  let centro: { id: string }
  let otroCentro: { id: string }
  let admin: TestUser
  let directora: TestUser
  let adminOtro: TestUser
  let cAdmin: Client
  let cDirectora: Client
  let cAdminOtro: Client
  /** El primer fondo de la ficha, registrado. */
  let ficha: { id: string; sha256: string; ruta: string; bytes: Uint8Array }
  const sueltos: Fichero[] = []

  beforeAll(async () => {
    centro = await createTestCentro('Centro Fondo Plantillas')
    otroCentro = await createTestCentro('Centro Fondo Plantillas Otro')
    admin = await createTestUser({ nombre: 'Admin Fondo Plantillas' })
    directora = await createTestUser({ nombre: 'Directora Fondo Plantillas' })
    adminOtro = await createTestUser({ nombre: 'Admin Otro Fondo Plantillas' })
    await asignarRol(admin.id, centro.id, 'admin')
    await asignarRol(directora.id, centro.id, 'directora')
    await asignarRol(adminOtro.id, otroCentro.id, 'admin')
    cAdmin = await clientFor(admin)
    cDirectora = await clientFor(directora)
    cAdminOtro = await clientFor(adminOtro)

    const bytes = await pdf()
    const r = await subirFondo(cAdmin, serviceClient, { centroId: centro.id, tipo: 'ficha', bytes })
    if (!r.ok) throw new Error(`subir el fondo: ${r.error}`)
    ficha = { ...r.data, ruta: rutaFondo(centro.id, 'ficha', r.data.sha256), bytes }
  }, 180_000)

  afterAll(async () => {
    // Las filas no se borran nunca, tampoco aquí: la limpieza es de `postgres` con `replica`, solo en la BD
    // efímera (`comoPostgres`). Sin la fila, el fichero ya no está nombrado y el servicio lo borra.
    for (const c of [centro, otroCentro]) {
      if (!c) continue
      comoPostgres(
        `SET session_replication_role = replica;
         DELETE FROM public.plantillas_fondo WHERE centro_id = '${c.id}';`
      )
      for (const tipo of ['ficha', 'mandato']) {
        const { data } = await serviceClient.storage
          .from(BUCKET_PLANTILLAS_FONDO)
          .list(`${c.id}/${tipo}`)
        const rutas = (data ?? []).map((o) => `${c.id}/${tipo}/${o.name}`)
        if (rutas.length) await serviceClient.storage.from(BUCKET_PLANTILLAS_FONDO).remove(rutas)
      }
    }
    for (const [b, r] of sueltos) await serviceClient.storage.from(b).remove([r])
    for (const c of [centro, otroCentro]) if (c) await deleteTestCentro(c.id)
    for (const u of [admin, directora, adminOtro]) if (u) await deleteTestUser(u.id)
  }, 120_000)

  it('premisa: el fondo de la ficha está registrado, con su fichero en su ruta', async () => {
    expect(filas(centro.id)).toBe(1)
    const fila = comoPostgres(
      `SELECT tipo || '|' || plantilla_version || '|' || paginas || '|' || ruta || '|' || bytes
         FROM public.plantillas_fondo WHERE id = '${ficha.id}';`
    )
    expect(fila).toBe(`ficha|2|2|${ficha.ruta}|${ficha.bytes.length}`)
    expect(await existe([BUCKET_PLANTILLAS_FONDO, ficha.ruta])).toBe(true)
  })

  it('el servicio no borra un fondo registrado; un fichero sin fila del mismo bucket, sí', async () => {
    // Control positivo, el mismo borrado: un fichero que ninguna fila nombra se va.
    const bytesSuelto = await pdf()
    const suelto = rutaFondo(centro.id, 'ficha', sha256Hex(bytesSuelto))
    const sube = await serviceClient.storage
      .from(BUCKET_PLANTILLAS_FONDO)
      .upload(suelto, bytesSuelto, { contentType: 'application/pdf' })
    expect(sube.error).toBeNull()
    expect(await existe([BUCKET_PLANTILLAS_FONDO, suelto])).toBe(true)
    await borrarObjetosBucket(serviceClient, BUCKET_PLANTILLAS_FONDO, [suelto])
    expect(await existe([BUCKET_PLANTILLAS_FONDO, suelto]), 'el suelto se borra').toBe(false)

    // Lo que mide: el fondo registrado, con la función que usan el barrido, el olvido y la retención. Lo que
    // contesta Storage no se afirma (no está medido): se afirma que el fichero sigue.
    await borrarObjetosBucket(serviceClient, BUCKET_PLANTILLAS_FONDO, [ficha.ruta]).catch(
      () => undefined
    )
    expect(await existe([BUCKET_PLANTILLAS_FONDO, ficha.ruta]), 'el fondo sigue').toBe(true)
    // Ni se sustituye.
    const sustituir = await serviceClient.storage
      .from(BUCKET_PLANTILLAS_FONDO)
      .upload(ficha.ruta, await pdf(), { contentType: 'application/pdf', upsert: true })
    expect(sustituir.error, 'no se sustituye').not.toBeNull()
    const { data: bajado, error: eBajar } = await serviceClient.storage
      .from(BUCKET_PLANTILLAS_FONDO)
      .download(ficha.ruta)
    expect(eBajar).toBeNull()
    expect(sha256Hex(new Uint8Array(await bajado!.arrayBuffer())), 'con el mismo contenido').toBe(
      ficha.sha256
    )
    expect(filas(centro.id)).toBe(1)
  })

  it('el barrido nocturno de verdad no llega al bucket: el fondo viejo sigue, y el huérfano viejo de documentos-centro se va', async () => {
    // Tres ficheros de hace dos días: el fondo registrado, un fichero sin fila en el bucket del fondo y, como
    // control positivo, un huérfano en `documentos-centro`, que el barrido sí recorre.
    const bytesSinFila = await pdf()
    const sinFila = rutaFondo(centro.id, 'mandato', sha256Hex(bytesSinFila))
    const bytesControl = await pdf()
    const control = rutaVersion(centro.id, randomUUID(), sha256Hex(bytesControl))
    for (const [b, r, bytes] of [
      [BUCKET_PLANTILLAS_FONDO, sinFila, bytesSinFila],
      [BUCKET_DOCUMENTOS_CENTRO, control, bytesControl],
    ] as const) {
      const { error } = await serviceClient.storage
        .from(b)
        .upload(r, bytes, { contentType: 'application/pdf' })
      expect(error, `subir ${b}`).toBeNull()
    }
    sueltos.push([BUCKET_PLANTILLAS_FONDO, sinFila], [BUCKET_DOCUMENTOS_CENTRO, control])
    // `replica`, porque el fondo registrado no deja tocar su objeto (`plantillas_fondo_objeto_defensa`); solo en
    // esta sentencia y en la BD efímera.
    const viejos: Fichero[] = [
      [BUCKET_PLANTILLAS_FONDO, ficha.ruta],
      [BUCKET_PLANTILLAS_FONDO, sinFila],
      [BUCKET_DOCUMENTOS_CENTRO, control],
    ]
    const lista = viejos.map(([b, r]) => `('${b}', '${r}')`).join(', ')
    comoPostgres(
      `SET session_replication_role = replica;
       UPDATE storage.objects SET created_at = now() - interval '2 days' WHERE (bucket_id, name) IN (${lista});`
    )
    // Premisa: los tres están y son de hace más de un día.
    expect(
      Number(
        comoPostgres(
          `SELECT count(*) FROM storage.objects
            WHERE created_at < now() - interval '1 day' AND (bucket_id, name) IN (${lista});`
        )
      )
    ).toBe(3)

    const huerfanos = await serviceClient.rpc('adjuntos_huerfanos')
    expect(huerfanos.error).toBeNull()
    const listados = (huerfanos.data ?? []).map((h) => `${h.bucket} ${h.ruta}`)
    expect(listados, 'el control sale en la lista').toContain(
      `${BUCKET_DOCUMENTOS_CENTRO} ${control}`
    )
    expect(
      listados.filter((l) => l.startsWith(`${BUCKET_PLANTILLAS_FONDO} `)),
      'nada del bucket del fondo sale en la lista'
    ).toEqual([])

    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, serviceClient)
    expect(r.porBucket, 'el barrido pudo listar').not.toBeNull()
    expect(await existe([BUCKET_DOCUMENTOS_CENTRO, control]), 'el control se borra').toBe(false)
    expect(await existe([BUCKET_PLANTILLAS_FONDO, ficha.ruta]), 'el fondo sigue').toBe(true)
    expect(await existe([BUCKET_PLANTILLAS_FONDO, sinFila]), 'ni el suelto: no llega').toBe(true)
  })

  it('la fila no cambia ni se borra: el servicio no tiene privilegios, y a postgres le para el trigger', async () => {
    const borra = await serviceClient.from('plantillas_fondo').delete().eq('id', ficha.id)
    expect(borra.error?.code).toBe('42501')
    expect(() =>
      comoPostgres(`DELETE FROM public.plantillas_fondo WHERE id = '${ficha.id}';`)
    ).toThrow(/no cambia ni se borra/)
    expect(() =>
      comoPostgres(`UPDATE public.plantillas_fondo SET paginas = 3 WHERE id = '${ficha.id}';`)
    ).toThrow(/no cambia ni se borra/)
    expect(filas(centro.id)).toBe(1)
  })

  it('solo la admin del centro: la directora y la admin de otro centro reciben 42501', async () => {
    // Premisa: la admin sí lee, y ve su fondo.
    const suya = await cAdmin.rpc('plantillas_fondo_admin', { p_centro_id: centro.id })
    expect(suya.error).toBeNull()
    expect(JSON.stringify(suya.data)).toContain(ficha.sha256)

    for (const [quien, c] of [
      ['directora', cDirectora],
      ['admin de otro centro', cAdminOtro],
    ] as const) {
      const lee = await c.rpc('plantillas_fondo_admin', { p_centro_id: centro.id })
      expect(lee.error?.code, `${quien} lee`).toBe('42501')
      const registra = await c.rpc('registrar_plantilla_fondo', {
        p_centro_id: centro.id,
        p_tipo: 'ficha',
        p_plantilla_version: 2,
        p_sha256: ficha.sha256,
        p_bytes: ficha.bytes.length,
        p_paginas: 2,
      })
      expect(registra.error?.code, `${quien} registra`).toBe('42501')
      const sube = await subirFondo(c, serviceClient, {
        centroId: centro.id,
        tipo: 'ficha',
        bytes: await pdf(),
      })
      expect(sube, `${quien} sube`).toEqual({
        ok: false,
        error: 'plantillas_fondo.errors.no_autorizado',
      })
    }
    expect(filas(centro.id)).toBe(1)
  })

  it('el rechazo dice lo esperado y lo recibido, y no sube nada', async () => {
    const antes = filas(centro.id)
    const carta = await subirFondo(cAdmin, serviceClient, {
      centroId: centro.id,
      tipo: 'ficha',
      bytes: await pdf([A4, [612, 792]]),
    })
    expect(carta).toEqual({
      ok: false,
      error: 'plantillas_fondo.errors.medidas',
      params: {
        pagina: 2,
        ancho_esperado: 210,
        alto_esperado: 297,
        ancho_recibido: 216,
        alto_recibido: 279,
      },
    })
    const una = await subirFondo(cAdmin, serviceClient, {
      centroId: centro.id,
      tipo: 'mandato',
      bytes: await pdf([A4]),
    })
    expect(una).toEqual({
      ok: false,
      error: 'plantillas_fondo.errors.paginas',
      params: { esperadas: 2, recibidas: 1 },
    })
    expect(filas(centro.id)).toBe(antes)
  })

  it('el mismo fichero no se registra dos veces, y su fondo sigue', async () => {
    const otra = await subirFondo(cAdmin, serviceClient, {
      centroId: centro.id,
      tipo: 'ficha',
      bytes: ficha.bytes,
    })
    expect(otra).toEqual({ ok: false, error: 'plantillas_fondo.errors.ya_subida' })
    expect(await existe([BUCKET_PLANTILLAS_FONDO, ficha.ruta])).toBe(true)
  })

  it('el vigente es el último subido de cada tipo, y los anteriores siguen', async () => {
    const segunda = await subirFondo(cAdmin, serviceClient, {
      centroId: centro.id,
      tipo: 'ficha',
      bytes: await pdf(),
    })
    expect(segunda.ok).toBe(true)
    const mandato = await subirFondo(cAdmin, serviceClient, {
      centroId: centro.id,
      tipo: 'mandato',
      bytes: await pdf(),
    })
    expect(mandato.ok).toBe(true)
    const { data, error } = await cAdmin.rpc('plantillas_fondo_admin', { p_centro_id: centro.id })
    expect(error).toBeNull()
    const lista = data as { id: string; tipo: string; plantilla_version: number }[]
    const fichas = lista.filter((f) => f.tipo === 'ficha')
    expect(fichas.map((f) => f.id)).toEqual([segunda.ok ? segunda.data.id : '', ficha.id])
    expect(lista.filter((f) => f.tipo === 'mandato').map((f) => f.plantilla_version)).toEqual([4])
    expect(await existe([BUCKET_PLANTILLAS_FONDO, ficha.ruta]), 'el anterior sigue').toBe(true)
  })
})
