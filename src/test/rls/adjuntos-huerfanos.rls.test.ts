import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  barrerAdjuntosHuerfanos,
  BUCKETS_BARRIDOS,
  type BucketBarrido,
} from '@/features/retencion/lib/adjuntos-huerfanos'
import { rutaVersion, sha256Hex } from '@/features/documentos-centro/lib/versiones'
import {
  rutaDniTutor,
  rutaJustificanteGestion,
  rutaLibroFamilia,
  rutaSipNino,
  rutasAvatar,
  rutasDniRecogida,
  rutasFotoNino,
} from '@/shared/lib/adjuntos/storage'
import type { Database } from '@/types/db'

import {
  borrarDocumentosDe,
  comoPostgres,
  creaDocumento,
  subeVersion,
} from './documentos-centro-fixture'

import {
  asignarRol,
  clientFor,
  createTestCentro,
  createTestNino,
  createTestUser,
  crearFamiliaTutor,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
} from './setup'

type Client = SupabaseClient<Database>

/**
 * Censo C, #549 (decisiones de Jose del 2026-11-25 y 26): el barrido de huérfanos de los 8 buckets de
 * adjuntos (`adjuntos_huerfanos`, 20270211120000, y `barrerAdjuntosHuerfanos`).
 *
 * Por bucket, tres ficheros: uno que NOMBRA una fila (y su miniatura, donde la hay), un HUÉRFANO y uno
 * de HOY (una subida en curso). Los dos primeros, de hace dos días (`comoPostgres`, solo la BD efímera).
 *  - Lo que se mide primero es lo que no puede pasar: que el barrido borre un fichero que una fila nombra.
 *    Las filas que los nombran son las de la app: la recogida la firma la tutora con su sesión, y el
 *    documento del centro lo sube la admin con la suya; el resto, como lo dejan las rutas de subida (que
 *    escriben la fila con el servicio tras autorizar). El DNI de un tutor SIN cuenta, también.
 *  - El huérfano de cada bucket sale en la lista, se cuenta y se borra; en simulación, solo se cuenta.
 *  - Las columnas con forma de ruta de la base, todas declaradas: o las mira la función, o están fuera
 *    con su motivo. Una columna nueva sin sitio pone esto rojo.
 */

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0])
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n')
const TEXTO = 'Autorizo la recogida de mi hijo por las personas indicadas.'

type Fichero = [BucketBarrido, string]

/** Un PDF distinto cada vez: en documentos-centro el nombre es el sha256 de los bytes. */
const pdfsUnicos = new Map<string, Uint8Array>()
function pdfUnico(): Uint8Array {
  // El contenido (no la ruta): el nombre sale de su sha256 con rutaVersion.
  return new TextEncoder().encode('%PDF-1.4\n% ' + randomUUID() + '\n%%EOF\n')
}

async function subir([bucket, ruta]: Fichero) {
  const jpg = ruta.endsWith('.jpg')
  const { error } = await serviceClient.storage
    .from(bucket)
    .upload(ruta, jpg ? JPG : (pdfsUnicos.get(ruta) ?? PDF), {
      contentType: jpg ? 'image/jpeg' : 'application/pdf',
    })
  if (error) throw new Error(`subir ${bucket}: ${error.message}`)
}

async function existe([bucket, ruta]: Fichero): Promise<boolean> {
  const corte = ruta.lastIndexOf('/')
  const { data, error } = await serviceClient.storage
    .from(bucket)
    .list(ruta.slice(0, corte), { limit: 1000, search: ruta.slice(corte + 1) })
  if (error) throw new Error(`listar ${bucket}: ${error.message}`)
  return (data ?? []).some((o) => o.name === ruta.slice(corte + 1))
}

const clave = ([b, r]: Fichero) => `${b} ${r}`

async function lista(): Promise<Set<string>> {
  const { data, error } = await serviceClient.rpc('adjuntos_huerfanos')
  if (error) throw new Error(`adjuntos_huerfanos: ${error.message}`)
  return new Set((data ?? []).map((h) => `${h.bucket} ${h.ruta}`))
}

/**
 * Columnas de texto de `public` con forma de ruta de Storage. Cada una, o la mira `adjuntos_huerfanos`, o
 * está fuera con el bucket que guarda y quién barre ese bucket.
 */
