import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { borrarMandatos, insertarMandatoV1Existente } from './mandatos-como-postgres'
import { firmarV3 } from './mandato-v3-de-test'
import {
  asignarRol,
  clientFor,
  createTestCentro,
  createTestNino,
  createTestUser,
  crearFamiliaTutor,
  crearVinculo,
  datosMandatoV2,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * Los datos del titular de un mandato cerrado, bajo llave (migración 20270221120000; decisiones del 2026-12-02 del
 * PR del mandato). Cerrado: quien lo firmó está purgado en el centro, o la familia se quedó sin nadie (regla c).
 *
 * - A: lo firma la tutora UA (digital, con su PDF); se purga UA, con su hijo vivo → cerrado por quien firmó.
 * - B: lo registra la admin en papel; se purga el niño (queda la tutora UB: abierto) y luego UB → cerrado por la
 *   familia sin nadie.
 * - C: tutor y niño vivos → abierto. El control positivo de los lectores: devuelven lo mismo que la consulta de
 *   antes, que leía la columna de la tabla (aquí, con el servicio).
 * - D: tutor y niño vivos, con un mandato v1 activo: el control de getMandatosPorRefirmar, que solo lista v1.
 *   EXCEPCIÓN a «la premisa la monta una sesión real» (Jose, 2026-12-02): ese estado existe en producción (los
 *   3 mandatos que hay son v1) y ninguna sesión puede crearlo, porque v1 está cerrado
 *   (`mandatos_sepa_v1_cerrado`). Se crea como postgres (`insertarMandatoV1Existente`, BD efímera del CI) y el
 *   test afirma PRIMERO que la lista no está vacía: sin eso comparaba vacío con vacío y salía verde.
 *
 * Purgas por el camino real (`solicitar_olvido_*` + `purgar_sujeto_db`). Lecturas con sesiones reales.
 */

const sesion = vi.hoisted(() => ({ actual: null as SupabaseClient<Database> | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('test: falta la sesión de quien actúa')
    return sesion.actual
  },
}))

const { getMandatoDelAlta } = await import('@/features/alta/queries/get-mandato-del-alta')
const { familiaTieneMandatoActivo } = await import('@/features/alta/queries/get-mandato-familia')
const { getAltaDocumentacion } = await import('@/features/ninos/queries/get-alta-documentacion')
const { getMandatosPorRefirmar } = await import('@/features/alta/queries/get-mandatos-por-refirmar')
const { getAvanceAltas } = await import('@/features/matriculas/queries/get-avance-alta')
const { recolectarUsuario } = await import('@/features/export/lib/recolectar')
const { GET: abrirPdf } = await import('@/app/[locale]/mandato-sepa/[mandatoId]/route')
const { POST: abrirPdfBloqueado } = await import('@/app/[locale]/datos-bloqueados/mandato/route')

const IBAN = 'ES7620770024003102575766'
const MOTIVO = 'Devolución del recibo: el banco pide el mandato firmado'
const SIETE = [
  'titular',
  'titular_documento',
  'titular_direccion',
  'nombre_tecleado',
  'firma_imagen',
  'ip_address',
  'user_agent',
] as const

let centro: TestCentro
let X: TestUser // admin
let Y: TestUser // profe
const tutor: Record<'A' | 'B' | 'C' | 'D', TestUser> = {} as never
const nino: Record<'A' | 'B' | 'C' | 'D', string> = { A: '', B: '', C: '', D: '' }
const familia: Record<'A' | 'B' | 'C' | 'D', string> = { A: '', B: '', C: '', D: '' }
const mandato: Record<'A' | 'B' | 'C', string> = { A: '', B: '', C: '' }
let titularesAntes: string[] = []

function ok(r: { error: { message: string } | null }, que: string) {
  if (r.error) throw new Error(`${que}: ${r.error.message}`)
}

