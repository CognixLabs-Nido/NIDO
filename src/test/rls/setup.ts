import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'
import { expect } from 'vitest'

import type { Database } from '@/types/db'

import { CONSENT_OBLIGATORIOS, CONSENT_VERSIONS } from '@/shared/lib/consent-versions'

import { comprobarBdLocal } from '../guarda-bd-local'

import { cursoDeTest } from './curso-de-test'
import { borrarMandatos } from './mandatos-como-postgres'
import { FECHA_INCORPORACION_DE_TEST } from './fecha-incorporacion-de-test'
import { isRetryableAuthError, withRetry } from './retry'

// Re-export de los helpers de reintento (viven en `./retry` sin efectos de import
// para poder compartirse con `global-setup.ts`). Se mantienen aquí para no romper
// a los importadores existentes (p. ej. `__tests__/with-retry.test.ts`).
export {
  isRateLimitError,
  isRetryableAuthError,
  isTransientJwtError,
  withRetry,
  type RetryOptions,
} from './retry'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SUPABASE_SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY

// El único centro real del remoto compartido: CEI Ejemplo, antes ANAIA, con el MISMO UUID
// (20261016130000). Mismo guard que global-setup.ts.
const CENTRO_EJEMPLO_ID = '33c79b50-13b5-4962-b849-d88dd6a21366'

if (!SUPABASE_URL || !SUPABASE_ANON || !SUPABASE_SERVICE) {
  throw new Error(
    'Tests RLS requieren NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY en .env.local'
  )
}

// Segunda capa de la guarda de BD local (la primera está en global-setup.ts): si un fichero
// RLS llegara a cargarse sin globalSetup, tampoco crea clientes contra una BD remota.
comprobarBdLocal()

export const serviceClient: SupabaseClient<Database> = createClient<Database>(
  SUPABASE_URL,
  SUPABASE_SERVICE,
  { auth: { persistSession: false, autoRefreshToken: false } }
)

/**
 * Privilegios de tabla de anon (migración 20261010140000_fix_privilegios_tabla_anon).
 *
 * Desde esa migración anon no tiene ningún privilegio de tabla en `public`: leer cualquier tabla
 * con la anon key da 42501 «permission denied for table <tabla>». Antes leía 0 filas sin error
 * (las policies son TO authenticated). Los tests que comprueban la lectura de anon usan
 * `expectLecturaAnonDenegada`, que exige ese 42501.
 */
export function expectLecturaAnonDenegada(
  res: { data: unknown; error: { code?: string; message?: string } | null },
  tabla: string
): void {
  expect(res.error?.code).toBe('42501')
  expect(res.error?.message).toContain(`permission denied for table ${tabla}`)
}

export function anonClient(): SupabaseClient<Database> {
  return createClient<Database>(SUPABASE_URL!, SUPABASE_ANON!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export interface TestUser {
  id: string
  email: string
  password: string
}

/**
 * Desde `20270226120000` (PR 2 del censo C) la base no deja dar un rol vivo a una cuenta sin el acuse de la cuenta
 * (términos y privacidad sin revocar; trigger `roles_usuario_con_acuse`, 23514 HINT `sin_acuse`). Una cuenta de
 * test lo trae por defecto, como la que acepta una invitación, ANTES de cualquier rol. `acuse: false` la deja sin
 * él: para los tests cuya premisa es una cuenta sin acuse, o que cuentan las filas de `consentimientos` de la
 * persona desde cero.
 */
export async function createTestUser(opts?: {
  nombre?: string
  acuse?: boolean
}): Promise<TestUser> {
  const user = await crearCuentaDeTest(opts)
  if (opts?.acuse !== false) await darAcuseDeLaCuenta(user.id)
  return user
}

async function crearCuentaDeTest(opts?: { nombre?: string }): Promise<TestUser> {
  const email = `rls-${randomUUID()}@nido.test`
  const password = 'Rls-Test-Pass-2026!'
  // Reintento ante blips transitorios de auth (rate-limit 429 + "kid <nil>"/ES256
  // de la rotación de signing keys). A diferencia del error real (credenciales,
  // esquema), estos NO son reintentables por `isRetryableAuthError` → no se enmascara.
  return withRetry(
    async () => {
      const { data, error } = await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { idioma_preferido: 'es', nombre_completo: opts?.nombre ?? 'Test Pruebas' },
      })
      if (error || !data.user) {
        // Preserva status/code del error de Supabase para que shouldRetry los vea
        // (el 429 viaja en `status`; el JWT transitorio, en `message`).
        const wrapped = new Error(
          `createTestUser falló: ${error?.message ?? 'sin usuario'}`
        ) as Error & {
          status?: number
          code?: string
        }
        wrapped.status = error?.status
        wrapped.code = error?.code
        throw wrapped
      }
      return { id: data.user.id, email, password }
    },
    { shouldRetry: isRetryableAuthError }
  )
}

