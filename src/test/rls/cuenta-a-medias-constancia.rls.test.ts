import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { clienteConFallos, type SesionConFallos } from './lectura-fallida'
import {
  anonClient,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestAula,
  type TestCentro,
  type TestCurso,
  type TestUser,
} from './setup'

/**
 * Medición (2026-11-28): cuando la escritura que debería dejar constancia de una cuenta a medias falla, ¿lo ve
 * alguien? La que existe hoy es el bloqueo; se mide qué ve Dirección con él fallando, y si hay algo que pueda
 * ver sin que se haya escrito nada en el momento del fallo (lo derivado al leer). Invitaciones por la vía real
 * (`invitarProfe` con la sesión de la directora), aceptación por la acción real. Lo único simulado: el
 * consentimiento, `deleteUser`, el DELETE de roles y el bloqueo fallando. Fixtures ficticios. Predicciones:
 * ~/nido-logs/17/b2/constancia.
 */
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
// El aviso por Resend a una cuenta que ya existe (S5): no sale de la CI.
vi.mock('@/shared/lib/correo/enviar-correo', () => ({
  enviarCorreo: async () => ({ enviado: true }),
}))
// El aviso a una cuenta que ya existe (S5) pide sus textos: fuera de una petición de Next no hay
// `getTranslations`, y se devuelve la clave (como en alta-no-pisa-ficha-medica).
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    Object.assign((k: string) => k, {
      has: () => true,
      rich: (k: string) => k,
      raw: (k: string) => k,
    }),
}))
vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://127.0.0.1:3000')

const authFalla = vi.hoisted(() => ({ deleteUser: false, bloqueo: false }))
const sesion = vi.hoisted(() => ({ cliente: null as unknown }))
const fallos = vi.hoisted(
  () =>
    ({
      actual: null,
      fallaTabla: null,
      fallaRpc: null,
      fallidas: 0,
      fallaEscrituraTabla: null,
    }) as SesionConFallos
)
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => sesion.cliente ?? anonClient(),
}))
vi.mock('@/lib/supabase/admin', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/supabase/admin')>()
  return {
    ...real,
    createServiceRoleClient: () => {
      const service = real.createServiceRoleClient()
      const admin = service.auth.admin
      const deleteUser = admin.deleteUser.bind(admin)
      const updateUserById = admin.updateUserById.bind(admin)
      const err = (m: string) => ({ data: { user: null }, error: { message: m, status: 500 } })
      admin.deleteUser = (async (id: string, soft?: boolean) =>
        authFalla.deleteUser
          ? err('deleteUser: fallo simulado')
          : deleteUser(id, soft)) as typeof admin.deleteUser
      admin.updateUserById = (async (id: string, attrs: Parameters<typeof updateUserById>[1]) =>
        authFalla.bloqueo && attrs.ban_duration
          ? err('bloqueo: fallo simulado')
          : updateUserById(id, attrs)) as typeof admin.updateUserById
      fallos.actual = service
      return clienteConFallos(fallos)
    },
  }
})

const { invitarProfe } = await import('@/features/auth/actions/invitar-profe')
const { acceptInvitationCore } = await import('@/features/auth/actions/accept-invitation')
const { purgarUno } = await import('@/features/olvido/actions/purgar-vencidos')
const { getInvitacionesProfePendientes } =
  await import('@/features/auth/queries/get-invitaciones-profe')
const { getPersonalDelCentro } =
  await import('@/features/profes-aulas/queries/get-personal-activo-centro')

const PASS = 'Constancia-Medias-2026!'
let centro: TestCentro
let curso: TestCurso
let aula: TestAula
let directora: TestUser
let cDirectora: SupabaseClient<Database>
let existente: TestUser
const cuentas: string[] = []

type Caso = { clave: string; email: string; invitacionId: string; token: string }