async function familiaCon(k: 'A' | 'B' | 'C' | 'D') {
  const n = await createTestNino(centro.id, `Niño mandato ${k}`)
  nino[k] = n.id
  familia[k] = n.familia_id
  tutor[k] = await createTestUser({ nombre: `Tutora mandato ${k}` })
  await asignarRol(tutor[k].id, centro.id, 'tutor_legal')
  await crearVinculo(n.id, tutor[k].id, 'tutor_legal_principal')
  await crearFamiliaTutor(n.familia_id, tutor[k].id)
}

function argsMandato(k: 'A' | 'B' | 'C', metodo: 'digital' | 'presencial') {
  return {
    p_familia_id: familia[k],
    p_nino_id: nino[k],
    p_iban: IBAN,
    p_titular: `Titular ${k} Llave`,
    p_identificador_mandato: `NIDO-LLAVE-${k}`,
    p_documento_path: '',
    p_firma_imagen: '',
    p_nombre_tecleado: `Titular ${k} Llave`,
    p_texto_hash: 'a'.repeat(64),
    ...datosMandatoV2(centro),
    p_ip_address: null,
    p_user_agent: 'test',
    p_fecha_firma: '2026-11-01T10:00:00Z',
    p_metodo: metodo,
  }
}

async function idDe(k: 'A' | 'B' | 'C') {
  const r = await serviceClient
    .from('mandatos_sepa')
    .select('id')
    .eq('identificador_mandato', `NIDO-LLAVE-${k}`)
    .single()
  ok(r, `id del mandato ${k}`)
  return r.data!.id
}

async function purgarUsuario(u: TestUser) {
  const sol = await serviceClient.rpc('solicitar_olvido_usuario', {
    p_usuario_id: u.id,
    p_centro_id: centro.id,
    p_inmediato: true,
  })
  ok(sol, 'petición de olvido de la tutora')
  ok(await serviceClient.rpc('purgar_sujeto_db', { p_solicitud_id: sol.data as string }), 'purga')
}

async function purgarNino(id: string) {
  const sol = await serviceClient.rpc('solicitar_olvido_nino', { p_nino_id: id, p_inmediato: true })
  ok(sol, 'petición de olvido del niño')
  ok(await serviceClient.rpc('purgar_sujeto_db', { p_solicitud_id: sol.data as string }), 'purga')
}

async function titularesQueVe(u: TestUser): Promise<string[]> {
  const { data, error } = await (
    await clientFor(u)
  ).rpc('titular_mandatos', {
    p_ids: [mandato.A, mandato.B, mandato.C],
  })
  if (error) throw new Error(`titular_mandatos: ${error.message}`)
  return (data ?? []).map((m) => m.titular).sort()
}

/** La fila con las siete columnas, como la leía la sesión antes (aquí, el servicio). */
async function filaDeAntes(id: string) {
  const r = await serviceClient
    .from('mandatos_sepa')
    // Literal: con una cadena compuesta el tipo de la fila se pierde. Son las de SIETE, una a una.
    .select(
      'id, identificador_mandato, documento_path, fecha_firma, estado, titular, titular_documento, titular_direccion, nombre_tecleado, firma_imagen, ip_address, user_agent'
    )
    .eq('id', id)
    .single()
  ok(r, 'fila de antes')
  return r.data!
}