/**
 * Los acuses de la cuenta (términos y privacidad, versión vigente), como los deja aceptar una invitación.
 * `createTestUser` los da por defecto (ver arriba); con `acuse: false`, la cuenta queda como una hecha a mano y
 * esto se los da después.
 */
export async function darAcuseDeLaCuenta(usuarioId: string): Promise<void> {
  for (const tipo of CONSENT_OBLIGATORIOS) {
    const { error } = await serviceClient.rpc('registrar_consentimiento', {
      p_usuario_id: usuarioId,
      p_tipo: tipo,
      p_version: CONSENT_VERSIONS[tipo],
    })
    if (error) throw new Error(`darAcuseDeLaCuenta ${tipo}: ${error.message}`)
  }
}

export async function clientFor(user: TestUser): Promise<SupabaseClient<Database>> {
  return withRetry(
    async () => {
      const c = anonClient()
      const { error } = await c.auth.signInWithPassword({
        email: user.email,
        password: user.password,
      })
      if (error) {
        const wrapped = new Error(`signIn falló: ${error.message}`) as Error & {
          status?: number
          code?: string
        }
        wrapped.status = error.status
        wrapped.code = error.code
        throw wrapped
      }
      return c
    },
    // El "kid <nil>"/ES256 también puede pegar en signIn (emisión/validación del
    // token de sesión) → se reintenta igual que el 429.
    { shouldRetry: isRetryableAuthError }
  )
}

/**
 * Formatea un error de Supabase (GoTrue Auth o PostgREST) para el log de teardown.
 * GoTrue trae `status` + `name` con `message` VACÍO; PostgREST trae `code` + `message` +
 * `details`. Se emiten todos los campos útiles para que el leak sea diagnosticable en CI.
 */
function formatSupabaseError(e: unknown): string {
  const o = (e ?? {}) as {
    status?: number
    name?: string
    code?: string
    message?: string
    details?: string
  }
  return `status=${o.status ?? '-'} name=${o.name ?? '-'} code=${o.code ?? '-'} message=${o.message || '-'} details=${o.details ?? '-'}`
}

export async function deleteTestUser(userId: string): Promise<void> {
  // Best-effort a nivel de fichero: NO lanza (un teardown fallido no debe tumbar la
  // suite), pero YA NO traga el error — lo loggea ruidoso para que el leak sea visible
  // en CI. `error.message` viene vacío en GoTrue → se reporta status + name.
  // Reintenta ante blips transitorios de auth (429 / "kid <nil>") re-lanzando el
  // error CRUDO de Supabase, para conservar el log rico si agota los reintentos.
  // Su auditoría primero: audit_log.usuario_id es NO ACTION y era lo que bloqueaba el
  // borrado de la mayoría de cuentas (~85 de ~100 por run, medido en sep-2026).
  await serviceClient.from('audit_log').delete().eq('usuario_id', userId)
  try {
    await withRetry(
      async () => {
        const { error } = await serviceClient.auth.admin.deleteUser(userId)
        if (error) throw error
      },
      { shouldRetry: isRetryableAuthError }
    )
  } catch (error) {
    console.error(`deleteTestUser(${userId}) falló: ${formatSupabaseError(error)}`)
  }
  // Y la de su propia fila de `usuarios` (auditada desde 20261011120000): el alta y el
  // borrado escriben filas con registro_id = la cuenta y centro_id NULL, que la limpieza por
  // centro no alcanza.
  await serviceClient.from('audit_log').delete().eq('tabla', 'usuarios').eq('registro_id', userId)
}

