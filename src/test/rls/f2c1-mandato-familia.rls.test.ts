import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  asignarProfeAula,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestFamilia,
  createTestNino,
  createTestUser,
  crearFamiliaTutor,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestNino,
  type TestUser,
  datosMandatoV2,
  type TestCentro,
} from './setup'
import { insertarRecibos } from './remesa-como-sus-funciones'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/db'
import { borrarMandatos, insertarMandato } from './mandatos-como-postgres'
import { firmarV3 } from './mandato-v3-de-test'

/**
 * F-2c-1 — el mandato SEPA es de la FAMILIA (nino_id relajado a nullable; cuelga de
 * familia_id). Verifica:
 *  1) `registrar_mandato_sepa(p_familia_id, …)` crea 1 fila activa con familia_id set;
 *     el centro_id se DERIVA de familia_id (no de nino_id, que es informativo/opcional).
 *  2) Un 2º `registrar` en la misma familia con el mismo IBAN crea un mandato nuevo y deja el
 *     anterior revocado (2026-11-22, decisión 3 del cierre del mandato; SUSTITUYE al UPSERT en su
 *     sitio de F-2c-1); sigue habiendo 1 solo activo; un INSERT crudo de un 2º activo viola el
 *     índice único.
 *  3) `sustituir_mandato_sepa`: el activo pasa a 'revocado' (conservado, deleted_at NULL)
 *     y el nuevo queda 'activo'; solo 1 activo tras sustituir.
 *  4) `get_mandatos_remesa` resuelve el IBAN del deudor por la FAMILIA del niño del recibo.
 *  5) Gate del alta (2º hijo): la familia con mandato lo tiene visible al consultar por la
 *     familia del 2º hijo, sin volver a firmar.
 *  6) authz: admin y tutor de la familia OK; tutor de otra familia y profe → denegados.
 */

const IBAN_1 = 'ES7620770024003102575766'
const IBAN_2 = 'ES9121000418450200051332'

// Los datos del v2 del centro del fichero; sin ellos, la llamada da v1_cerrado (20261230120000).
let v2 = {} as ReturnType<typeof datosMandatoV2>

function argsMandato(familiaId: string, ninoId: string | null, iban: string, id: string) {
  return {
    p_familia_id: familiaId,
    p_nino_id: ninoId,
    p_iban: iban,
    p_titular: 'Ana Pérez',
    p_identificador_mandato: id,
    p_documento_path: '',
    p_firma_imagen: '',
    p_nombre_tecleado: 'Ana Pérez',
    p_texto_hash: 'a'.repeat(64),
    ...v2,
    p_ip_address: null,
    p_user_agent: 'test',
    p_fecha_firma: '2026-02-01T10:00:00Z',
  } as never
}