beforeAll(async () => {
  ;[X, Y] = await Promise.all([
    createTestUser({ nombre: 'Admin mandato llave' }),
    createTestUser({ nombre: 'Profe mandato llave' }),
  ])
  centro = await createTestCentro('Mandato bajo llave')
  await asignarRol(X.id, centro.id, 'admin')
  await asignarRol(Y.id, centro.id, 'profe')
  for (const k of ['A', 'B', 'C', 'D'] as const) await familiaCon(k)

  // A y C, digitales, firmados por su tutora (con el PDF que compone la app, subido con su sesión); B, en papel,
  // registrado por la admin.
  ok(
    await firmarV3(await clientFor(tutor.A), 'registrar_mandato_sepa', argsMandato('A', 'digital')),
    'mandato A'
  )
  ok(
    await (await clientFor(X)).rpc('registrar_mandato_sepa', argsMandato('B', 'presencial')),
    'mandato B'
  )
  ok(
    await firmarV3(await clientFor(tutor.C), 'registrar_mandato_sepa', argsMandato('C', 'digital')),
    'mandato C'
  )
  for (const k of ['A', 'B', 'C'] as const) mandato[k] = await idDe(k)
  // D: un v1 de los que existen en producción (ver la cabecera: la excepción, y por qué).
  const v1 = insertarMandatoV1Existente(
    {
      centro_id: centro.id,
      familia_id: familia.D,
      nino_id: nino.D,
      usuario_id: tutor.D.id,
      titular: 'Titular D Llave',
      iban_ultimos4: '5766',
      metodo_firma: 'digital',
      identificador_mandato: 'NIDO-LLAVE-D',
      estado: 'activo',
      texto_hash: 'a'.repeat(64),
      fecha_firma: '2026-10-01T10:00:00Z',
    },
    { iban: IBAN }
  )
  if (v1.error) throw new Error(`mandato v1 de D: ${v1.error.code} ${v1.error.message}`)
  titularesAntes = await titularesQueVe(X)

  await purgarUsuario(tutor.A)
  await purgarNino(nino.B)
  await purgarUsuario(tutor.B)
}, 300_000)

afterAll(async () => {
  sesion.actual = null
  if (centro) {
    await serviceClient.from('accesos_datos_bloqueados').delete().eq('centro_id', centro.id)
    await serviceClient.from('lecturas_mandato_sepa').delete().eq('centro_id', centro.id)
    await serviceClient.from('olvido_solicitudes').delete().eq('centro_id', centro.id)
    borrarMandatos('centro_id', centro.id)
    await deleteTestCentro(centro.id)
  }
  for (const u of [X, Y, tutor.A, tutor.B, tutor.C, tutor.D]) if (u) await deleteTestUser(u.id)
}, 300_000)