export function fakeCentroId(): string {
  return randomUUID()
}

// ---------------------------------------------------------------------------
// Helpers Fase 2: crear entidades de test contra el proyecto remoto y
// limpiarlas en orden inverso al final del test. Las queries usan
// `serviceClient` para bypass RLS (creación) y luego `clientFor(user)` para
// validar las políticas desde el rol auth correspondiente.
// ---------------------------------------------------------------------------

export interface TestCentro {
  id: string
  nombre: string
}

/**
 * INVARIANTE DE SEGURIDAD (del que depende el wipe de PR-C): los centros de TEST usan
 * SIEMPRE `email_contacto` en el dominio `@nido.test`; los centros REALES (p. ej. CEI Ejemplo)
 * NUNCA. El wipe de `globalSetup` identifica lo borrable por ese patrón
 * (`email_contacto LIKE '%@nido.test'`, más un guard por id de CEI Ejemplo). Si un centro real
 * usara `@nido.test`, el wipe podría alcanzarlo → NO romper esta convención.
 */
/**
 * CID de prueba con formato válido (ES + dígitos de control mod 97-10 + ZZZ + el CIF B00000000, todo
 * ceros), el mismo que lleva CEI Ejemplo (`supabase/operaciones/20261229100000`). No vale para
 * cobrar nada. Desde `20261229120000` sin CID del centro no se firma ningún mandato, así que el
 * centro de test lo lleva salvo que se pida `sinCid`.
 */
export const CID_PRUEBA = 'ES81ZZZB00000000'

/**
 * Los cuatro datos del mandato v2 de un centro de test, para `registrar_mandato_sepa` y
 * `sustituir_mandato_sepa`. Desde `20261230120000` no se firman mandatos v1: la llamada sin ellos da
 * `v1_cerrado`. El acreedor tiene que ser el del centro (`cid_distinto`, `acreedor_distinto`), y el v2
 * lleva su hash en hexadecimal (`hash_invalido`).
 */
export function datosMandatoV2(centro: TestCentro) {
  return {
    p_titular_documento: 'X1234567L',
    p_titular_direccion: 'Calle Prueba 1, Valencia',
    p_acreedor_cid: CID_PRUEBA,
    p_acreedor_nombre: centro.nombre,
  }
}

export async function createTestCentro(
  nombre?: string,
  opciones: { sinCid?: boolean } = {}
): Promise<TestCentro> {
  const id = randomUUID()
  // Dos centros vivos no se llaman igual (`idx_centros_nombre_vivo_unico`, Fase 5): el nombre que
  // pasa el test lleva siempre el principio del id. Un fichero que crea el mismo nombre en cada
  // `beforeEach`, dos ficheros del mismo shard o un teardown que deja vivo un centro no chocan.
  // Quien compara el nombre usa el que devuelve (`centro.nombre`).
  const finalNombre = `${nombre ?? 'Centro Test'} ${id.slice(0, 8)}`
  const { error } = await serviceClient.from('centros').insert({
    id,
    nombre: finalNombre,
    direccion: 'Calle Falsa 123',
    telefono: '+34 000 000 000',
    email_contacto: `${id.slice(0, 8)}@nido.test`,
    idioma_default: 'es',
    identificador_acreedor: opciones.sinCid ? null : CID_PRUEBA,
  })
  if (error) throw new Error(`createTestCentro falló: ${error.message}`)
  return { id, nombre: finalNombre }
}

