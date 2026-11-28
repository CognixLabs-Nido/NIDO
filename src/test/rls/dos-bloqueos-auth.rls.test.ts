import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { clienteConFallos, type SesionConFallos } from './lectura-fallida'
import {
  anonClient,
  asignarRol,
  createTestCentro,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * Medición (2026-11-28, antes de escribir el botón de Dirección para la cuenta a medias): hay dos sitios que
 * bloquean una cuenta en Auth, `deshacerCuentaNueva` y la purga del olvido (`anonimizarCuentaAuth`). ¿Se
 * distinguen hoy? Las dos cuentas las monta la acción real de aceptar la invitación; la de la purga entra con
 * su contraseña antes de purgarse. Lo único simulado: `registrar_consentimiento` y `auth.admin.deleteUser`
 * fallando (para la del rollback). Fixtures ficticios. Predicciones: ~/nido-logs/17/b2/dos-bloqueos.
 */
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }),
}))

const authFalla = vi.hoisted(() => ({ deleteUser: false }))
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
const { purgarUno } = await import('@/features/olvido/actions/purgar-vencidos')

const PASS = 'Dos-Bloqueos-2026!'
let centro: TestCentro
let directora: TestUser
const cuentas: string[] = []

async function invitar(nombre: string) {
  const email = `dos-bloqueos-${randomUUID()}@nido.test`
  const { data, error } = await serviceClient
    .from('invitaciones')
    .insert({
      email,
      rol_objetivo: 'profe',
      centro_id: centro.id,
      invitado_por: directora.id,
      nombre_completo: nombre,
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    })
    .select('id, token')
    .single()
  if (error || !data) throw new Error(`invitar falló: ${error?.message}`)
  return { id: data.id, email, token: data.token }
}

const aceptar = (token: string, nombre: string) =>
  acceptInvitationCore({
    token,
    nombreCompleto: nombre,
    password: PASS,
    idiomaPreferido: 'es',
    aceptaTerminos: true,
    aceptaPrivacidad: true,
  })

async function authDe(id: string) {
  const { data, error } = await serviceClient.auth.admin.getUserById(id)
  expect(error).toBeNull()
  return data.user!
}
const bloqueada = (u: { banned_until?: string | null }) =>
  !!u.banned_until && new Date(u.banned_until).getTime() > Date.now() + 50 * 365 * 86_400_000

/** La búsqueda que haría un botón que parte de la invitación. */
async function cuentaDeLaInvitacion(invitacionId: string) {
  const { data: inv } = await serviceClient
    .from('invitaciones')
    .select('email, accepted_at')
    .eq('id', invitacionId)
    .single()
  const { data, error } = await serviceClient
    .rpc('buscar_auth_user_por_email', { p_email: inv!.email })
    .maybeSingle()
  expect(error).toBeNull()
  return { emailInvitacion: inv!.email, cuenta: data ?? null }
}

/** Todo lo que hay en la base sobre la cuenta y que podría decir por qué está bloqueada. */
async function rastroEnLaBase(usuarioId: string) {
  const { count: olvidos } = await serviceClient
    .from('olvido_solicitudes')
    .select('id', { count: 'exact', head: true })
    .eq('sujeto_id', usuarioId)
    .not('purgado_en', 'is', null)
  const { count: roles } = await serviceClient
    .from('roles_usuario')
    .select('usuario_id', { count: 'exact', head: true })
    .eq('usuario_id', usuarioId)
  return { olvidosPurgados: olvidos ?? 0, rolesFilas: roles ?? 0 }
}

beforeAll(async () => {
  centro = await createTestCentro('Centro Dos Bloqueos')
  directora = await createTestUser({ nombre: 'Directora Dos Bloqueos' })
  await asignarRol(directora.id, centro.id, 'admin')
}, 90_000)

afterAll(async () => {
  await serviceClient.from('olvido_solicitudes').delete().in('sujeto_id', cuentas)
  await serviceClient.from('invitaciones').delete().eq('centro_id', centro.id)
  for (const id of [directora.id, ...cuentas]) await deleteTestUser(id)
  await deleteTestCentro(centro.id)
}, 90_000)

