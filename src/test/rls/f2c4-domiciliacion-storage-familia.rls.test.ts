import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  asignarRol,
  clientFor,
  createTestCentro,
  createTestFamilia,
  createTestNino,
  createTestUser,
  crearFamiliaTutor,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
  datosMandatoV2,
  type TestCentro,
} from './setup'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/db'
import { borrarMandatos } from './mandatos-como-postgres'
import { firmarV3 } from './mandato-v3-de-test'

/**
 * F-2c-4 — el TUTOR gestiona la domiciliación SEPA de su familia desde `/family/recibos` con
 * firma DIGITAL. Verifica dos capas:
 *
 *  A) RLS de **Storage** del path FAMILIA-scoped (migración
 *     `20260727120000_phase_f2c4_mandato_storage_familia`): el tutor sube/lee bajo
 *     `{centro}/familia/{suFamilia}/…`, NO bajo la de otra familia; y las políticas nino-scoped
 *     de F11-G-0 (`{centro}/{ninoSuyo}/mandato.pdf`) siguen funcionando (no regresión: se AÑADEN
 *     políticas, no se reemplazan). Sustituido el 2026-11-22: la app ya no sube por la ruta del
 *     niño (el fichero se llama por el sello, en la de la familia), y la migración 2 del cierre del
 *     mandato (`20270204120000`) quita esa política: el caso de abajo ahora espera el rechazo.
 *
 *  B) Las RPCs por familia con params DIGITALES tal como las llama el route del tutor:
 *     `registrar` (familia sin mandato) → activo, metodo='digital', documento_path del path
 *     familia; `sustituir` → el viejo queda 'revocado' (conservado) y el nuevo 'activo' digital.
 */

// Bytes mínimos (el bucket valida el contentType declarado, no el binario).
const PDF = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])
const IBAN_1 = 'ES7620770024003102575766'
const IBAN_2 = 'ES9121000418450200051332'

// Los datos del v2 del centro del fichero; sin ellos, la llamada da v1_cerrado (20261230120000).
let v2 = {} as ReturnType<typeof datosMandatoV2>

function argsDigital(familiaId: string, iban: string, id: string, documentoPath: string) {
  return {
    p_familia_id: familiaId,
    p_nino_id: null,
    p_iban: iban,
    p_titular: 'Ana Pérez',
    p_identificador_mandato: id,
    p_documento_path: documentoPath,
    p_firma_imagen: 'data:image/png;base64,iVBORw0KGgo=',
    p_nombre_tecleado: 'Ana Pérez',
    p_texto_hash: 'a'.repeat(64),
    ...v2,
    p_ip_address: null,
    p_user_agent: 'test',
    p_fecha_firma: '2026-03-01T10:00:00Z',
    p_metodo: 'digital',
  } as never
}