export async function deleteTestCentro(id: string): Promise<void> {
  // FK-safe: borra los dependientes del centro EN ORDEN antes del DELETE de centros
  // (RESTRICT en roles_usuario, matriculas, ninos y otras bloquea el borrado directo).
  // Best-effort a nivel de fichero, pero YA NO muere mudo: inspecciona el error final.
  const svc = serviceClient

  // Los mandatos primero: desde `20270204120000` no se borran en cascada con el niño ni con el centro
  // (`zz_firma_inmutable`), solo con el marcador, que pone `borrarMandatos`.
  try {
    borrarMandatos('centro_id', id)
  } catch (e) {
    console.error(`deleteTestCentro(${id}): ${e instanceof Error ? e.message : String(e)}`)
  }

  // Niños del centro: los dependientes con FK RESTRICT sobre ninos hay que borrarlos
  // ANTES que los propios niños. El resto (vinculos, autorizaciones-instancia, firmas,
  // facturación, citas, eventos, recordatorios…) cae por CASCADE al borrar ninos.
  // En páginas de 100: con todos los ids en un `.in()` la URL pasaba del límite («URI too long», medido con los 300
  // niños de un centro de volumen el 2026-12-01) y la lectura de los ids se corta en el límite de filas de la API
  // (1000). Los dos fallaban en silencio y dejaban el volumen en la BD del shard para los ficheros siguientes.
  for (let vuelta = 0; ; vuelta++) {
    const { data: ninos, error: errLee } = await svc
      .from('ninos')
      .select('id')
      .eq('centro_id', id)
      .limit(100)
    if (errLee) {
      console.error(`deleteTestCentro(${id}): leer niños: ${errLee.message}`)
      break
    }
    const ninoIds = (ninos ?? []).map((n) => n.id)
    if (ninoIds.length === 0) break
    if (vuelta > 200) {
      console.error(`deleteTestCentro(${id}): quedan niños tras 200 vueltas`)
      break
    }
    let fallo = false
    for (const tabla of [
      'administraciones_medicacion',
      'informes_evolucion',
      'conversaciones',
      'asistencias',
      'ausencias',
      'agendas_diarias',
      'info_medica_emergencia',
      'datos_pedagogicos_nino',
      'matriculas',
    ] as const) {
      const { error: e } = await svc.from(tabla).delete().in('nino_id', ninoIds)
      if (e) {
        console.error(`deleteTestCentro(${id}): borrar ${tabla}: ${e.message}`)
        fallo = true
      }
    }
    const { error: e } = await svc.from('ninos').delete().in('id', ninoIds)
    if (e || fallo) {
      // Como antes: best-effort, lo dice y sigue (el DELETE de centros de abajo lo vuelve a decir).
      if (e) console.error(`deleteTestCentro(${id}): borrar ninos: ${e.message}`)
      break
    }
  }

  // Estructura del centro: aulas cascadea aulas_curso + profes_aulas; familias cascadea
  // familia_tutores.
  await svc.from('aulas').delete().eq('centro_id', id)
  await svc.from('cursos_academicos').delete().eq('centro_id', id)
  await svc.from('familias').delete().eq('centro_id', id)
  await svc.from('roles_usuario').delete().eq('centro_id', id)
  await svc.from('invitaciones').delete().eq('centro_id', id)

  const { error } = await svc.from('centros').delete().eq('id', id)
  if (error) {
    console.error(`deleteTestCentro(${id}) falló: ${formatSupabaseError(error)}`)
  }

  // Su auditoría DESPUÉS: los DELETE de arriba disparan el trigger y escriben filas con
  // este centro_id. Las de los fixtures llevan usuario_id NULL y ningún otro paso las
  // borra. Nunca sobre CEI Ejemplo (el centro de producción, antes ANAIA).
  if (id !== CENTRO_EJEMPLO_ID) {
    await svc.from('audit_log').delete().eq('centro_id', id)
  }
}

export async function asignarRol(
  usuario_id: string,
  centro_id: string,
  rol: Database['public']['Enums']['user_role']
): Promise<void> {
  const { error } = await serviceClient.from('roles_usuario').insert({ usuario_id, centro_id, rol })
  if (error) throw new Error(`asignarRol falló: ${error.message}`)
}

export interface TestCurso {
  id: string
  centro_id: string
}