const COLUMNAS_QUE_MIRA = [
  'documentos_centro_versiones.ruta',
  'familia_tutores.dni_documento_path',
  'gastos_gestion.justificante_path',
  'ninos.foto_url',
  'ninos.libro_familia_path',
  'ninos.sip_documento_path',
  'usuarios.foto_url',
]
const COLUMNAS_FUERA: Record<string, string> = {
  'centros.logo_url': 'centro-assets (el logo): no es de los 8, se va con el centro',
  'mandatos_sepa.documento_path': 'mandato-sepa: su barrido es mandatos_sepa_huerfanos',
  'media.path': 'aula-fotos: su barrido es aula_fotos_huerfanas',
  'media.path_miniatura': 'aula-fotos: su barrido es aula_fotos_huerfanas',
  'plantillas_fondo.ruta':
    'plantillas-fondo: no se barre nunca; un fondo registrado no se borra (plantillas_fondo_objeto_defensa)',
  'remesa_ficheros.ruta': 'remesas-ficheros: su barrido es ficheros_remesa_huerfanos',
}
/** Las de jsonb no tienen nombre de ruta: las que guardan rutas de los 8, declaradas a mano. */
const JSONB_QUE_MIRA = ['firmas_autorizacion.datos', 'cambios_pendientes.payload']