async function invitarReal(clave: string, email = `constancia-${randomUUID()}@nido.test`) {
  sesion.cliente = cDirectora
  const r = await invitarProfe(
    {
      nombreCompleto: `Profe ${clave}`,
      email,
      aulaId: aula.id,
      tipoPersonalAula: 'profesora',
    },
    'es'
  )
  sesion.cliente = null
  expect(r.success, `premisa ${clave}: la invitación real se creó`).toBe(true)
  const id = (r as { data: { invitationId: string } }).data.invitationId
  const { data } = await serviceClient.from('invitaciones').select('token').eq('id', id).single()
  return { clave, email, invitacionId: id, token: data!.token } satisfies Caso
}

const aceptar = (c: Caso) =>
  acceptInvitationCore({
    token: c.token,
    nombreCompleto: `Profe ${c.clave}`,
    password: PASS,
    idiomaPreferido: 'es',
    aceptaTerminos: true,
    aceptaPrivacidad: true,
  })

async function conRollback(c: Caso, f: { roles?: boolean; bloqueo?: boolean }) {
  fallos.fallaRpc = 'registrar_consentimiento'
  fallos.fallaEscrituraTabla = f.roles ? 'roles_usuario' : null
  authFalla.deleteUser = true
  authFalla.bloqueo = !!f.bloqueo
  fallos.fallidas = 0
  const r = await aceptar(c)
  const fallidas = fallos.fallidas
  fallos.fallaRpc = null
  fallos.fallaEscrituraTabla = null
  authFalla.deleteUser = false
  authFalla.bloqueo = false
  expect(fallidas, `premisa ${c.clave}: entró en el rollback`).toBeGreaterThan(0)
  expect(r).toEqual({ success: false, error: 'auth.invitation.errors.create_failed' })
}

async function cuentaPorEmail(email: string) {
  const { data, error } = await serviceClient
    .rpc('buscar_auth_user_por_email', { p_email: email })
    .maybeSingle()
  expect(error).toBeNull()
  if (!data) return null
  const { data: u } = await serviceClient.auth.admin.getUserById(data.id)
  if (u.user && !cuentas.includes(u.user.id)) cuentas.push(u.user.id)
  return u.user
}

/** Lo derivado al leer: invitación sin aceptar + cuenta con ese email, confirmada y creada después. */
async function derivadoAMedias(invitacionId: string) {
  const { data: inv } = await serviceClient
    .from('invitaciones')
    .select('email, created_at, accepted_at, rejected_at')
    .eq('id', invitacionId)
    .single()
  if (!inv || inv.accepted_at || inv.rejected_at) return false
  const u = await cuentaPorEmail(inv.email)
  if (!u || !u.email_confirmed_at) return false
  return new Date(u.created_at).getTime() >= new Date(inv.created_at).getTime()
}

beforeAll(async () => {
  centro = await createTestCentro('Centro Constancia')
  curso = await createTestCurso(centro.id)
  aula = await createTestAula(centro.id, curso.id, 'Aula Constancia')
  directora = await createTestUser({ nombre: 'Directora Constancia' })
  await asignarRol(directora.id, centro.id, 'admin')
  cDirectora = await clientFor(directora)
  existente = await createTestUser({ nombre: 'Profe Existente Constancia' })
}, 120_000)

afterAll(async () => {
  await serviceClient.from('olvido_solicitudes').delete().in('sujeto_id', cuentas)
  await serviceClient.from('profes_aulas').delete().eq('aula_id', aula.id)
  await serviceClient.from('invitaciones').delete().eq('centro_id', centro.id)
  for (const id of [directora.id, existente.id, ...cuentas]) await deleteTestUser(id)
  await deleteTestCentro(centro.id)
}, 120_000)