export async function createTestCurso(
  centro_id: string,
  estado: 'planificado' | 'activo' | 'cerrado' = 'activo'
): Promise<TestCurso> {
  const nombre = `Curso-${randomUUID().slice(0, 8)}`
  const { inicio, fin } = cursoDeTest()
  const { data, error } = await serviceClient
    .from('cursos_academicos')
    .insert({
      centro_id,
      nombre,
      fecha_inicio: inicio,
      fecha_fin: fin,
      estado,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`createTestCurso falló: ${error?.message}`)
  return { id: data.id, centro_id }
}

export interface TestAula {
  id: string
  centro_id: string
  curso_academico_id: string
}

export async function createTestAula(
  centro_id: string,
  curso_academico_id: string,
  nombre?: string,
  cohorte: number[] = [2024]
): Promise<TestAula> {
  const finalNombre = nombre ?? `Aula-${randomUUID().slice(0, 8)}`
  // F11-H: el aula física (aulas) y su configuración por curso (aulas_curso) son
  // dos filas. El fixture crea ambas para el curso dado.
  const { data, error } = await serviceClient
    .from('aulas')
    .insert({ centro_id, nombre: finalNombre })
    .select('id')
    .single()
  if (error || !data) throw new Error(`createTestAula falló: ${error?.message}`)

  const { error: cursoErr } = await serviceClient.from('aulas_curso').insert({
    centro_id,
    aula_id: data.id,
    curso_academico_id,
    tramo_edad: cohorte,
    capacidad: 12,
  })
  if (cursoErr) throw new Error(`createTestAula (aulas_curso) falló: ${cursoErr.message}`)

  return { id: data.id, centro_id, curso_academico_id }
}

export interface TestNino {
  id: string
  centro_id: string
  /** F-2b-3: familia del niño (NOT NULL). Útil para features por-familia (F-2c mandato SEPA). */
  familia_id: string
}

/**
 * F-2b-3 — crea una familia de test para un centro. `ninos.familia_id` es NOT NULL desde
 * F-2b-3, así que cada niño de test necesita una familia. La limpieza borra familias por
 * `centro_id` (cascada `familia_tutores`), así que no requiere teardown propio.
 */
export async function createTestFamilia(centro_id: string): Promise<string> {
  const { data, error } = await serviceClient
    .from('familias')
    .insert({ centro_id, etiqueta: `FamiliaTest-${randomUUID().slice(0, 8)}` })
    .select('id')
    .single()
  if (error || !data) throw new Error(`createTestFamilia falló: ${error?.message}`)
  return data.id
}

/**
 * ÚNICO camino normal de creación de niños en tests. Cualquier insert crudo en `ninos`
 * (p. ej. el test del esqueleto, que deja apellidos/fecha_nacimiento NULL y no puede usar
 * este factory) DEBE setear `familia_id` (NOT NULL desde F-2b-3) creando la familia con
 * `createTestFamilia`. No insertes en `ninos` sin familia_id: la RLS suite falla.
 */
export { FECHA_INCORPORACION_DE_TEST }

export async function createTestNino(centro_id: string, nombre?: string): Promise<TestNino> {
  const finalNombre = nombre ?? `NinoTest-${randomUUID().slice(0, 8)}`
  // familia_id es NOT NULL (F-2b-3): se crea una familia para el niño de test.
  const familia_id = await createTestFamilia(centro_id)
  const { data, error } = await serviceClient
    .from('ninos')
    .insert({
      requiere_ambos_firmantes: false,
      centro_id,
      familia_id,
      nombre: finalNombre,
      primer_apellido: 'Apellido Test',
      fecha_nacimiento: '2024-03-15',
      // Fase 8a (`20270120130000`): un niño con matrícula activa tiene fecha de incorporación, y el
      // motor no le cobra nada de un mes anterior. Los niños de test vienen «incorporados desde
      // siempre», que es como se cobraba antes de la fecha: así ningún test de recibos cambia de
      // mes por ella. Los que miden la fecha se la quitan o se la ponen ellos.
      fecha_incorporacion: FECHA_INCORPORACION_DE_TEST,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`createTestNino falló: ${error?.message}`)
  return { id: data.id, centro_id, familia_id }
}

/**
 * Fase 5b (`20270114120000`): el alta no se cierra sin lugar de nacimiento, nacionalidad y hermanos
 * (`marcar_matricula_lista`, HINT `datos_nino_por_completar`). `createTestNino` no los pone: el niño
 * recién creado es el de antes de rellenar el paso del menor. Los tests que cierran un alta los
 * ponen con esto, a la vista. Valores ficticios.
 */
export async function completarDatosAlta(
  nino_id: string,
  { tutores = true }: { tutores?: boolean } = {}
): Promise<void> {
  const { error } = await serviceClient
    .from('ninos')
    .update({
      lugar_nacimiento: 'Lugar Demo',
      nacionalidad: 'Nacionalidad Demo',
      hermanos_total: 1,
      hermanos_lugar: 1,
      // Fase 7 (`20270119130000`): el número de la tarjeta sanitaria también lo exige el cierre.
      sip: 'SIPDEMO0001',
    })
    .eq('id', nino_id)
  if (error) throw new Error(`completarDatosAlta falló: ${error.message}`)
  // `tutores: false` para el test que mide el cierre con los tutores a medias.
  if (tutores) await completarTutoresAlta(nino_id)
}

/**
 * Fase 6 (`20270118120000`): el alta tampoco se cierra sin los datos de los tutores (HINT
 * `datos_tutor_por_completar`): nombre, email, teléfono, fecha de nacimiento, número y PDF del DNI, y
 * calle, código postal y ciudad. Rellena lo que falte en las filas vivas de la familia del niño, sin
 * pisar el nombre ni el email que ya tengan, y si la familia no tiene titular crea uno sin cuenta (en
 * la app lo crea siempre el alta). Valores ficticios.
 */
export async function completarTutoresAlta(nino_id: string): Promise<void> {
  const { data: n, error: eN } = await serviceClient
    .from('ninos')
    .select('familia_id, centro_id')
    .eq('id', nino_id)
    .single()
  if (eN || !n) throw new Error(`completarTutoresAlta: ${eN?.message}`)
  const comunes = {
    telefono: '+34600000000',
    fecha_nacimiento: '1985-01-01',
    dni_numero: '12345678Z',
    direccion_calle: 'Calle Demo',
    direccion_cp: '46001',
    direccion_ciudad: 'Ciudad Demo',
  }
  const dni = (rol: string) => `${n.centro_id}/${nino_id}/dni-${rol}-demo.pdf`
  const { data: filas, error: eF } = await serviceClient
    .from('familia_tutores')
    .select('id, rol_familia, nombre_completo, email, dni_documento_path')
    .eq('familia_id', n.familia_id)
    .is('deleted_at', null)
  if (eF) throw new Error(`completarTutoresAlta: ${eF.message}`)
  if (!(filas ?? []).some((f) => f.rol_familia === 'titular')) {
    const { error } = await serviceClient.from('familia_tutores').insert({
      familia_id: n.familia_id,
      rol_familia: 'titular',
      usuario_id: null,
      nombre_completo: 'Tutor Demo',
      email: 'tutor.demo@correo.test',
      dni_documento_path: dni('titular'),
      ...comunes,
    })
    if (error) throw new Error(`completarTutoresAlta (titular): ${error.message}`)
  }
  for (const f of filas ?? []) {
    const { error } = await serviceClient
      .from('familia_tutores')
      .update({
        ...comunes,
        nombre_completo: f.nombre_completo ?? 'Tutor Demo',
        email: f.email ?? 'tutor.demo@correo.test',
        dni_documento_path: f.dni_documento_path ?? dni(f.rol_familia),
      })
      .eq('id', f.id)
    if (error) throw new Error(`completarTutoresAlta (${f.rol_familia}): ${error.message}`)
  }
}

/**
 * F-2c-1 — enlaza un usuario a una familia como tutor en `familia_tutores` (el gate por
 * familia `es_tutor_de_familia` mira ESTA tabla, no `vinculos_familiares`). Vía serviceClient
 * (bypassa el trigger `familia_tutores_proteger_usuario_id`). Limpieza por cascada de familia.
 */
export async function crearFamiliaTutor(
  familia_id: string,
  usuario_id: string,
  rol_familia: 'titular' | 'segundo_tutor' = 'titular'
): Promise<string> {
  const { data, error } = await serviceClient
    .from('familia_tutores')
    .insert({ familia_id, usuario_id, rol_familia })
    .select('id')
    .single()
  if (error || !data) throw new Error(`crearFamiliaTutor falló: ${error?.message}`)
  return data.id
}

export async function matricular(
  nino_id: string,
  aula_id: string,
  curso_academico_id: string
): Promise<string> {
  // La matrícula nace 'activa' (el DEFAULT de la columna), y desde la fase 8a una activa exige que
  // el niño tenga fecha de incorporación. Matricular a un niño de test es incorporarlo «desde
  // siempre» si aún no la tiene (la misma que pone `createTestNino`); una que ya tenga no se toca.
  const inc = await serviceClient
    .from('ninos')
    .update({ fecha_incorporacion: FECHA_INCORPORACION_DE_TEST })
    .eq('id', nino_id)
    .is('fecha_incorporacion', null)
  if (inc.error) throw new Error(`matricular (incorporar): ${inc.error.message}`)
  const { data, error } = await serviceClient
    .from('matriculas')
    .insert({
      estado: 'activa',
      nino_id,
      aula_id,
      curso_academico_id,
      fecha_alta: cursoDeTest().inicio,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`matricular falló: ${error?.message}`)
  return data.id
}

export async function asignarProfeAula(
  profe_id: string,
  aula_id: string,
  curso_academico_id?: string
): Promise<string> {
  // F11-H: la asignación es por (aula, curso). Si no se pasa el curso, se deriva
  // del aulas_curso del aula (los fixtures crean una sola config por aula).
  let curso = curso_academico_id
  if (!curso) {
    const { data: ac } = await serviceClient
      .from('aulas_curso')
      .select('curso_academico_id')
      .eq('aula_id', aula_id)
      .limit(1)
      .maybeSingle()
    if (!ac) throw new Error(`asignarProfeAula falló: aula ${aula_id} sin aulas_curso`)
    curso = ac.curso_academico_id
  }
  const { data, error } = await serviceClient
    .from('profes_aulas')
    // `tipo_personal_aula` sin DEFAULT desde `20270226120000`: el rol lo elige Dirección; aquí, profesora.
    .insert({
      profe_id,
      aula_id,
      curso_academico_id: curso,
      fecha_inicio: cursoDeTest().inicio,
      tipo_personal_aula: 'profesora',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`asignarProfeAula falló: ${error?.message}`)
  return data.id
}

export async function crearVinculo(
  nino_id: string,
  usuario_id: string,
  tipo: 'tutor_legal_principal' | 'tutor_legal_secundario' | 'autorizado',
  permisos: Record<string, boolean> = {}
): Promise<string> {
  const { data, error } = await serviceClient
    .from('vinculos_familiares')
    .insert({
      nino_id,
      usuario_id,
      tipo_vinculo: tipo,
      parentesco: tipo === 'autorizado' ? 'otro' : 'madre',
      descripcion_parentesco: tipo === 'autorizado' ? 'cuidadora del centro' : null,
      permisos,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`crearVinculo falló: ${error?.message}`)
  return data.id
}

/**
 * 2026-11-20 (`20270201120000`): con el alta de la familia validada, el mandato que firma un tutor va a
 * la cola de Dirección (`cola_validacion`). El mandato «del alta» se firma ANTES de validar: esto pone
 * en `pendiente` las matrículas activas de la familia, ejecuta `fn` y las devuelve a `activa`, también
 * si `fn` lanza. `activada_at` no se toca: el método de pago (PR-7) se decide igual que antes.
 */
export async function antesDeValidar<T>(familia_id: string, fn: () => PromiseLike<T>): Promise<T> {
  const { data: ninos, error: eN } = await serviceClient
    .from('ninos')
    .select('id')
    .eq('familia_id', familia_id)
  if (eN) throw new Error(`antesDeValidar (niños): ${eN.message}`)
  const { data: mats, error: eM } = await serviceClient
    .from('matriculas')
    .update({ estado: 'pendiente' })
    .in(
      'nino_id',
      (ninos ?? []).map((n) => n.id)
    )
    .eq('estado', 'activa')
    .select('id')
  if (eM) throw new Error(`antesDeValidar (pendiente): ${eM.message}`)
  try {
    return await fn()
  } finally {
    const ids = (mats ?? []).map((m) => m.id)
    if (ids.length > 0) {
      const { error } = await serviceClient
        .from('matriculas')
        .update({ estado: 'activa' })
        .in('id', ids)
      if (error) throw new Error(`antesDeValidar (activa): ${error.message}`)
    }
  }
}
