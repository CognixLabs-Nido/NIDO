import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { clienteConFallos, type SesionConFallos } from './lectura-fallida'
import {
  anonClient,
  asignarRol,
  clientFor,
  createTestCentro,
  createTestCurso,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestCentro,
  type TestCurso,
  type TestUser,
} from './setup'

/**
 * B2 (2026-11-28). La pregunta del usuario: «¿Quién levanta ese bloqueo y cómo se entera? … Mídelo y dime
 * qué hay hoy». `deshacerCuentaNueva` bloquea en Auth la cuenta que no pudo borrar y lo manda a Sentry.
 * Esto mide qué ve Dirección de esa cuenta (su lista de invitaciones de profe y su lista de personal) y qué
 * pasa si la profe vuelve a abrir su enlace y acepta. Medición del estado de hoy, sin arreglo. Contra la
 * base efímera y el GoTrue del CI; lo único simulado: `registrar_consentimiento`, el DELETE de
 * `roles_usuario` y `auth.admin.deleteUser`, como en `rollback-cuenta-nueva.rls.test.ts`. Fixtures
 * ficticios.
 */
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }),
}))

const authFalla = vi.hoisted(() => ({ deleteUser: false }))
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
  // Las consultas de Dirección leen con la sesión de la directora; la acción de aceptar, con una anónima.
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
      admin.deleteUser = (async (id: string, soft?: boolean) =>
        authFalla.deleteUser
          ? { data: { user: null }, error: { message: 'deleteUser: fallo simulado', status: 500 } }
          : deleteUser(id, soft)) as typeof admin.deleteUser
      fallos.actual = service
      return clienteConFallos(fallos)
    },
  }
})

const { acceptInvitationCore } = await import('@/features/auth/actions/accept-invitation')
const { getInvitacionesProfePendientes } =
  await import('@/features/auth/queries/get-invitaciones-profe')
const { getPersonalDelCentro } =
  await import('@/features/profes-aulas/queries/get-personal-activo-centro')

const PASS = 'Cuenta-Bloqueada-2026!'
let centro: TestCentro
let curso: TestCurso
let directora: TestUser
let cDirectora: SupabaseClient<Database>
const cuentasCreadas: string[] = []

async function invitar() {
  const email = `bloqueada-${randomUUID()}@nido.test`
  const { data, error } = await serviceClient
    .from('invitaciones')
    .insert({
      email,
      rol_objetivo: 'profe',
      centro_id: centro.id,
      invitado_por: directora.id,
      nombre_completo: 'Profe Bloqueada',
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    })
    .select('id, token')
    .single()
  if (error || !data) throw new Error(`invitar falló: ${error?.message}`)
  return { id: data.id, email, token: data.token }
}

const aceptar = (token: string) =>
  acceptInvitationCore({
    token,
    nombreCompleto: 'Profe Bloqueada',
    password: PASS,
    idiomaPreferido: 'es',
    aceptaTerminos: true,
    aceptaPrivacidad: true,
  })

/** Acepta con el consentimiento fallando, para entrar en el rollback con los fallos pedidos. */
async function aceptarConRollback(token: string, tambienRoles: boolean) {
  fallos.fallaRpc = 'registrar_consentimiento'
  fallos.fallaEscrituraTabla = tambienRoles ? 'roles_usuario' : null
  authFalla.deleteUser = true
  fallos.fallidas = 0
  const r = await aceptar(token)
  const fallidas = fallos.fallidas
  fallos.fallaRpc = null
  fallos.fallaEscrituraTabla = null
  authFalla.deleteUser = false
  return { r, fallidas }
}

async function cuenta(email: string) {
  const { data } = await serviceClient.auth.admin.listUsers({ perPage: 1000 })
  const u = data?.users.find((x) => x.email === email) ?? null
  if (u && !cuentasCreadas.includes(u.id)) cuentasCreadas.push(u.id)
  return u
}