describe('el mandato cerrado: sus datos del titular, bajo llave', () => {
  it('premisa: antes de las purgas, la admin veía los tres titulares', () => {
    expect(titularesAntes).toEqual(['Titular A Llave', 'Titular B Llave', 'Titular C Llave'])
  })

  it('la sesión no lee ninguna de las siete columnas de la tabla, tampoco la admin', async () => {
    const c = await clientFor(X)
    for (const col of SIETE) {
      const { error } = await c.from('mandatos_sepa').select(col).eq('id', mandato.C)
      expect.soft(error?.code, col).toBe('42501')
    }
  })

  it('titular_mandatos: el de quien firmó purgado (A) y el de la familia sin nadie (B), no; el abierto (C), sí', async () => {
    expect(await titularesQueVe(X)).toEqual(['Titular C Llave'])
  })

  it('la etiqueta de la familia sin nadie (B) también se cerró: la misma regla', async () => {
    const { data } = await (await clientFor(X))
      .from('familias')
      .select('etiqueta')
      .eq('id', familia.B)
      .single()
    expect(data?.etiqueta).toBe('[borrado]')
  })

  it('el PDF de A por la ruta normal: 403, sin dejar lectura', async () => {
    sesion.actual = await clientFor(X)
    const antes = await serviceClient
      .from('lecturas_mandato_sepa')
      .select('id', { count: 'exact', head: true })
      .eq('mandato_id', mandato.A)
    const res = await abrirPdf(new Request(`http://x/es/mandato-sepa/${mandato.A}?origen=ficha`), {
      params: Promise.resolve({ locale: 'es', mandatoId: mandato.A }),
    })
    expect(res.status).toBe(403)
    const despues = await serviceClient
      .from('lecturas_mandato_sepa')
      .select('id', { count: 'exact', head: true })
      .eq('mandato_id', mandato.A)
    expect(despues.count).toBe(antes.count)
  })

  it('ninguna sesión emite una URL firmada del PDF, ni de A ni de C, ni lo baja directamente', async () => {
    const rutaA = (await filaDeAntes(mandato.A)).documento_path!
    const rutaC = (await filaDeAntes(mandato.C)).documento_path!
    expect(rutaA && rutaC, 'premisa: los dos digitales tienen PDF').toBeTruthy()
    for (const u of [X, tutor.C]) {
      const c = await clientFor(u)
      for (const ruta of [rutaA, rutaC]) {
        const url = await c.storage.from('mandato-sepa').createSignedUrl(ruta, 3600)
        expect.soft(url.data?.signedUrl, `${u.id} ${ruta}`).toBeFalsy()
        const bajada = await c.storage.from('mandato-sepa').download(ruta)
        expect.soft(bajada.data, `${u.id} ${ruta}`).toBeNull()
      }
    }
  })

  it('con motivo, la admin abre el PDF de A y queda constancia; la profe, no', async () => {
    const accesos = async () =>
      (
        await serviceClient
          .from('accesos_datos_bloqueados')
          .select('id', { count: 'exact', head: true })
          .eq('sujeto_id', tutor.A.id)
      ).count ?? 0
    const antes = await accesos()
    const pedir = async (u: TestUser) => {
      sesion.actual = await clientFor(u)
      return abrirPdfBloqueado(
        new Request('http://x/es/datos-bloqueados/mandato', {
          method: 'POST',
          body: JSON.stringify({
            centroId: centro.id,
            sujetoTipo: 'usuario',
            sujetoId: tutor.A.id,
            mandatoId: mandato.A,
            motivoTipo: 'reclamacion',
            motivo: MOTIVO,
          }),
        })
      )
    }
    const res = await pedir(X)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/pdf')
    expect(await accesos()).toBe(antes + 1)
    expect((await pedir(Y)).status).toBe(403)
    expect(await accesos()).toBe(antes + 1)
  })

  it('con motivo, ver_datos_bloqueados da los siete datos de A (por la tutora) y de B (por el niño)', async () => {
    const c = await clientFor(X)
    for (const [tipo, id, k] of [
      ['usuario', tutor.A.id, 'A'],
      ['nino', nino.B, 'B'],
    ] as const) {
      const { data, error } = await c.rpc('ver_datos_bloqueados', {
        p_centro_id: centro.id,
        p_sujeto_tipo: tipo,
        p_sujeto_id: id,
        p_motivo_tipo: 'reclamacion',
        p_motivo: MOTIVO,
      })
      expect(error, k).toBeNull()
      const filas = (data as { apartados: Record<string, Array<Record<string, unknown>>> })
        .apartados.titular_mandato
      expect(filas, k).toEqual([
        expect.objectContaining({
          id: mandato[k],
          titular: `Titular ${k} Llave`,
          titular_documento: 'X1234567L',
          nombre_tecleado: `Titular ${k} Llave`,
        }),
      ])
    }
  })

  it('el export no entrega los siete datos ni el PDF de B; dice que están bloqueados', async () => {
    // B lo registró la admin: sale en su propio export (lo firmó ella), sin centro.
    const { data, error } = await (
      await clientFor(X)
    ).rpc('export_datos_sujeto', {
      p_sujeto_tipo: 'usuario',
      p_sujeto_id: X.id,
    })
    expect(error).toBeNull()
    const d = data as { mandatos_sepa: Array<Record<string, unknown>>; datos_bloqueados: unknown }
    const b = d.mandatos_sepa.find((m) => m.identificador_mandato === 'NIDO-LLAVE-B')
    expect(b, 'premisa: el mandato B sale en el export').toBeDefined()
    for (const k of [
      'titular',
      'titular_documento',
      'titular_direccion',
      'nombre_tecleado',
      'firma_imagen',
      'ip_firma',
      'navegador_firma',
      'documento_path',
    ])
      expect.soft(b, k).not.toHaveProperty(k)
    expect(JSON.stringify(d.datos_bloqueados)).toContain('titular_mandato')
  })
})