describe('F-2c-4 — domiciliación del tutor (storage familia + RPC digital)', () => {
  let centro: TestCentro
  let familiaA: string
  let familiaB: string
  let tutorA: TestUser
  let tutorB: TestUser
  let ninoA: { id: string }
  let cTutorA: SupabaseClient<Database>

  const creados: { bucket: string; path: string }[] = []

  beforeAll(async () => {
    centro = await createTestCentro('Centro F2C4')
    v2 = datosMandatoV2(centro)
    familiaA = await createTestFamilia(centro.id)
    familiaB = await createTestFamilia(centro.id)

    tutorA = await createTestUser({ nombre: 'Tutor A F2C4' })
    tutorB = await createTestUser({ nombre: 'Tutor B F2C4' })
    await asignarRol(tutorA.id, centro.id, 'tutor_legal')
    await asignarRol(tutorB.id, centro.id, 'tutor_legal')
    await crearFamiliaTutor(familiaA, tutorA.id, 'titular')
    await crearFamiliaTutor(familiaB, tutorB.id, 'titular')

    // Niño con vínculo a tutorA → para la NO-regresión del path nino-scoped (es_tutor_legal_de).
    ninoA = await createTestNino(centro.id)
    await crearVinculo(ninoA.id, tutorA.id, 'tutor_legal_principal')

    cTutorA = await clientFor(tutorA)
  }, 60_000)

  afterAll(async () => {
    for (const o of creados) await serviceClient.storage.from(o.bucket).remove([o.path])
    borrarMandatos('centro_id', centro.id)
    await deleteTestUser(tutorA.id)
    await deleteTestUser(tutorB.id)
    await deleteTestCentro(centro.id)
  }, 60_000)

  async function subir(user: TestUser, path: string) {
    const client = await clientFor(user)
    const res = await client.storage
      .from('mandato-sepa')
      // Como la app (`mandato-v3-servidor`): sin sobrescribir. Desde `20270221120000` ninguna sesión lee el bucket,
      // y subir sin `upsert` no lo necesita (medido en la CI el 2026-12-02); las rutas de este test son únicas.
      .upload(path, PDF, { contentType: 'application/pdf', upsert: false })
    if (!res.error) creados.push({ bucket: 'mandato-sepa', path })
    return res
  }

  // ─── A) Storage familia-scoped ───────────────────────────────────────────────
  it('el tutor sube el PDF bajo {centro}/familia/{SU familia}/…', async () => {
    const res = await subir(tutorA, `${centro.id}/familia/${familiaA}/mandato-${Date.now()}.pdf`)
    expect(res.error).toBeNull()
  })

  it('el tutor NO puede subir bajo la ruta de OTRA familia', async () => {
    const res = await subir(tutorB, `${centro.id}/familia/${familiaA}/mandato-${Date.now()}.pdf`)
    expect(res.error).not.toBeNull()
  })

  it('ninguna sesión firma un enlace del bucket: ni el tutor lo suyo ni lo de otra familia (20270221120000)', async () => {
    // Decisión del 2026-12-02: una URL firmada sobrevive al cierre del mandato hasta que caduca (medido), así que
    // ninguna sesión puede emitirlas. El PDF lo sirve la ruta (`/mandato-sepa/[id]`), con el servidor.
    const propio = `${centro.id}/familia/${familiaA}/mandato-${Date.now()}.pdf`
    // Premisa: subir sigue funcionando sin poder leer el bucket.
    expect((await subir(tutorA, propio)).error).toBeNull()

    const propia = await cTutorA.storage.from('mandato-sepa').createSignedUrl(propio, 60)
    expect(propia.data?.signedUrl).toBeFalsy()

    const cB = await clientFor(tutorB)
    const ajeno = await cB.storage.from('mandato-sepa').createSignedUrl(propio, 60)
    expect(ajeno.data?.signedUrl).toBeFalsy()
  })

  it('la ruta del niño ya no admite mandatos: el tutor no sube {centro}/{ninoSuyo}/mandato.pdf (migración 2)', async () => {
    // 20270204120000 quita `mandato_sepa_insert` (la del niño): los mandatos nuevos van por la de
    // la familia. Hasta entonces este test afirmaba lo contrario, «hasta la migración 2».
    const res = await subir(tutorA, `${centro.id}/${ninoA.id}/mandato.pdf`)
    expect(res.error?.message ?? 'SIN ERROR: subió').toMatch(/row-level security/i)
  })

  // ─── B) RPC digital (registrar → sustituir) ──────────────────────────────────
  it('registrar digital: 1 activo, metodo=digital, documento_path del path familia', async () => {
    const path = `${centro.id}/familia/${familiaA}/mandato-reg.pdf`
    const { error } = await firmarV3(
      cTutorA,
      'registrar_mandato_sepa',
      argsDigital(familiaA, IBAN_1, 'NIDO-F2C4-REG', path)
    )
    expect(error).toBeNull()

    const { data } = await serviceClient
      .from('mandatos_sepa')
      .select('metodo_firma, documento_path, iban_ultimos4, estado')
      .eq('familia_id', familiaA)
      .eq('estado', 'activo')
      .is('deleted_at', null)
      .maybeSingle()
    expect(data?.metodo_firma).toBe('digital')
    // Un digital nuevo es v3 (20270204120000): el fichero se llama por su sello, en la ruta de la familia.
    expect(data?.documento_path).toMatch(
      new RegExp(`^${centro.id}/familia/${familiaA}/mandato-[0-9a-f]{64}\\.pdf$`)
    )
    expect(data?.iban_ultimos4).toBe('5766')
  })

  it('sustituir digital: viejo revocado (conservado), nuevo activo digital', async () => {
    const path = `${centro.id}/familia/${familiaA}/mandato-sust.pdf`
    const { error } = await firmarV3(
      cTutorA,
      'sustituir_mandato_sepa',
      argsDigital(familiaA, IBAN_2, 'NIDO-F2C4-SUST', path)
    )
    expect(error).toBeNull()

    const { data: activos } = await serviceClient
      .from('mandatos_sepa')
      .select('iban_ultimos4, metodo_firma')
      .eq('familia_id', familiaA)
      .eq('estado', 'activo')
      .is('deleted_at', null)
    expect(activos).toHaveLength(1)
    expect(activos![0].iban_ultimos4).toBe('1332')
    expect(activos![0].metodo_firma).toBe('digital')

    const { data: revocados } = await serviceClient
      .from('mandatos_sepa')
      .select('iban_ultimos4')
      .eq('familia_id', familiaA)
      .eq('estado', 'revocado')
      .is('deleted_at', null)
    expect((revocados ?? []).map((r) => r.iban_ultimos4)).toContain('5766')
  })
})