describe('los dos bloqueos de Auth: qué los distingue hoy (medición)', () => {
  it('rollback frente a purga del olvido', async () => {
    // R: la cuenta que deja bloqueada el rollback.
    const invR = await invitar('Profe Rollback Medida')
    fallos.fallaRpc = 'registrar_consentimiento'
    authFalla.deleteUser = true
    fallos.fallidas = 0
    const rR = await aceptar(invR.token, 'Profe Rollback Medida')
    fallos.fallaRpc = null
    authFalla.deleteUser = false
    expect(rR).toEqual({ success: false, error: 'auth.invitation.errors.create_failed' })
    const idR = (await cuentaDeLaInvitacion(invR.id)).cuenta?.id
    expect(idR, 'premisa R: la cuenta sigue en Auth').toBeTruthy()
    cuentas.push(idR!)

    // P: una profe que entró de verdad y después se purgó por olvido.
    const invP = await invitar('Profe Purga Medida')
    const rP = await aceptar(invP.token, 'Profe Purga Medida')
    expect(rP.success, 'premisa P: la aceptación real funcionó').toBe(true)
    const idP = (rP as { data: { usuarioId: string } }).data.usuarioId
    cuentas.push(idP)
    const entraP = await anonClient().auth.signInWithPassword({ email: invP.email, password: PASS })
    expect(entraP.error, 'premisa P: entra con su contraseña antes de la purga').toBeNull()
    expect((await rastroEnLaBase(idP)).rolesFilas, 'premisa P: tiene su rol').toBe(1)
    const { data: solicitud, error: errSol } = await serviceClient.rpc('solicitar_olvido_usuario', {
      p_usuario_id: idP,
      p_centro_id: centro.id,
      p_inmediato: true,
    })
    expect(errSol).toBeNull()
    await purgarUno(serviceClient, {
      solicitud_id: solicitud!,
      sujeto_tipo: 'usuario',
      sujeto_id: idP,
      centro_id: centro.id,
      gracia_hasta: new Date().toISOString(),
    })

    const aR = await authDe(idR!)
    const aP = await authDe(idP)
    const baseR = await rastroEnLaBase(idR!)
    const baseP = await rastroEnLaBase(idP)
    const busR = await cuentaDeLaInvitacion(invR.id)
    const busP = await cuentaDeLaInvitacion(invP.id)
    const medida = {
      R: {
        bloqueada: bloqueada(aR),
        emailEsElDeLaInvitacion: aR.email === invR.email,
        clavesAppMetadata: Object.keys(aR.app_metadata ?? {}).sort(),
        clavesUserMetadataConValor: Object.entries(aR.user_metadata ?? {})
          .filter(([, v]) => v !== null)
          .map(([k]) => k)
          .sort(),
        ...baseR,
        botonDesdeInvitacion: busR.cuenta ? 'encuentra' : 'no_encuentra',
      },
      P: {
        bloqueada: bloqueada(aP),
        emailAnonimizado: aP.email === `borrado+${idP}@borrado.invalid`,
        clavesAppMetadata: Object.keys(aP.app_metadata ?? {}).sort(),
        clavesUserMetadataConValor: Object.entries(aP.user_metadata ?? {})
          .filter(([, v]) => v !== null)
          .map(([k]) => k)
          .sort(),
        ...baseP,
        emailDeSuInvitacion: busP.emailInvitacion,
        botonDesdeInvitacion: busP.cuenta ? 'encuentra' : 'no_encuentra',
      },
    }
    console.warn('MEDIDA dos bloqueos', JSON.stringify(medida))

    // Premisas: las dos están bloqueadas, y la de la purga se purgó de verdad.
    expect(medida.R.bloqueada, 'premisa R: bloqueada').toBe(true)
    expect(medida.P.bloqueada, 'premisa P: bloqueada').toBe(true)
    expect(baseP.olvidosPurgados, 'premisa P: la solicitud de olvido quedó purgada').toBe(1)

    // P1: nada en Auth dice por qué.
    expect(medida.R.clavesAppMetadata).toEqual(medida.P.clavesAppMetadata)
    // P2: subproductos.
    expect(medida.R.emailEsElDeLaInvitacion).toBe(true)
    expect(medida.P.emailAnonimizado).toBe(true)
    expect(baseR.olvidosPurgados).toBe(0)
    // P4, control positivo: desde la invitación, el botón encuentra la del rollback.
    expect(medida.R.botonDesdeInvitacion).toBe('encuentra')
    // P5, control negativo: desde la invitación, no encuentra la purgada.
    expect(medida.P.emailDeSuInvitacion).toBe('[borrado]')
    expect(medida.P.botonDesdeInvitacion).toBe('no_encuentra')
  })
})
