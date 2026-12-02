import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  crearFamiliaTutor,
  crearVinculo,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestNino,
  type TestUser,
  datosMandatoV2,
  type TestCentro,
  antesDeValidar,
} from './setup'
import { insertarRecibos, pasarAEnviadoComoMarcar } from './remesa-como-sus-funciones'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/db'
import { borrarMandatos } from './mandatos-como-postgres'
import { firmarV3 } from './mandato-v3-de-test'

/**
 * F12-B-5 — RLS/reglas de la remesa SEPA. Verifica:
 *  1) CONGELADO AFINADO: en un recibo REGULAR de un mes CERRADO, el paso a enviado_banco
 *     que da marcar_remesa_enviada PASA (ciclo de cobro; desde 20261222120000 la sesión ya no
 *     lo da por fuera); un UPDATE de total_centimos FALLA con P0001 (contenido económico
 *     inmutable, decisión F/J).
 *  2) get_mandatos_remesa: admin descifra el IBAN de los recibos de la remesa; un
 *     tutor (no admin) es rechazado.
 *  3) set/get_datos_acreedor: round-trip del IBAN cifrado del acreedor; tutor rechazado.
 */

const IBAN_DEUDOR = 'ES7620770024003102575766'
const IBAN_ACREEDOR = 'ES9121000418450200051332'
const CID = 'ES00ZZZ00000000000'
const BIC = 'CAIXESBBXXX'