describe('F-2c-1 — mandato SEPA de FAMILIA', () => {
  let centroA: TestCentro
  let familiaA: string
  let ninoA1: { id: string }
  let ninoA2: { id: string }
  let adminA: TestUser
  let profeA: TestUser
  let tutorA: TestUser
  let ninoOtro: TestNino
  let tutorOtro: TestUser
  let tutorSolo: TestUser
  let cAdminA: SupabaseClient<Database>
  let cProfeA: SupabaseClient<Database>
  let cTutorA: SupabaseClient<Database>
  let cTutorOtro: SupabaseClient<Database>
  let cTutorSolo: SupabaseClient<Database>

  async function insertarNino(familiaId: string, nombre: string): Promise<{ id: string }> {
    const { data, error } = await serviceClient
      .from('ninos')
      .insert({
        requiere_ambos_firmantes: false,
        centro_id: centroA.id,
        familia_id: familiaId,
        nombre,
        primer_apellido: 'Test',
        fecha_nacimiento: '2024-03-15',
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`insertarNino falló: ${error?.message}`)
    return { id: data.id }
  }

  beforeAll(async () => {
    centroA = await createTestCentro('Centro A F2C1')
    v2 = datosMandatoV2(centroA)
    const cursoA = await createTestCurso(centroA.id)
    const aulaA = await createTestAula(centroA.id, cursoA.id)

    // Una familia con DOS hijos (para el caso "2º hijo": mandato de familia, no de niño).
    familiaA = await createTestFamilia(centroA.id)
    ninoA1 = await insertarNino(familiaA, 'Nino A1 F2C1')
    ninoA2 = await insertarNino(familiaA, 'Nino A2 F2C1')
    await matricular(ninoA1.id, aulaA.id, cursoA.id)
    // 2026-11-20 (`20270201120000`): este fichero mide el mandato de la familia EN SU ALTA (registrar,
    // el reintento, sustituir). Con la familia validada eso va a la cola (`prueba-tras-validar`): aquí
    // la matrícula sigue en su alta.
    const enAlta = await serviceClient
      .from('matriculas')
      .update({ estado: 'pendiente' })
      .eq('nino_id', ninoA1.id)
    if (enAlta.error) throw new Error(`en alta: ${enAlta.error.message}`)

    adminA = await createTestUser({ nombre: 'Admin A F2C1' })
    profeA = await createTestUser({ nombre: 'Profe A F2C1' })
    tutorA = await createTestUser({ nombre: 'Tutor A F2C1' })
    await asignarRol(adminA.id, centroA.id, 'admin')
    await asignarRol(profeA.id, centroA.id, 'profe')
    await asignarProfeAula(profeA.id, aulaA.id, cursoA.id)
    await crearVinculo(ninoA1.id, tutorA.id, 'tutor_legal_principal', {})
    await crearFamiliaTutor(familiaA, tutorA.id, 'titular')

    // Otra familia + su tutor (aislamiento entre familias).
    ninoOtro = await createTestNino(centroA.id, 'Nino Otro F2C1')
    tutorOtro = await createTestUser({ nombre: 'Tutor Otro F2C1' })
    await crearFamiliaTutor(ninoOtro.familia_id, tutorOtro.id, 'titular')

    // Tutor propio para la familia "solo" del test de centro_id/nino_id NULL (no reutiliza
    // tutorA, que ya está en familiaA — una familia por adulto y centro).
    tutorSolo = await createTestUser({ nombre: 'Tutor Solo F2C1' })

    cAdminA = await clientFor(adminA)
    cProfeA = await clientFor(profeA)
    cTutorA = await clientFor(tutorA)
    cTutorOtro = await clientFor(tutorOtro)
    cTutorSolo = await clientFor(tutorSolo)
  }, 60_000)

  afterAll(async () => {
    borrarMandatos('centro_id', centroA.id)
    await deleteTestUser(adminA.id)
    await deleteTestUser(profeA.id)
    await deleteTestUser(tutorA.id)
    await deleteTestUser(tutorOtro.id)
    await deleteTestUser(tutorSolo.id)
    await deleteTestCentro(centroA.id)
  }, 60_000)

  it('registra el mandato de la familia: 1 activo, familia_id set, centro_id derivado de familia', async () => {
    const { error } = await firmarV3(
      cTutorA,
      'registrar_mandato_sepa',
      argsMandato(familiaA, ninoA1.id, IBAN_1, 'NIDO-F2C1-1')
    )
    expect(error).toBeNull()

    const { data } = await serviceClient
      .from('mandatos_sepa')
      .select('id, familia_id, centro_id, estado')
      .eq('familia_id', familiaA)
      .eq('estado', 'activo')
      .is('deleted_at', null)
    expect(data).toHaveLength(1)
    expect(data![0].familia_id).toBe(familiaA)
    // centro_id derivado de familia_id por el trigger (no de nino_id).
    expect(data![0].centro_id).toBe(centroA.id)
  })

  it('registrar con el MISMO IBAN (reintento del alta) crea un mandato nuevo y conserva el anterior, revocado', async () => {
    // 2026-11-22 (decisión 3 del cierre del mandato, «Una firma no se borra»: SUSTITUYE a la regla de
    // F-2c-1, que lo actualizaba en su sitio). Mismo IBAN_1 con espacios y otro identificador:
    // normaliza (quita espacios, mayúsculas), revoca el activo y crea otro.
    const { error } = await firmarV3(
      cTutorA,
      'registrar_mandato_sepa',
      argsMandato(familiaA, ninoA1.id, 'ES76 2077 0024 0031 0257 5766', 'NIDO-F2C1-1B')
    )
    expect(error).toBeNull()

    const { data: activos } = await serviceClient
      .from('mandatos_sepa')
      .select('id, identificador_mandato')
      .eq('familia_id', familiaA)
      .eq('estado', 'activo')
      .is('deleted_at', null)
    expect(activos).toHaveLength(1)
    expect(activos![0].identificador_mandato).toBe('NIDO-F2C1-1B')

    // La firma anterior sigue: revocada, con su identificador.
    const { data: revocados } = await serviceClient
      .from('mandatos_sepa')
      .select('identificador_mandato')
      .eq('familia_id', familiaA)
      .eq('estado', 'revocado')
    expect((revocados ?? []).map((r) => r.identificador_mandato)).toEqual(['NIDO-F2C1-1'])
  })

  it('registrar con un IBAN DISTINTO estando la familia con mandato activo → RAISE, no pisa', async () => {
    const { error } = await firmarV3(
      cTutorA,
      'registrar_mandato_sepa',
      argsMandato(familiaA, ninoA1.id, IBAN_2, 'NIDO-F2C1-OTRO')
    )
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/mandato_activo_otro_iban/)

    // El mandato activo NO cambió (sigue el del reintento, NIDO-F2C1-1B) y no hay filas nuevas: el
    // único revocado es el que dejó el reintento.
    const { data: activos } = await serviceClient
      .from('mandatos_sepa')
      .select('id, identificador_mandato')
      .eq('familia_id', familiaA)
      .eq('estado', 'activo')
      .is('deleted_at', null)
    expect(activos).toHaveLength(1)
    expect(activos![0].identificador_mandato).toBe('NIDO-F2C1-1B')
    const { data: revocados } = await serviceClient
      .from('mandatos_sepa')
      .select('identificador_mandato')
      .eq('familia_id', familiaA)
      .eq('estado', 'revocado')
    expect((revocados ?? []).map((r) => r.identificador_mandato)).toEqual(['NIDO-F2C1-1'])
  })

  it('el índice único rechaza un 2º mandato ACTIVO insertado a mano en la familia', async () => {
    const { error } = insertarMandato({
      centro_id: centroA.id,
      familia_id: familiaA,
      nino_id: ninoA1.id,
      usuario_id: tutorA.id,
      iban_cifrado: '\\x00', // bytea dummy; el índice salta antes de importar el valor
      titular: 'Duplicado',
      identificador_mandato: 'NIDO-F2C1-DUP',
      estado: 'activo',
    })
    expect(error).not.toBeNull()
    expect(error?.code).toBe('23505') // unique_violation
  })

  it('centro_id se deriva de familia_id aunque nino_id sea NULL (informativo)', async () => {
    // Familia NUEVA con un tutor NUEVO propio: `tutorA` ya pertenece a `familiaA` y el índice
    // `ux_familia_tutores_usuario_centro` (una familia por adulto y centro) rechazaría
    // reutilizarlo: familiaSolo es del mismo centro.
    const familiaSolo = await createTestFamilia(centroA.id)
    await crearFamiliaTutor(familiaSolo, tutorSolo.id, 'titular')
    const { error } = await firmarV3(
      cTutorSolo,
      'registrar_mandato_sepa',
      argsMandato(familiaSolo, null, IBAN_1, 'NIDO-F2C1-SOLO')
    )
    expect(error).toBeNull()

    const { data } = await serviceClient
      .from('mandatos_sepa')
      .select('centro_id, nino_id')
      .eq('familia_id', familiaSolo)
      .maybeSingle()
    expect(data?.nino_id).toBeNull()
    expect(data?.centro_id).toBe(centroA.id)
  })

  it('sustituir: el activo pasa a revocado (conservado) y el nuevo queda activo; 1 solo activo', async () => {
    const { error } = await firmarV3(
      cTutorA,
      'sustituir_mandato_sepa',
      argsMandato(familiaA, ninoA1.id, IBAN_1, 'NIDO-F2C1-SUST')
    )
    expect(error).toBeNull()

    const { data: activos } = await serviceClient
      .from('mandatos_sepa')
      .select('id, identificador_mandato')
      .eq('familia_id', familiaA)
      .eq('estado', 'activo')
      .is('deleted_at', null)
    expect(activos).toHaveLength(1)
    expect(activos![0].identificador_mandato).toBe('NIDO-F2C1-SUST')

    // El anterior se conserva como 'revocado' (deleted_at NULL).
    const { data: revocados } = await serviceClient
      .from('mandatos_sepa')
      .select('id')
      .eq('familia_id', familiaA)
      .eq('estado', 'revocado')
      .is('deleted_at', null)
    expect((revocados ?? []).length).toBeGreaterThanOrEqual(1)
  })

  it('gate del alta (2º hijo): la familia con mandato lo tiene al consultar por la familia del 2º hijo', async () => {
    // El 2º hijo comparte familia_id → la consulta del gate (por familia) encuentra el mandato
    // sin registrar uno nuevo.
    const { data: ninoRow } = await cAdminA
      .from('ninos')
      .select('familia_id')
      .eq('id', ninoA2.id)
      .maybeSingle()
    const { data: mandato } = await cAdminA
      .from('mandatos_sepa')
      .select('id')
      .eq('familia_id', ninoRow!.familia_id!)
      .eq('estado', 'activo')
      .is('deleted_at', null)
      .maybeSingle()
    expect(mandato).not.toBeNull()
  })

  it('get_mandatos_remesa resuelve el IBAN del deudor por la FAMILIA del niño del recibo', async () => {
    // Recibo SEPA de ninoA2 (cuyo mandato es el de la familia, registrado por ninoA1/sustituir).
    // En borrador y validado como lo pasa confirmar_recibo (20261223120000).
    const [reciboId] = await insertarRecibos([
      {
        centro_id: centroA.id,
        familia_id: familiaA, // F-4-1: recibos a grano familia (ninoA2 pertenece a familiaA)
        nino_id: ninoA2.id,
        anio: 2026,
        mes: 2,
        metodo: 'sepa' as const,
        estado: 'pendiente_procesar' as const,
        total_centimos: 12000,
        es_esporadico: false,
      },
    ])
    const { data: remesa } = await serviceClient
      .from('remesas')
      .insert({ centro_id: centroA.id, anio: 2026, mes: 2, estado: 'borrador' })
      .select('id')
      .single()
    await serviceClient
      .from('recibos_remesa')
      .insert({ centro_id: centroA.id, remesa_id: remesa!.id, recibo_id: reciboId })

    // `20270221120000`: la lee el servidor (la ruta, tras autorizar la sesión).
    const { data, error } = await serviceClient.rpc('get_mandatos_remesa', {
      p_remesa_id: remesa!.id,
    })
    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    // El mandato vigente de la familia tras sustituir usa IBAN_1.
    expect(data![0].iban).toBe(IBAN_1)
    expect(data![0].identificador_mandato).toBe('NIDO-F2C1-SUST')
    // F-4-5: la RPC devuelve la familia del recibo (ya no nino_id).
    expect(data![0].familia_id).toBe(familiaA)

    await serviceClient.from('recibos_remesa').delete().eq('remesa_id', remesa!.id)
    await serviceClient.from('remesas').delete().eq('id', remesa!.id)
    await serviceClient.from('recibos').delete().eq('id', reciboId)
  })

  it('authz: el admin ve el mandato de la familia', async () => {
    const { data } = await cAdminA
      .from('mandatos_sepa')
      .select('id')
      .eq('familia_id', familiaA)
      .eq('estado', 'activo')
    expect((data ?? []).length).toBeGreaterThanOrEqual(1)
  })

  it('authz: un tutor de OTRA familia y un profe NO ven el mandato; no pueden registrar', async () => {
    const otro = await cTutorOtro.from('mandatos_sepa').select('id').eq('familia_id', familiaA)
    expect(otro.data ?? []).toHaveLength(0)
    const profe = await cProfeA.from('mandatos_sepa').select('id').eq('familia_id', familiaA)
    expect(profe.data ?? []).toHaveLength(0)

    // El tutor de otra familia no puede registrar en familiaA (gate es_tutor_de_familia).
    const { error } = await firmarV3(
      cTutorOtro,
      'registrar_mandato_sepa',
      argsMandato(familiaA, ninoA1.id, IBAN_1, 'NIDO-F2C1-HACK')
    )
    expect(error).not.toBeNull()
  })
})