describe('la cuenta a medias cuando la escritura de constancia falla (medición)', () => {
  it('qué ve Dirección hoy, y qué marca lo derivado al leer', async () => {
    const S0 = await invitarReal('S0')
    const s0 = await cuentaPorEmail(S0.email)
    expect(s0, 'Q0: el stub de inviteUserByEmail existe').not.toBeNull()
    expect(s0!.email_confirmed_at ?? null, 'Q0: el stub no está confirmado').toBeNull()

    const S1 = await invitarReal('S1')
    await conRollback(S1, {})
    const S2 = await invitarReal('S2')
    await conRollback(S2, { bloqueo: true })
    const S3 = await invitarReal('S3')
    await conRollback(S3, { roles: true })
    const S4 = await invitarReal('S4')
    expect((await aceptar(S4)).success, 'premisa S4: aceptada').toBe(true)
    const S5 = await invitarReal('S5', existente.email)
    const S6 = await invitarReal('S6')
    const r6 = await aceptar(S6)
    expect(r6.success, 'premisa S6: aceptada').toBe(true)
    const id6 = (r6 as { data: { usuarioId: string } }).data.usuarioId
    const entra6 = await anonClient().auth.signInWithPassword({ email: S6.email, password: PASS })
    expect(entra6.error, 'premisa S6: entra antes de la purga').toBeNull()
    const { data: sol } = await serviceClient.rpc('solicitar_olvido_usuario', {
      p_usuario_id: id6,
      p_centro_id: centro.id,
      p_inmediato: true,
    })
    await purgarUno(serviceClient, {
      solicitud_id: sol!,
      sujeto_tipo: 'usuario',
      sujeto_id: id6,
      centro_id: centro.id,
      gracia_hasta: new Date().toISOString(),
    })

    sesion.cliente = cDirectora
    const pendientes = await getInvitacionesProfePendientes(centro.id)
    const personal = await getPersonalDelCentro(centro.id, curso.id)
    sesion.cliente = null
    const enPersonal = new Set(
      [...(personal?.activas ?? []), ...(personal?.deBaja ?? [])].map((p) => p.profe_id)
    )

    const medida: Record<string, unknown> = {}
    for (const c of [S0, S1, S2, S3, S4, S5, S6]) {
      const u = await cuentaPorEmail(c.email)
      const fila = pendientes.find((p) => p.id === c.invitacionId)
      const entra = await anonClient().auth.signInWithPassword({ email: c.email, password: PASS })
      medida[c.clave] = {
        enPendientes: fila ? Object.keys(fila).sort().join(',') : null,
        enPersonal: !!u && enPersonal.has(u.id),
        bloqueada: !!u?.banned_until && new Date(u.banned_until).getTime() > Date.now(),
        entra: !entra.error,
        derivadoAMedias: await derivadoAMedias(c.invitacionId),
      }
    }
    console.warn('MEDIDA constancia', JSON.stringify(medida))

    const m = medida as Record<string, Record<string, unknown>>
    // Premisas: S1 y S3 bloqueadas; S2 no (el bloqueo falló).
    expect(m.S1!.bloqueada, 'premisa S1: bloqueada').toBe(true)
    expect(m.S2!.bloqueada, 'premisa S2: el bloqueo falló').toBe(false)
    expect(m.S3!.bloqueada, 'premisa S3: bloqueada').toBe(true)
    // Q1: hoy Dirección las ve igual.
    for (const k of ['S1', 'S2', 'S3', 'S5']) expect(m[k]!.enPendientes).toBe(m.S0!.enPendientes)
    // Q2
    expect([m.S1!.enPersonal, m.S2!.enPersonal, m.S3!.enPersonal, m.S4!.enPersonal]).toEqual([
      false,
      false,
      true,
      true,
    ])
    // Q3
    expect(m.S2!.entra).toBe(true)
    // Q4: lo derivado al leer marca exactamente S1, S2 y S3.
    expect(Object.entries(m).map(([k, v]) => [k, v.derivadoAMedias])).toEqual([
      ['S0', false],
      ['S1', true],
      ['S2', true],
      ['S3', true],
      ['S4', false],
      ['S5', false],
      ['S6', false],
    ])
  })
})