/** Lo que ve Dirección y lo que le pasa a la profe. */
async function estado(inv: { id: string; email: string }) {
  const u = await cuenta(inv.email)
  sesion.cliente = cDirectora
  const pendientes = await getInvitacionesProfePendientes(centro.id)
  const personal = await getPersonalDelCentro(centro.id, curso.id)
  sesion.cliente = null
  const enPendientes = pendientes.find((p) => p.id === inv.id) ?? null
  const todas = personal ? [...personal.activas, ...personal.deBaja] : []
  const { count: rolesVivos } = u
    ? await serviceClient
        .from('roles_usuario')
        .select('usuario_id', { count: 'exact', head: true })
        .eq('usuario_id', u.id)
        .is('deleted_at', null)
    : { count: 0 }
  const { error: errEntrar } = await anonClient().auth.signInWithPassword({
    email: inv.email,
    password: PASS,
  })
  const { data: invFila } = await serviceClient
    .from('invitaciones')
    .select('accepted_at')
    .eq('id', inv.id)
    .single()
  return {
    bloqueadaEnAuth: !!u?.banned_until && new Date(u.banned_until).getTime() > Date.now(),
    clavesEnPendientes: enPendientes ? Object.keys(enPendientes).sort() : null,
    enPersonal: !!u && todas.some((p) => p.profe_id === u.id),
    rolesVivos: rolesVivos ?? 0,
    entra: !errEntrar,
    aceptada: invFila?.accepted_at != null,
  }
}

beforeAll(async () => {
  centro = await createTestCentro('Centro Cuenta Bloqueada')
  curso = await createTestCurso(centro.id)
  directora = await createTestUser({ nombre: 'Directora Cuenta Bloqueada' })
  await asignarRol(directora.id, centro.id, 'admin')
  cDirectora = await clientFor(directora)
}, 90_000)

afterAll(async () => {
  await serviceClient.from('invitaciones').delete().eq('centro_id', centro.id)
  for (const id of [directora.id, ...cuentasCreadas]) await deleteTestUser(id)
  await deleteTestCentro(centro.id)
}, 90_000)

describe('una cuenta que el rollback dejó bloqueada: qué ve Dirección hoy (medición, B2)', () => {
  it('control: una invitación sana sale en pendientes, con estas claves', async () => {
    const inv = await invitar()
    const e = await estado(inv)
    console.warn('MEDIDA control', JSON.stringify(e))
    expect(e.clavesEnPendientes, 'premisa: Dirección ve sus invitaciones').not.toBeNull()
  })

  it('A · deleteUser falla y los roles se retiran: qué ve Dirección, y qué hace el reintento', async () => {
    const sana = await estado(await invitar())
    const inv = await invitar()
    const { r, fallidas } = await aceptarConRollback(inv.token, false)
    expect(fallidas, 'premisa: el consentimiento falló').toBeGreaterThan(0)
    expect(r).toEqual({ success: false, error: 'auth.invitation.errors.create_failed' })
    const antes = await estado(inv)
    console.warn('MEDIDA A antes', JSON.stringify(antes))
    expect(antes.bloqueadaEnAuth, 'premisa: la cuenta quedó bloqueada').toBe(true)
    // A1 y A2
    expect(antes.clavesEnPendientes).toEqual(sana.clavesEnPendientes)
    expect(antes).toMatchObject({ enPersonal: false, rolesVivos: 0, entra: false, aceptada: false })

    // A3 y A4: la profe vuelve a su enlace y acepta, sin ningún fallo.
    const r2 = await aceptar(inv.token)
    const despues = await estado(inv)
    console.warn('MEDIDA A reintento', JSON.stringify(r2), JSON.stringify(despues))
    expect(r2.success).toBe(true)
    expect(despues).toMatchObject({
      bloqueadaEnAuth: true,
      clavesEnPendientes: null,
      enPersonal: true,
      rolesVivos: 1,
      entra: false,
      aceptada: true,
    })
  })

  it('B · fallan deleteUser y el borrado de roles: qué ve Dirección, y qué hace el reintento', async () => {
    const sana = await estado(await invitar())
    const inv = await invitar()
    const { r, fallidas } = await aceptarConRollback(inv.token, true)
    expect(fallidas, 'premisa: el consentimiento y el borrado de roles fallaron').toBeGreaterThan(1)
    expect(r).toEqual({ success: false, error: 'auth.invitation.errors.create_failed' })
    const antes = await estado(inv)
    console.warn('MEDIDA B antes', JSON.stringify(antes))
    expect(antes.bloqueadaEnAuth, 'premisa: la cuenta quedó bloqueada').toBe(true)
    // B1 y B2
    expect(antes.clavesEnPendientes).toEqual(sana.clavesEnPendientes)
    expect(antes).toMatchObject({ enPersonal: true, rolesVivos: 1, entra: false, aceptada: false })

    // B3
    const r2 = await aceptar(inv.token)
    console.warn('MEDIDA B reintento', JSON.stringify(r2))
    expect(r2).toEqual({
      success: false,
      error: 'auth.invitation.errors.email_already_registered',
    })
    expect((await estado(inv)).entra).toBe(false)
  })
})