describe('F12-B-5 — remesa SEPA (congelado afinado · RPCs)', () => {
  let centroA: TestCentro
  let ninoA: TestNino
  let adminA: TestUser
  let tutorA: TestUser
  let cAdminA: SupabaseClient<Database>
  let cTutorA: SupabaseClient<Database>
  let reciboId: string
  let remesaId: string
  const anio = 2025
  const mes = 3

  beforeAll(async () => {
    centroA = await createTestCentro('Centro A F12B5')
    const cursoA = await createTestCurso(centroA.id)
    const aulaA = await createTestAula(centroA.id, cursoA.id)
    ninoA = await createTestNino(centroA.id, 'Nino A F12B5')
    await matricular(ninoA.id, aulaA.id, cursoA.id)

    adminA = await createTestUser({ nombre: 'Admin A F12B5' })
    tutorA = await createTestUser({ nombre: 'Tutor A F12B5' })
    await asignarRol(adminA.id, centroA.id, 'admin')
    await crearVinculo(ninoA.id, tutorA.id, 'tutor_legal_principal', {})
    // F-2c-1: el mandato es de la familia → el tutor debe pertenecer a `familia_tutores`
    // (gate `es_tutor_de_familia`), no solo a `vinculos_familiares`.
    await crearFamiliaTutor(ninoA.familia_id, tutorA.id, 'titular')
    cAdminA = await clientFor(adminA)
    cTutorA = await clientFor(tutorA)

    // Recibo regular SEPA (mes AÚN abierto: pasa el trigger en INSERT).
    // En borrador y validado como lo pasa confirmar_recibo (20261223120000).
    const [idRecibo] = await insertarRecibos([
      {
        centro_id: centroA.id,
        familia_id: ninoA.familia_id, // F-4-1: recibos a grano familia
        nino_id: ninoA.id,
        anio,
        mes,
        metodo: 'sepa' as const,
        estado: 'pendiente_procesar' as const,
        total_centimos: 10000,
        es_esporadico: false,
      },
    ])
    reciboId = idRecibo

    // Mandato SEPA activo de la FAMILIA del niño (vía RPC del tutor: cifra el IBAN).
    // 2026-11-20: el mandato del alta, antes de validar (con la familia validada, va a la cola).
    const { error: mandatoErr } = await antesDeValidar(ninoA.familia_id, () =>
      firmarV3(cTutorA, 'registrar_mandato_sepa', {
        p_familia_id: ninoA.familia_id,
        p_nino_id: ninoA.id,
        p_iban: IBAN_DEUDOR,
        p_titular: 'Ana Pérez',
        p_identificador_mandato: 'NIDO-F12B5-TUT-1',
        p_documento_path: '',
        p_firma_imagen: '',
        p_nombre_tecleado: 'Ana Pérez',
        p_texto_hash: 'a'.repeat(64),
        ...datosMandatoV2(centroA),
        p_ip_address: null,
        p_user_agent: 'test',
        p_fecha_firma: '2025-02-01T10:00:00Z',
      })
    )
    if (mandatoErr) throw new Error(`mandato: ${mandatoErr.message}`)

    // Remesa borrador + enlace del recibo.
    const { data: remesa } = await serviceClient
      .from('remesas')
      .insert({ centro_id: centroA.id, anio, mes, estado: 'borrador' })
      .select('id')
      .single()
    remesaId = remesa!.id
    await serviceClient
      .from('recibos_remesa')
      .insert({ centro_id: centroA.id, remesa_id: remesaId, recibo_id: reciboId })

    // Cerrar el mes (inserta cierre_mensual → el trigger de congelado ya aplica).
    await serviceClient
      .from('cierre_mensual')
      .insert({ centro_id: centroA.id, anio, mes, cerrado_por: adminA.id })
  }, 60_000)

  afterAll(async () => {
    // Orden: quitar el cierre ANTES de borrar recibos (el trigger bloquea DELETE de
    // recibo regular de mes cerrado). serviceClient bypassa RLS.
    await serviceClient.from('recibos_remesa').delete().eq('centro_id', centroA.id)
    await serviceClient.from('remesas').delete().eq('centro_id', centroA.id)
    await serviceClient.from('cierre_mensual').delete().eq('centro_id', centroA.id)
    await serviceClient.from('recibos').delete().eq('centro_id', centroA.id)
    borrarMandatos('centro_id', centroA.id)
    await deleteTestUser(adminA.id)
    await deleteTestUser(tutorA.id)
    await deleteTestCentro(centroA.id)
  }, 60_000)

  // El avance a enviado_banco solo lo da marcar_remesa_enviada (20261222120000), que es SECURITY
  // DEFINER: el congelado lo ve con la sesión de quien la llama (mira `auth.role()`, el claim, no el
  // rol de ejecución). Por psql y sin JWT lo ve igual, y eso es lo que se prueba aquí.
  it('en un mes cerrado, la sesión ya no pasa el recibo a enviado_banco por fuera', async () => {
    const { data: cerrado } = await serviceClient
      .from('cierre_mensual')
      .select('id')
      .eq('centro_id', centroA.id)
      .eq('anio', anio)
      .eq('mes', mes)
    expect(cerrado).toHaveLength(1)
    const { error } = await cAdminA
      .from('recibos')
      .update({ estado: 'enviado_banco', fecha_envio_banco: '2025-03-05' })
      .eq('id', reciboId)
    expect(error?.hint).toBe('enviado_solo_por_marcar')
  })

  it('congelado afinado: en un mes cerrado, el paso a enviado_banco como lo da su función PASA', async () => {
    pasarAEnviadoComoMarcar([reciboId], '2025-03-05')
    const { data } = await serviceClient
      .from('recibos')
      .select('estado, fecha_envio_banco')
      .eq('id', reciboId)
      .single()
    expect(data).toEqual({ estado: 'enviado_banco', fecha_envio_banco: '2025-03-05' })
  })

  it('congelado: UPDATE de total_centimos en recibo de mes cerrado FALLA con P0001', async () => {
    const { error } = await cAdminA
      .from('recibos')
      .update({ total_centimos: 99999 })
      .eq('id', reciboId)
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    expect(error?.code).toBe('P0001')
    // El rechazo de `congelar_si_mes_cerrado` (no tiene HINT): se afirma su mensaje, para que un
    // P0001 de otra defensa no pase por este.
    expect(error?.message).toBe('recibo confirmado: inmutable salvo estado/fecha de cobro')
  })

  it('get_mandatos_remesa: el servidor descifra el IBAN del deudor de la remesa', async () => {
    // `20270221120000`: la lee el servidor, después de que la ruta autorice la sesión; ninguna sesión la llama.
    const { data, error } = await serviceClient.rpc('get_mandatos_remesa', {
      p_remesa_id: remesaId,
    })
    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    const fila = data![0]
    expect(fila.iban).toBe(IBAN_DEUDOR)
    expect(fila.identificador_mandato).toBe('NIDO-F12B5-TUT-1')
    expect(fila.titular).toBe('Ana Pérez')
    expect(fila.fecha_mandato).not.toBeNull()
  })

  it('get_mandatos_remesa: la admin, llamándola a pelo, es rechazada (42501; decisión del 2026-12-02)', async () => {
    const { data, error } = await cAdminA.rpc('get_mandatos_remesa', { p_remesa_id: remesaId })
    expect(error?.code).toBe('42501')
    expect(data).toBeNull()
  })

  it('get_mandatos_remesa: un tutor (no admin) es rechazado', async () => {
    const { error } = await cTutorA.rpc('get_mandatos_remesa', { p_remesa_id: remesaId })
    expect(error).not.toBeNull()
  })

  it('set/get_datos_acreedor: round-trip del IBAN cifrado del acreedor (admin)', async () => {
    const { error: errSet } = await cAdminA.rpc('set_datos_acreedor', {
      p_centro_id: centroA.id,
      p_identificador_acreedor: CID,
      p_bic_acreedor: BIC,
      p_iban: IBAN_ACREEDOR,
    })
    expect(errSet).toBeNull()

    const { data, error } = await cAdminA.rpc('get_datos_acreedor', { p_centro_id: centroA.id })
    expect(error).toBeNull()
    const fila = data![0]
    expect(fila.identificador_acreedor).toBe(CID)
    expect(fila.bic_acreedor).toBe(BIC)
    expect(fila.iban).toBe(IBAN_ACREEDOR)
  })

  it('datos_acreedor: un tutor (no admin) no puede escribir ni leer', async () => {
    const { error: errSet } = await cTutorA.rpc('set_datos_acreedor', {
      p_centro_id: centroA.id,
      p_identificador_acreedor: CID,
      p_bic_acreedor: BIC,
      p_iban: IBAN_ACREEDOR,
    })
    expect(errSet).not.toBeNull()

    const { error: errGet } = await cTutorA.rpc('get_datos_acreedor', { p_centro_id: centroA.id })
    expect(errGet).not.toBeNull()
  })
})