describe('control positivo: con el titular vivo (C), cada lector devuelve lo mismo que hoy', () => {
  it('la página del alta (getMandatoDelAlta, la consulta sacada de la página)', async () => {
    const antes = await filaDeAntes(mandato.C)
    const r = await getMandatoDelAlta(await clientFor(tutor.C), nino.C, tutor.C.id)
    expect(r).toEqual({
      id: antes.id,
      titular: antes.titular,
      identificador_mandato: antes.identificador_mandato,
      documento_path: antes.documento_path,
    })
  })

  it('familiaTieneMandatoActivo, para la tutora y para la admin', async () => {
    const antes = await serviceClient
      .from('mandatos_sepa')
      .select('iban_ultimos4, titular, identificador_mandato, fecha_firma, metodo_firma')
      .eq('id', mandato.C)
      .single()
    for (const u of [tutor.C, X]) {
      sesion.actual = await clientFor(u)
      expect(await familiaTieneMandatoActivo(familia.C)).toEqual({
        ultimos4: antes.data!.iban_ultimos4,
        titular: antes.data!.titular,
        identificador_mandato: antes.data!.identificador_mandato,
        fecha_firma: antes.data!.fecha_firma,
        metodo_firma: antes.data!.metodo_firma,
      })
    }
  })

  it('getAltaDocumentacion (la documentación del niño, para Dirección)', async () => {
    const antes = await filaDeAntes(mandato.C)
    sesion.actual = await clientFor(X)
    const r = await getAltaDocumentacion(nino.C)
    expect(r.mandato).toEqual({
      estado: antes.estado,
      titular: antes.titular,
      identificador_mandato: antes.identificador_mandato,
      fecha_firma: antes.fecha_firma,
      mandato_id: antes.documento_path ? antes.id : null,
    })
  })

  it('getAvanceAltas (no lee los siete): sigue leyendo el mandato de la familia', async () => {
    const r = await getAvanceAltas(await clientFor(X), centro.id, [nino.C])
    expect(r).not.toBeNull()
    expect(JSON.stringify(r!.get(nino.C))).toContain('sepa')
  })

  it('getMandatosPorRefirmar (no lee los siete): la misma lista que la consulta de siempre, con el v1 de D', async () => {
    const antes = await serviceClient
      .from('mandatos_sepa')
      .select('familia_id, fecha_firma, familias!inner(etiqueta)')
      .eq('centro_id', centro.id)
      .eq('estado', 'activo')
      .eq('version_canonico', 1)
      .is('deleted_at', null)
    // Premisa, primero: hay algo que comparar. Sin el v1 de D esto era vacío contra vacío, en verde.
    expect(
      antes.data?.map((m) => m.familia_id),
      'premisa: el v1 de D está montado'
    ).toEqual([familia.D])
    const r = await getMandatosPorRefirmar(await clientFor(X), centro.id)
    expect(r).toEqual(
      antes.data!.map((m) => ({
        familiaId: m.familia_id,
        etiqueta: m.familias.etiqueta,
        fechaFirma: m.fecha_firma,
      }))
    )
  })

  it('el export de la tutora viva: el mandato con sus siete datos, los de la tabla', async () => {
    const antes = await filaDeAntes(mandato.C)
    const rec = await recolectarUsuario(await clientFor(X), serviceClient, tutor.C.id, {
      centroId: centro.id,
    })
    expect(rec, 'premisa: la admin alcanza a la tutora').not.toBeNull()
    const m = (rec!.data.mandatos_sepa as Array<Record<string, unknown>>).find(
      (x) => x.identificador_mandato === 'NIDO-LLAVE-C'
    )
    expect(m).toEqual(
      expect.objectContaining({
        titular: antes.titular,
        titular_documento: antes.titular_documento,
        titular_direccion: antes.titular_direccion,
        nombre_tecleado: antes.nombre_tecleado,
      })
    )
  })

  it('el PDF de C por la ruta normal: los mismos bytes que el fichero guardado, para la tutora y la admin', async () => {
    const ruta = (await filaDeAntes(mandato.C)).documento_path!
    const guardado = await serviceClient.storage.from('mandato-sepa').download(ruta)
    const bytes = new Uint8Array(await guardado.data!.arrayBuffer())
    for (const u of [tutor.C, X]) {
      sesion.actual = await clientFor(u)
      const res = await abrirPdf(
        new Request(`http://x/es/mandato-sepa/${mandato.C}?origen=ficha`),
        {
          params: Promise.resolve({ locale: 'es', mandatoId: mandato.C }),
        }
      )
      expect(res.status).toBe(200)
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes)
    }
  })
})