describe('el barrido de huérfanos de los 8 buckets de adjuntos', () => {
  let centro: { id: string }
  let admin: TestUser
  let tutora: TestUser
  let cAdmin: Client
  let nino: { id: string; familia_id: string }
  let plantilla: string
  let instancia: string
  const nombrados: Fichero[] = []
  const huerfanos: Fichero[] = []
  const deHoy: Fichero[] = []

  beforeAll(async () => {
    centro = await createTestCentro('Centro Adjuntos Huerfanos')
    admin = await createTestUser({ nombre: 'Admin Adjuntos Huerfanos' })
    tutora = await createTestUser({ nombre: 'Tutora Adjuntos Huerfanos' })
    await asignarRol(admin.id, centro.id, 'admin')
    await asignarRol(tutora.id, centro.id, 'tutor_legal')
    cAdmin = await clientFor(admin)
    nino = await createTestNino(centro.id)
    await crearVinculo(nino.id, tutora.id, 'tutor_legal_principal', {
      puede_firmar_autorizaciones: true,
    })
    const ftTutora = await crearFamiliaTutor(nino.familia_id, tutora.id, 'titular')

    // Cada ruta, con la función de storage.ts que usa su ruta de subida (rutas-de-subida.test.ts).
    const [ce, ni] = [centro.id, nino.id]
    const doc = await creaDocumento(cAdmin, ce, 'Normas Adjuntos Huerfanos')
    /** Una ruta nueva de cada bucket, como la compone su subida. */
    const nueva: Record<BucketBarrido, () => string> = {
      'ninos-fotos': () => rutasFotoNino(ce, ni).original,
      'usuarios-fotos': () => rutasAvatar(tutora.id).original,
      'libro-familia': () => rutaLibroFamilia(ce, ni),
      'sip-ninos': () => rutaSipNino(ce, ni),
      'dni-tutores': () => rutaDniTutor(ce, ni, 'tutor_legal_principal'),
      'justificantes-gestion': () => rutaJustificanteGestion(ce, ni, 'pdf'),
      'recogida-adjuntos': () => rutasDniRecogida(ce, ni).original,
      'documentos-centro': () => {
        const bytes = pdfUnico()
        const r = rutaVersion(ce, doc, sha256Hex(bytes))
        pdfsUnicos.set(r, bytes)
        return r
      },
    }
    const foto = rutasFotoNino(ce, ni)
    const av = rutasAvatar(tutora.id)
    const rec = rutasDniRecogida(ce, ni)
    const fotoNino = foto.original
    const avatar = av.original
    const dniRecogida = rec.original
    const n: Record<BucketBarrido, string[]> = {
      'ninos-fotos': [foto.original, foto.miniatura],
      'usuarios-fotos': [av.original, av.miniatura],
      'libro-familia': [rutaLibroFamilia(ce, ni)],
      'sip-ninos': [rutaSipNino(ce, ni)],
      // El de la tutora y el de un segundo tutor SIN cuenta: los dos son de alguien.
      'dni-tutores': [
        rutaDniTutor(ce, ni, 'tutor_legal_principal'),
        rutaDniTutor(ce, ni, 'tutor_legal_secundario'),
      ],
      // Solo en la cola de validación, sin decidir.
      'justificantes-gestion': [rutaJustificanteGestion(ce, ni, 'pdf')],
      'recogida-adjuntos': [rec.original, rec.miniatura],
      // El nombrado lo sube la admin con su sesión, más abajo.
      'documentos-centro': [],
    }
    for (const b of BUCKETS_BARRIDOS) {
      for (const r of n[b]) nombrados.push([b, r])
      huerfanos.push([b, nueva[b]()])
      deHoy.push([b, nueva[b]()])
    }
    for (const f of [...nombrados, ...huerfanos, ...deHoy]) await subir(f)

    // Las filas que los nombran.
    const up = async (p: PromiseLike<{ error: { message: string } | null }>, que: string) => {
      const { error } = await p
      if (error) throw new Error(`${que}: ${error.message}`)
    }
    await up(
      serviceClient
        .from('ninos')
        .update({
          foto_url: fotoNino,
          libro_familia_path: n['libro-familia'][0],
          sip_documento_path: n['sip-ninos'][0],
        })
        .eq('id', nino.id),
      'ninos'
    )
    await up(
      serviceClient.from('usuarios').update({ foto_url: avatar }).eq('id', tutora.id),
      'usuarios'
    )
    await up(
      serviceClient
        .from('familia_tutores')
        .update({ dni_documento_path: n['dni-tutores'][0] })
        .eq('id', ftTutora),
      'familia_tutores (tutora)'
    )
    await up(
      serviceClient.from('familia_tutores').insert({
        familia_id: nino.familia_id,
        usuario_id: null,
        rol_familia: 'segundo_tutor',
        dni_documento_path: n['dni-tutores'][1],
      }),
      'familia_tutores (sin cuenta)'
    )
    await up(
      serviceClient.from('cambios_pendientes').insert({
        centro_id: centro.id,
        nino_id: nino.id,
        entidad: 'gastos_gestion',
        registro_id: nino.id,
        solicitado_por: tutora.id,
        payload: { forma: 'transferencia', path: n['justificantes-gestion'][0] },
      }),
      'cambios_pendientes'
    )

    // La recogida, firmada por la tutora con su sesión, con el DNI de quien recoge.
    const pl = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: centro.id,
        tipo: 'recogida',
        es_plantilla: true,
        titulo: 'Recogida (plantilla)',
        texto: TEXTO,
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: admin.id,
      })
      .select('id')
      .single()
    if (pl.error || !pl.data) throw new Error(`plantilla: ${pl.error?.message}`)
    plantilla = pl.data.id
    const cTutora = await clientFor(tutora)
    const inst = await cTutora
      .from('autorizaciones')
      .insert({
        centro_id: centro.id,
        tipo: 'recogida',
        es_plantilla: false,
        plantilla_id: plantilla,
        ambito: 'nino',
        nino_id: nino.id,
        firmantes_requeridos: 'uno_principal',
        titulo: 'Recogida',
        texto: TEXTO,
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: tutora.id,
      })
      .select('id')
      .single()
    if (inst.error || !inst.data) throw new Error(`instancia: ${inst.error?.message}`)
    instancia = inst.data.id
    await up(
      cTutora.from('firmas_autorizacion').insert({
        metodo_firma: 'digital',
        autorizacion_id: instancia,
        nino_id: nino.id,
        firmante_id: tutora.id,
        rol_firmante: 'tutor_legal_principal',
        decision: 'firmado',
        texto_hash: 'a'.repeat(64),
        texto_version: 'v1',
        nombre_tecleado: 'Tutora Adjuntos Huerfanos',
        firma_imagen: '<svg xmlns="http://www.w3.org/2000/svg"/>',
        datos: {
          personas: [{ nombre: 'Abuela Pruebas', dni: '00000000T', parentesco: 'abuela' }],
          adjuntos: [{ bucket: 'recogida-adjuntos', path: dniRecogida, hash: 'x' }],
        },
      }),
      'firma de la recogida'
    )

    // El documento del centro, subido por la admin con su sesión: su ruta la pone la app.
    // La tabla no la lee nadie, tampoco el servicio (solo sus funciones): la ruta, como postgres.
    const version = await subeVersion(cAdmin, ce, doc, null, 'normas')
    const ruta = comoPostgres(
      `SELECT ruta FROM public.documentos_centro_versiones WHERE id = '${version}';`
    )
    if (!ruta) throw new Error('versión: sin ruta')
    nombrados.push(['documentos-centro', ruta])

    // De hace dos días: todo menos lo de hoy. `replica`, porque el documento nombrado no deja tocar su
    // objeto (`documentos_centro_objeto_defensa`); solo en esta sentencia y en la BD efímera.
    const viejos = [...nombrados, ...huerfanos]
    comoPostgres(
      `SET session_replication_role = replica;
       UPDATE storage.objects SET created_at = now() - interval '2 days'
        WHERE (bucket_id, name) IN (${viejos.map(([b, r]) => `('${b}', '${r}')`).join(', ')});`
    )
  }, 180_000)

  afterAll(async () => {
    for (const [b, r] of [...nombrados, ...huerfanos, ...deHoy]) {
      if (b !== 'documentos-centro') await serviceClient.storage.from(b).remove([r])
    }
    await borrarDocumentosDe(centro.id)
    await serviceClient.from('firmas_autorizacion').delete().eq('autorizacion_id', instancia)
    await serviceClient.from('autorizaciones').delete().in('id', [instancia, plantilla])
    await serviceClient.from('cambios_pendientes').delete().eq('nino_id', nino.id)
    await deleteTestCentro(centro.id)
    for (const u of [admin, tutora]) await deleteTestUser(u.id)
  }, 120_000)

  it('premisa: los ficheros están, viejos, y una fila nombra cada uno de los «nombrados»', async () => {
    for (const f of [...nombrados, ...huerfanos, ...deHoy])
      expect(await existe(f), `está: ${clave(f)}`).toBe(true)
    expect(nombrados.map(([b]) => b).sort(), 'los 8 buckets tienen su nombrado').toEqual(
      expect.arrayContaining([...BUCKETS_BARRIDOS])
    )
    const viejos = comoPostgres(
      `SELECT count(*) FROM storage.objects WHERE created_at < now() - interval '1 day'
        AND (bucket_id, name) IN (${[...nombrados, ...huerfanos].map(([b, r]) => `('${b}', '${r}')`).join(', ')});`
    )
    expect(Number(viejos), 'los nombrados y los huérfanos, de hace más de un día').toBe(
      nombrados.length + huerfanos.length
    )
    const { data: ft } = await serviceClient
      .from('familia_tutores')
      .select('dni_documento_path, usuario_id')
      .eq('familia_id', nino.familia_id)
    expect(
      (ft ?? []).some((f) => f.usuario_id === null && f.dni_documento_path),
      'el tutor sin cuenta tiene su DNI'
    ).toBe(true)
  })

  it('un fichero que nombra una fila NO sale en la lista; tampoco su miniatura ni uno de hoy', async () => {
    const l = await lista()
    for (const f of nombrados) expect(l.has(clave(f)), `nombrado: ${clave(f)}`).toBe(false)
    for (const f of deHoy) expect(l.has(clave(f)), `de hoy: ${clave(f)}`).toBe(false)
  })

  it('el huérfano de cada uno de los 8 buckets sale en la lista', async () => {
    const l = await lista()
    for (const f of huerfanos) expect(l.has(clave(f)), `huérfano: ${clave(f)}`).toBe(true)
  })

  it('en simulación solo cuenta: no borra nada', async () => {
    const r = await barrerAdjuntosHuerfanos({ dryRun: true }, serviceClient)
    expect(r.porBucket, 'pudo listar').not.toBeNull()
    for (const b of BUCKETS_BARRIDOS) expect(r.porBucket![b].huerfanos, b).toBeGreaterThanOrEqual(1)
    for (const b of BUCKETS_BARRIDOS) expect(r.porBucket![b].borrados, b).toBe(0)
    for (const f of huerfanos) expect(await existe(f), `sigue: ${clave(f)}`).toBe(true)
  })

  it('borra el huérfano de cada bucket, y deja los nombrados y los de hoy', async () => {
    const r = await barrerAdjuntosHuerfanos({ dryRun: false }, serviceClient)
    expect(r.porBucket, 'pudo listar').not.toBeNull()
    for (const b of BUCKETS_BARRIDOS) {
      expect(r.porBucket![b].borrados, `borrados en ${b}`).toBeGreaterThanOrEqual(1)
      expect(r.porBucket![b].fallidos, `fallidos en ${b}`).toBe(0)
    }
    for (const f of huerfanos) expect(await existe(f), `borrado: ${clave(f)}`).toBe(false)
    for (const f of nombrados) expect(await existe(f), `se queda: ${clave(f)}`).toBe(true)
    for (const f of deHoy) expect(await existe(f), `se queda: ${clave(f)}`).toBe(true)
  })

  it('la función es solo del servidor: una sesión recibe 42501', async () => {
    const { error } = await cAdmin.rpc('adjuntos_huerfanos')
    expect(error?.code).toBe('42501')
  })

  it('cada columna con forma de ruta está declarada: o la mira la función, o está fuera con su motivo', () => {
    const reales = comoPostgres(
      `SELECT table_name || '.' || column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND data_type IN ('text', 'character varying')
          AND column_name ~ '(path|ruta|_url|fichero|archivo|adjunto)'
        ORDER BY 1;`
    )
      .split('\n')
      .filter(Boolean)
    expect(reales.sort()).toEqual([...COLUMNAS_QUE_MIRA, ...Object.keys(COLUMNAS_FUERA)].sort())

    // Y la función las nombra de verdad: su cuerpo sin comentarios.
    const cuerpo = comoPostgres(
      `SELECT regexp_replace(prosrc, '--[^\\n]*', '', 'g') FROM pg_proc
        WHERE oid = 'public.adjuntos_huerfanos()'::regprocedure;`
    )
    for (const col of [...COLUMNAS_QUE_MIRA, ...JSONB_QUE_MIRA]) {
      const [tabla, columna] = col.split('.')
      expect(cuerpo, `la función lee ${tabla}`).toContain(`public.${tabla} `)
      expect(cuerpo, `la función lee ${col}`).toMatch(new RegExp(`\\.${columna}\\b`))
    }
  })
})
