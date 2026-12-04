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
  createTestNino,
  createTestUser,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestAula,
  type TestCentro,
  type TestCurso,
  type TestUser,
} from './setup'

/**
 * Las altas de profe que no terminaron (decisiones del 2026-11-28 y del 2026-11-30,
 * `docs/specs/fallos-leidos-c/decisiones/`). Predicciones, escritas antes:
 * ~/nido-logs/19/cuenta-a-medias/PREDICCION.md (R1…R16).
 *
 * Las premisas, por las vías reales: `invitarProfe` con la sesión de la directora, `acceptInvitationCore`,
 * `pedir_olvido_usuario` con la sesión de la directora y la purga del olvido. Lo único simulado: el
 * consentimiento o el aula fallando (para entrar en la vuelta atrás del alta), `deleteUser`, el DELETE de
 * roles, el bloqueo y el desbloqueo de Auth fallando, la entrada del final del alta fallando (E2), y las
 * lecturas nuevas cayendo. Fixtures ficticios.
 */
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/shared/lib/correo/enviar-correo', () => ({
  enviarCorreo: async () => ({ enviado: true }),
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    Object.assign((k: string) => k, {
      has: () => true,
      rich: (k: string) => k,
      raw: (k: string) => k,
    }),
}))
vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://127.0.0.1:3000')

const authFalla = vi.hoisted(() => ({ deleteUser: false, bloqueo: false, desbloqueo: false }))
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
const fallosSesion = vi.hoisted(
  () => ({ actual: null, fallaTabla: null, fallaRpc: null, fallidas: 0 }) as SesionConFallos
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
      admin.updateUserById = (async (id: string, attrs: Parameters<typeof updateUserById>[1]) => {
        if (authFalla.bloqueo && attrs.ban_duration && attrs.ban_duration !== 'none')
          return err('bloqueo: fallo simulado')
        if (authFalla.desbloqueo && attrs.ban_duration === 'none')
          return err('desbloqueo: fallo simulado')
        return updateUserById(id, attrs)
      }) as typeof admin.updateUserById
      fallos.actual = service
      return clienteConFallos(fallos)
    },
  }
})

const { invitarProfe } = await import('@/features/auth/actions/invitar-profe')
const { acceptInvitationCore } = await import('@/features/auth/actions/accept-invitation')
const { terminarCuentaAMedias, borrarCuentaAMedias } =
  await import('@/features/auth/actions/cuenta-a-medias')
const { purgarUno } = await import('@/features/olvido/actions/purgar-vencidos')
const { getInvitacionesProfePendientes } =
  await import('@/features/auth/queries/get-invitaciones-profe')
const { leerCentrosDe } = await import('@/features/centros/contexto/roles-del-usuario')
const { getPersonalDelCentro } =
  await import('@/features/profes-aulas/queries/get-personal-activo-centro')
const { darSalidaDelCentro } = await import('@/features/profes-aulas/actions/baja-personal')
const { cuentaYaUsada } = await import('@/features/auth/lib/cuenta-a-medias')

const PASS = 'Medias-Alta-2026!'
let centro: TestCentro
let curso: TestCurso
let aula: TestAula
let directora: TestUser
let cDirectora: SupabaseClient<Database>
let existente: TestUser
const extras: string[] = []
let otroCentro: TestCentro
type Otro = {
  cliente: SupabaseClient<Database>
  ve: (c: SupabaseClient<Database>) => Promise<boolean>
}
const otros = {} as Record<'profe' | 'tutor' | 'autorizado' | 'otraDireccion', Otro>
const cuentas: string[] = []

type Caso = { clave: string; email: string; invitacionId: string; token: string; id?: string }
const C: Record<string, Caso> = {}

/** Como Dirección, con su sesión real (y sus lecturas, que se pueden tumbar con `fallosSesion`). */
function comoDireccion() {
  fallosSesion.actual = cDirectora
  sesion.cliente = clienteConFallos(fallosSesion)
}

async function invitarReal(clave: string, email = `medias-${randomUUID()}@nido.test`) {
  comoDireccion()
  const r = await invitarProfe(
    { nombreCompleto: `Profe ${clave}`, email, aulaId: aula.id, tipoPersonalAula: 'profesora' },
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

/**
 * Alta que se queda a medias: falla `donde` (el consentimiento o el aula) y la vuelta atrás no borra la cuenta.
 * Desde 2026-12-03 `acceptInvitationCore` registra el acuse ANTES de dar el rol (y la base no da un rol vivo sin
 * él, `roles_usuario_con_acuse`): si falla el consentimiento, nunca hubo rol. La opción de antes de simular que
 * el DELETE de roles fallaba (S3, S7, SS con su rol vivo y sin aceptación) ya no tiene camino real: ver
 * `legadoRolSinAcuse`.
 */
async function aMedias(c: Caso, f: { donde: 'consentimiento' | 'aula'; bloqueo?: boolean }) {
  fallos.fallaRpc = f.donde === 'consentimiento' ? 'registrar_consentimiento' : null
  fallos.fallaEscrituraTabla = f.donde === 'aula' ? 'profes_aulas' : null
  authFalla.deleteUser = true
  authFalla.bloqueo = !!f.bloqueo
  fallos.fallidas = 0
  const r = await aceptar(c)
  const fallidas = fallos.fallidas
  fallos.fallaRpc = null
  fallos.fallaEscrituraTabla = null
  authFalla.deleteUser = false
  authFalla.bloqueo = false
  expect(fallidas, `premisa ${c.clave}: entró en la vuelta atrás`).toBeGreaterThan(0)
  expect(r.success, `premisa ${c.clave}: la aceptación falló`).toBe(false)
  c.id = (await cuenta(c.email))!.id
}

/**
 * El LEGADO «rol vivo sin acuse» (S3, S7): hoy no lo produce ningún camino de la app ni de la base, pero existe
 * (2 filas en producción el 2026-12-03, de antes del trigger `roles_usuario_con_acuse`, que solo mira al DAR el
 * rol). Se monta como se produjo de verdad: con el acuse dado, el rol dado, y después las filas de consentimientos
 * borradas con el servicio. Parte de un alta a medias por el aula (acuse guardado, bloqueada, sin rol ni aula, sin
 * aceptar la invitación, nunca entró); cada paso afirma su premisa.
 */
async function legadoRolSinAcuse(c: Caso) {
  await aMedias(c, { donde: 'aula' })
  expect(
    (await consentimientos(c.id!)).map((x) => x.tipo).sort(),
    `premisa ${c.clave}: el acuse dado`
  ).toEqual(['privacidad', 'terminos'])
  await asignarRol(c.id!, centro.id, 'profe')
  expect(await rolesVivos(c.id!), `premisa ${c.clave}: el rol dado`).toEqual(['profe'])
  const { error } = await serviceClient.from('consentimientos').delete().eq('usuario_id', c.id!)
  expect(error, `premisa ${c.clave}: sus consentimientos, borrados con el servicio`).toBeNull()
  expect(await consentimientos(c.id!), `premisa ${c.clave}: sin acuse`).toEqual([])
}

async function cuenta(email: string) {
  const { data, error } = await serviceClient
    .rpc('buscar_auth_user_por_email', { p_email: email })
    .maybeSingle()
  expect(error).toBeNull()
  if (!data) return null
  const { data: u } = await serviceClient.auth.admin.getUserById(data.id)
  if (u.user && !cuentas.includes(u.user.id)) cuentas.push(u.user.id)
  return u.user
}

const bloqueada = async (email: string) => {
  const u = await cuenta(email)
  return !!u?.banned_until && new Date(u.banned_until).getTime() > Date.now()
}

async function consentimientos(usuarioId: string) {
  const { data, error } = await serviceClient
    .from('consentimientos')
    .select('id, tipo, version')
    .eq('usuario_id', usuarioId)
    .order('id')
  expect(error).toBeNull()
  return data ?? []
}

async function rolesVivos(usuarioId: string) {
  const { data, error } = await serviceClient
    .from('roles_usuario')
    .select('rol')
    .eq('usuario_id', usuarioId)
    .eq('centro_id', centro.id)
    .is('deleted_at', null)
  expect(error).toBeNull()
  return (data ?? []).map((r) => r.rol)
}

async function aulasVivas(usuarioId: string) {
  const { data, error } = await serviceClient
    .from('profes_aulas')
    .select('id')
    .eq('profe_id', usuarioId)
    .eq('aula_id', aula.id)
    .is('fecha_fin', null)
    .is('deleted_at', null)
  expect(error).toBeNull()
  return (data ?? []).length
}

async function aceptadaEn(invitacionId: string) {
  const { data } = await serviceClient
    .from('invitaciones')
    .select('accepted_at')
    .eq('id', invitacionId)
    .single()
  return data!.accepted_at
}

async function reglaComoDireccion() {
  const { data, error } = await cDirectora.rpc('cuentas_a_medias', { p_centro_id: centro.id })
  expect(error).toBeNull()
  return data ?? []
}

const clavesDe = (filas: { invitacion_id: string }[]) =>
  Object.values(C)
    .filter((c) => filas.some((f) => f.invitacion_id === c.invitacionId))
    .map((c) => c.clave)
    .sort()

// Lo que cada caso tenía de consentimientos al empezar (R16: no crece por nada de este flujo).
const consentimientosAntes: Record<string, string[]> = {}

beforeAll(async () => {
  centro = await createTestCentro('Centro Medias')
  curso = await createTestCurso(centro.id)
  aula = await createTestAula(centro.id, curso.id, 'Aula Medias')
  directora = await createTestUser({ nombre: 'Directora Medias' })
  await asignarRol(directora.id, centro.id, 'admin')
  cDirectora = await clientFor(directora)
  existente = await createTestUser({ nombre: 'Profe Existente Medias' })

  C.S0 = await invitarReal('S0')
  C.S1 = await invitarReal('S1')
  await aMedias(C.S1, { donde: 'consentimiento' })
  C.S2 = await invitarReal('S2')
  await aMedias(C.S2, { donde: 'consentimiento', bloqueo: true })
  C.S3 = await invitarReal('S3')
  await legadoRolSinAcuse(C.S3)
  C.SA = await invitarReal('SA')
  await aMedias(C.SA, { donde: 'aula' })
  C.SB = await invitarReal('SB')
  await aMedias(C.SB, { donde: 'aula' })
  C.S4 = await invitarReal('S4')
  const r4 = await aceptar(C.S4)
  expect(r4.success, 'premisa S4: aceptada').toBe(true)
  C.S4.id = (r4 as { data: { usuarioId: string } }).data.usuarioId
  C.S5 = await invitarReal('S5', existente.email)
  C.S6 = await invitarReal('S6')
  const r6 = await aceptar(C.S6)
  expect(r6.success, 'premisa S6: aceptada').toBe(true)
  C.S6.id = (r6 as { data: { usuarioId: string } }).data.usuarioId
  const { data: sol, error: errSol } = await serviceClient.rpc('solicitar_olvido_usuario', {
    p_usuario_id: C.S6.id,
    p_centro_id: centro.id,
    p_inmediato: true,
  })
  expect(errSol).toBeNull()
  await purgarUno(serviceClient, {
    solicitud_id: sol!,
    sujeto_tipo: 'usuario',
    sujeto_id: C.S6.id,
    centro_id: centro.id,
    gracia_hasta: new Date().toISOString(),
  })
  // S7: como S3 (el legado: bloqueada, con su rol vivo y sin acuse) y después Dirección pide su olvido con su sesión.
  C.S7 = await invitarReal('S7')
  await legadoRolSinAcuse(C.S7)
  const { error: errPide } = await cDirectora.rpc('pedir_olvido_usuario', {
    p_usuario_id: C.S7.id!,
    p_centro_id: centro.id,
    p_inmediato: false,
  })
  expect(errPide, 'premisa S7: Dirección pidió su olvido').toBeNull()

  // R13: quien no debe poder. La profe es S4, que aceptó su invitación.
  const cProfe = anonClient()
  const { error: errProfe } = await cProfe.auth.signInWithPassword({
    email: C.S4.email,
    password: PASS,
  })
  expect(errProfe).toBeNull()
  otros.profe = {
    cliente: cProfe,
    ve: async (c) => {
      const { data } = await c
        .from('roles_usuario')
        .select('rol')
        .eq('centro_id', centro.id)
        .is('deleted_at', null)
      return (data ?? []).some((r) => r.rol === 'profe')
    },
  }
  const nino = await createTestNino(centro.id, 'Niño Demo Medias')
  for (const [k, tipo, rol] of [
    ['tutor', 'tutor_legal_principal', 'tutor_legal'],
    ['autorizado', 'autorizado', 'autorizado'],
  ] as const) {
    const u = await createTestUser({ nombre: `Familia Demo ${k}` })
    extras.push(u.id)
    await asignarRol(u.id, centro.id, rol)
    await crearVinculo(nino.id, u.id, tipo)
    otros[k] = {
      cliente: await clientFor(u),
      ve: async (c) => {
        const { data } = await c.rpc('es_tutor_de', { p_nino_id: nino.id })
        return data === true
      },
    }
  }
  otroCentro = await createTestCentro('Otro Centro Medias')
  const otraDir = await createTestUser({ nombre: 'Directora Otro Centro' })
  extras.push(otraDir.id)
  await asignarRol(otraDir.id, otroCentro.id, 'admin')
  otros.otraDireccion = {
    cliente: await clientFor(otraDir),
    ve: async (c) => {
      const { data } = await c.rpc('es_admin', { p_centro_id: otroCentro.id })
      return data === true
    },
  }

  for (const k of ['S1', 'S2', 'S3', 'SA', 'SB'])
    consentimientosAntes[k] = (await consentimientos(C[k]!.id!)).map((c) => c.id)
}, 300_000)

afterAll(async () => {
  sesion.cliente = null
  await serviceClient.from('platform_admins').delete().in('usuario_id', extras)
  await serviceClient.from('olvido_solicitudes').delete().in('sujeto_id', cuentas)
  await serviceClient.from('profes_aulas').delete().eq('aula_id', aula.id)
  await serviceClient.from('invitaciones').delete().eq('centro_id', centro.id)
  for (const id of [directora.id, existente.id, ...extras, ...cuentas]) await deleteTestUser(id)
  await deleteTestCentro(centro.id)
  await deleteTestCentro(otroCentro.id)
}, 120_000)

describe('las altas de profe que no terminaron', () => {
  it('P0: cada estado es el que dice ser', async () => {
    expect((await cuenta(C.S0!.email))?.email_confirmed_at ?? null, 'S0 sin confirmar').toBeNull()
    for (const k of ['S1', 'S3', 'SA', 'SB', 'S7'])
      expect(await bloqueada(C[k]!.email), `${k} bloqueada`).toBe(true)
    expect(await bloqueada(C.S2!.email), 'S2: el bloqueo falló').toBe(false)
    for (const k of ['SA', 'SB'])
      expect(
        (await consentimientos(C[k]!.id!)).map((c) => `${c.tipo}:${c.version}`).sort(),
        `${k}: su aceptación guardada`
      ).toEqual(['privacidad:v1.0', 'terminos:v1.0'])
    for (const k of ['S1', 'S2', 'S3'])
      expect(await consentimientos(C[k]!.id!), `${k}: sin aceptación`).toEqual([])
    for (const k of ['S3', 'S7'])
      expect(await rolesVivos(C[k]!.id!), `${k}: rol vivo`).toEqual(['profe'])
    // Con el orden nuevo (el acuse antes del rol), ningún alta a medias por el camino real se queda con rol.
    for (const k of ['S1', 'S2', 'SA', 'SB'])
      expect(await rolesVivos(C[k]!.id!), `${k}: sin rol`).toEqual([])
    const { data: u6 } = await serviceClient.auth.admin.getUserById(C.S6!.id!)
    expect(u6.user?.email, 'S6: la purga cambió su email').toMatch(/@borrado\.invalid$/)
    const { data: u7 } = await serviceClient.auth.admin.getUserById(C.S7!.id!)
    expect(u7.user?.email, 'S7: su email sigue siendo el de la invitación').toBe(C.S7!.email)
    const { count } = await serviceClient
      .from('olvido_solicitudes')
      .select('id', { count: 'exact', head: true })
      .eq('sujeto_id', C.S7!.id!)
    expect(count, 'S7: tiene su solicitud').toBe(1)
  })

  it('R1: la regla marca exactamente S1, S2, S3, SA y SB, con la aceptación solo en SA y SB', async () => {
    const filas = await reglaComoDireccion()
    expect(clavesDe(filas)).toEqual(['S1', 'S2', 'S3', 'SA', 'SB'])
    const conAceptacion = filas.filter((f) => f.version_terminos && f.version_privacidad)
    expect(clavesDe(conAceptacion)).toEqual(['SA', 'SB'])
  })

  it('R1n: una profe recibe 42501 y anon no puede ejecutarla', async () => {
    const cProfe = anonClient()
    const { error: errLogin } = await cProfe.auth.signInWithPassword({
      email: C.S4!.email,
      password: PASS,
    })
    expect(errLogin, 'premisa: la profe S4 entra').toBeNull()
    expect(await rolesVivos(C.S4!.id!), 'premisa: S4 es profe del centro').toEqual(['profe'])
    const { error } = await cProfe.rpc('cuentas_a_medias', { p_centro_id: centro.id })
    expect(error?.code).toBe('42501')
    const { error: errAnon } = await anonClient().rpc('cuentas_a_medias', {
      p_centro_id: centro.id,
    })
    expect(errAnon?.code).toBe('42501')
  })

  it('R2 y R3: la lista de pendientes las marca; con la lectura caída, «sin comprobar»', async () => {
    comoDireccion()
    const r = await getInvitacionesProfePendientes(centro.id)
    expect(r.aMediasSinComprobar, 'control: sin fallo, comprobado').toBe(false)
    const marcadas = r.invitaciones.filter((i) => i.a_medias)
    expect(clavesDe(marcadas.map((i) => ({ invitacion_id: i.id })))).toEqual([
      'S1',
      'S2',
      'S3',
      'SA',
      'SB',
    ])
    expect(
      clavesDe(
        marcadas
          .filter((i) => i.a_medias!.aceptacion_guardada)
          .map((i) => ({ invitacion_id: i.id }))
      )
    ).toEqual(['SA', 'SB'])

    fallosSesion.fallaRpc = 'cuentas_a_medias'
    fallosSesion.fallidas = 0
    const caida = await getInvitacionesProfePendientes(centro.id)
    fallosSesion.fallaRpc = null
    sesion.cliente = null
    expect(fallosSesion.fallidas, 'premisa: la lectura cayó').toBeGreaterThan(0)
    expect(caida.aMediasSinComprobar).toBe(true)
    expect(caida.invitaciones.length, 'la lista sale igual').toBe(r.invitaciones.length)
  })

  it('R4: la lista de personal no da como activa a S3 (bloqueada); con la lectura caída, «sin comprobar»', async () => {
    comoDireccion()
    const p = await getPersonalDelCentro(centro.id, curso.id)
    expect(p, 'el personal se leyó').not.toBeNull()
    expect(p!.bloqueoSinComprobar).toBe(false)
    const activas = new Set(p!.activas.map((x) => x.profe_id))
    expect(activas.has(C.S4!.id!), 'control: S4 activa').toBe(true)
    expect(activas.has(C.S3!.id!), 'S3 no sale como activa').toBe(false)

    fallosSesion.fallaRpc = 'personal_bloqueado'
    fallosSesion.fallidas = 0
    const caida = await getPersonalDelCentro(centro.id, curso.id)
    fallosSesion.fallaRpc = null
    sesion.cliente = null
    expect(fallosSesion.fallidas, 'premisa: la lectura cayó').toBeGreaterThan(0)
    expect(caida!.bloqueoSinComprobar).toBe(true)
  })

  it('R5: el reintento de la profe con el alta a medias se para sin aceptar la invitación', async () => {
    for (const k of ['S1', 'S2', 'S3', 'SA']) {
      const r = await aceptar(C[k]!)
      expect(r, `${k}`).toEqual({ success: false, error: 'auth.invitation.errors.cuenta_a_medias' })
      expect(await aceptadaEn(C[k]!.invitacionId), `${k}: sigue sin aceptar`).toBeNull()
    }
    expect(await bloqueada(C.S1!.email), 'S1 sigue bloqueada').toBe(true)

    fallos.fallaRpc = 'cuentas_a_medias'
    fallos.fallidas = 0
    const r = await aceptar(C.S1!)
    fallos.fallaRpc = null
    expect(fallos.fallidas, 'premisa: la lectura cayó').toBeGreaterThan(0)
    expect(r).toEqual({ success: false, error: 'common.lectura_fallida' })
    expect(await aceptadaEn(C.S1!.invitacionId)).toBeNull()
  })

  it('R7: terminar S1 (sin su aceptación) por la acción directa no da el rol ni desbloquea', async () => {
    comoDireccion()
    const r = await terminarCuentaAMedias(C.S1!.invitacionId, C.S1!.id!)
    sesion.cliente = null
    expect(r).toEqual({ success: false, error: 'admin.personal.a_medias.errors.falta_aceptacion' })
    expect(await rolesVivos(C.S1!.id!)).toEqual([])
    expect(await bloqueada(C.S1!.email)).toBe(true)
    expect(await aceptadaEn(C.S1!.invitacionId)).toBeNull()
    expect(await consentimientos(C.S1!.id!)).toEqual([])
  })

  it('R9: S7 (con solicitud de olvido) no se termina ni se borra', async () => {
    comoDireccion()
    const t = await terminarCuentaAMedias(C.S7!.invitacionId, C.S7!.id!)
    const b = await borrarCuentaAMedias(C.S7!.invitacionId, C.S7!.id!)
    sesion.cliente = null
    expect(t).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
    expect(b).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
    expect(await bloqueada(C.S7!.email), 'S7 sigue existiendo y bloqueada').toBe(true)
    const { count } = await serviceClient
      .from('olvido_solicitudes')
      .select('id', { count: 'exact', head: true })
      .eq('sujeto_id', C.S7!.id!)
    expect(count, 'su solicitud intacta').toBe(1)
  })

  it('R10: S6 (purgada) no se termina ni se borra', async () => {
    comoDireccion()
    const t = await terminarCuentaAMedias(C.S6!.invitacionId, C.S6!.id!)
    const b = await borrarCuentaAMedias(C.S6!.invitacionId, C.S6!.id!)
    sesion.cliente = null
    expect(t).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
    expect(b).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
    const { data: u6 } = await serviceClient.auth.admin.getUserById(C.S6!.id!)
    expect(u6.user, 'S6 sigue existiendo').not.toBeNull()
    expect(new Date(u6.user!.banned_until!).getTime()).toBeGreaterThan(Date.now())
  })

  it('R11: la cuenta de otra invitación no se termina ni se borra', async () => {
    comoDireccion()
    const t = await terminarCuentaAMedias(C.SA!.invitacionId, C.S1!.id!)
    const b = await borrarCuentaAMedias(C.S2!.invitacionId, C.S1!.id!)
    sesion.cliente = null
    expect(t).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
    expect(b).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
    expect(await bloqueada(C.S1!.email), 'S1 sigue existiendo y bloqueada').toBe(true)
    expect(await rolesVivos(C.SA!.id!), 'SA sigue sin rol').toEqual([])
  })

  it('R12: lo que la regla no marca no se termina', async () => {
    comoDireccion()
    const t5 = await terminarCuentaAMedias(C.S5!.invitacionId, existente.id)
    const s0 = await cuenta(C.S0!.email)
    const t0 = await terminarCuentaAMedias(C.S0!.invitacionId, s0!.id)
    sesion.cliente = null
    expect(t5).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
    expect(t0).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
  })

  // R13: quién llama. La comprobación vive en el servidor (`comprobar` en
  // src/features/auth/actions/cuenta-a-medias.ts: los centros donde la sesión es Dirección, la invitación
  // acotada a esos centros, y la regla leída con esa sesión, que mira es_admin dentro). Cada caso, con su
  // sesión real y su premisa afirmada con esa misma sesión antes de llamar.
  it.each([
    ['la profe del centro', 'profe'],
    ['un tutor legal del centro', 'tutor'],
    ['un autorizado del centro', 'autorizado'],
    ['la Dirección de otro centro', 'otraDireccion'],
  ] as const)('R13: %s no puede terminar ni borrar un alta a medias', async (_n, quien) => {
    const { cliente, ve } = otros[quien]
    const { data: esDireccion, error: errPremisa } = await cliente.rpc('es_admin', {
      p_centro_id: centro.id,
    })
    expect(errPremisa).toBeNull()
    expect(esDireccion, 'premisa: no es Dirección de este centro').toBe(false)
    expect(await ve(cliente), 'premisa: es quien dice ser').toBe(true)

    sesion.cliente = cliente
    const t = await terminarCuentaAMedias(C.SB!.invitacionId, C.SB!.id!)
    const b = await borrarCuentaAMedias(C.S3!.invitacionId, C.S3!.id!)
    sesion.cliente = null
    expect(t.success, 'terminar').toBe(false)
    expect(b.success, 'borrar').toBe(false)
    expect(t).toEqual({
      success: false,
      error:
        quien === 'otraDireccion'
          ? 'admin.personal.a_medias.errors.ya_no_esta'
          : 'auth.invitation.errors.forbidden',
    })
    expect(await rolesVivos(C.SB!.id!), 'SB sigue sin rol').toEqual([])
    expect(await bloqueada(C.SB!.email), 'SB sigue bloqueada').toBe(true)
    expect(await cuenta(C.S3!.email), 'S3 sigue existiendo').not.toBeNull()
  })

  it('R14: con la regla cayendo, ni terminar ni borrar tocan nada', async () => {
    comoDireccion()
    fallosSesion.fallaRpc = 'cuentas_a_medias'
    fallosSesion.fallidas = 0
    const t = await terminarCuentaAMedias(C.SA!.invitacionId, C.SA!.id!)
    const b = await borrarCuentaAMedias(C.S2!.invitacionId, C.S2!.id!)
    fallosSesion.fallaRpc = null
    sesion.cliente = null
    expect(fallosSesion.fallidas, 'premisa: la lectura cayó').toBe(2)
    expect(t).toEqual({ success: false, error: 'common.lectura_fallida' })
    expect(b).toEqual({ success: false, error: 'common.lectura_fallida' })
    expect(await rolesVivos(C.SA!.id!)).toEqual([])
    expect(await cuenta(C.S2!.email), 'S2 sigue existiendo').not.toBeNull()
  })

  it('R6: terminar SA (control positivo): rol, aula, sin bloqueo, aceptada, y entra con su contraseña', async () => {
    comoDireccion()
    const r = await terminarCuentaAMedias(C.SA!.invitacionId, C.SA!.id!)
    sesion.cliente = null
    expect(r).toEqual({ success: true, data: undefined })
    expect(await rolesVivos(C.SA!.id!)).toEqual(['profe'])
    expect(await aulasVivas(C.SA!.id!)).toBe(1)
    expect(await bloqueada(C.SA!.email)).toBe(false)
    expect(await aceptadaEn(C.SA!.invitacionId)).not.toBeNull()
    const entra = await anonClient().auth.signInWithPassword({ email: C.SA!.email, password: PASS })
    expect(entra.error, 'entra con la contraseña que ya puso').toBeNull()
    expect((await consentimientos(C.SA!.id!)).map((c) => c.id)).toEqual(consentimientosAntes.SA)
    expect(clavesDe(await reglaComoDireccion())).not.toContain('SA')
    comoDireccion()
    const p = await getPersonalDelCentro(centro.id, curso.id)
    sesion.cliente = null
    const sa = p!.activas.find((x) => x.profe_id === C.SA!.id)
    expect(sa?.asignaciones.map((a) => a.aula_id)).toEqual([aula.id])
  })

  it('R15: con el desbloqueo fallando, SB sigue a medias; al repetir, termina con una sola aula', async () => {
    comoDireccion()
    authFalla.desbloqueo = true
    const r = await terminarCuentaAMedias(C.SB!.invitacionId, C.SB!.id!)
    authFalla.desbloqueo = false
    sesion.cliente = null
    expect(r).toEqual({ success: false, error: 'admin.personal.a_medias.errors.no_terminada' })
    expect(await rolesVivos(C.SB!.id!), 'el rol ya está').toEqual(['profe'])
    expect(await bloqueada(C.SB!.email), 'sigue bloqueada').toBe(true)
    expect(await aceptadaEn(C.SB!.invitacionId), 'sin aceptar').toBeNull()
    expect(clavesDe(await reglaComoDireccion()), 'sigue en la regla').toContain('SB')

    comoDireccion()
    const otra = await terminarCuentaAMedias(C.SB!.invitacionId, C.SB!.id!)
    sesion.cliente = null
    expect(otra).toEqual({ success: true, data: undefined })
    expect(await aulasVivas(C.SB!.id!)).toBe(1)
    expect(await bloqueada(C.SB!.email)).toBe(false)
  })

  it('R16: ningún paso de este flujo escribe un consentimiento a nombre de la profe', async () => {
    for (const k of ['S1', 'S2', 'S3', 'SA', 'SB'])
      expect(
        (await consentimientos(C[k]!.id!)).map((c) => c.id),
        k
      ).toEqual(consentimientosAntes[k])
  })

  it('R8: borrar S1: la cuenta desaparece, la invitación sigue libre y ella acepta de cero', async () => {
    comoDireccion()
    const r = await borrarCuentaAMedias(C.S1!.invitacionId, C.S1!.id!)
    sesion.cliente = null
    expect(r).toEqual({ success: true, data: { caducada: false } })
    expect(await cuenta(C.S1!.email), 'no queda cuenta con ese email').toBeNull()
    expect(await aceptadaEn(C.S1!.invitacionId), 'la invitación sigue pendiente').toBeNull()
    const otra = await aceptar(C.S1!)
    expect(otra.success, 'acepta de cero').toBe(true)
    const nueva = (otra as { data: { usuarioId: string } }).data.usuarioId
    cuentas.push(nueva)
    expect(
      (await consentimientos(nueva)).map((c) => c.tipo).sort(),
      'su aceptación, la de ella'
    ).toEqual(['privacidad', 'terminos'])
    const entra = await anonClient().auth.signInWithPassword({ email: C.S1!.email, password: PASS })
    expect(entra.error).toBeNull()
  })
})

/**
 * Las cuentas que ha usado una persona (decisiones del 2026-11-30): ni la regla las marca ni borrar las borra.
 * Persona real es haber entrado alguna vez, ser superusuario, o tener un rol que no venga de esta invitación.
 * Dos defensas con el mismo criterio escrito dos veces: la regla (`cuentas_a_medias`, P1) y el cinturón de
 * borrar (`cuentaYaUsada`, P1b), cada una medida por su lado; R17–R19 caen solo si caen las dos. S3 (nunca entró
 * y su único rol es el de este alta fallida) sí se borra (R20). Premisas por sesiones reales: la Dirección de
 * otro centro invita y da la salida; ella acepta y entra con su contraseña.
 */
describe('una cuenta que ha usado una persona no es un alta a medias', () => {
  let centroB: TestCentro
  let aulaB: TestAula
  let cDirB: SupabaseClient<Database>
  let su: TestUser
  const K: Record<'E' | 'E2' | 'SC' | 'SD' | 'SS', Caso> = {} as never

  /** Profe real de otro centro: acepta allí (entrando o no al final) y esa Dirección le da la salida. */
  async function realQuePerdioSuRol(clave: 'E' | 'E2', entra: boolean) {
    const email = `medias-real-${randomUUID()}@nido.test`
    K[clave] = await invitarReal(clave, email)
    sesion.cliente = cDirB
    const rB = await invitarProfe(
      { nombreCompleto: `Profe ${clave}`, email, aulaId: aulaB.id, tipoPersonalAula: 'profesora' },
      'es'
    )
    expect(rB.success, `premisa ${clave}: la Dirección de B la invitó`).toBe(true)
    const idB = (rB as { data: { invitationId: string } }).data.invitationId
    const { data: invB } = await serviceClient
      .from('invitaciones')
      .select('token')
      .eq('id', idB)
      .single()
    // Sin entrar: la entrada del final del alta falla (lo único simulado aquí).
    sesion.cliente = entra
      ? null
      : {
          auth: {
            signInWithPassword: async () => ({ error: { message: 'entrada: fallo simulado' } }),
          },
        }
    const r = await acceptInvitationCore({
      token: invB!.token,
      nombreCompleto: `Profe ${clave}`,
      password: PASS,
      idiomaPreferido: 'es',
      aceptaTerminos: true,
      aceptaPrivacidad: true,
    })
    expect(r.success, `premisa ${clave}: aceptó en B`).toBe(true)
    K[clave].id = (r as { data: { usuarioId: string } }).data.usuarioId
    cuentas.push(K[clave].id!)
    sesion.cliente = cDirB
    const salida = await darSalidaDelCentro(centroB.id, K[clave].id!)
    sesion.cliente = null
    expect(salida, `premisa ${clave}: la Dirección de B le dio la salida`).toEqual({
      success: true,
      data: undefined,
    })
  }

  async function filasDeRol(usuarioId: string) {
    const { data, error } = await serviceClient
      .from('roles_usuario')
      .select('deleted_at')
      .eq('usuario_id', usuarioId)
    expect(error).toBeNull()
    return data ?? []
  }

  async function invitacionDe(c: Caso) {
    const { data, error } = await serviceClient
      .from('invitaciones')
      .select('centro_id, rol_objetivo, created_at')
      .eq('id', c.invitacionId)
      .single()
    expect(error).toBeNull()
    return { centroId: data!.centro_id, rol: data!.rol_objetivo, creadaEn: data!.created_at }
  }

  /** Borrar falla y la cuenta sigue: sea la regla o el cinturón quien lo pare. */
  async function borrarNoBorra(c: Caso) {
    comoDireccion()
    const r = await borrarCuentaAMedias(c.invitacionId, c.id!)
    sesion.cliente = null
    expect(r.success, `${c.clave}: borrar no borra`).toBe(false)
    expect(await cuenta(c.email), `${c.clave} sigue existiendo`).not.toBeNull()
  }

  beforeAll(async () => {
    centroB = await createTestCentro('Centro B Medias')
    const cursoB = await createTestCurso(centroB.id)
    aulaB = await createTestAula(centroB.id, cursoB.id, 'Aula B Medias')
    const dirB = await createTestUser({ nombre: 'Directora B Cinturon' })
    extras.push(dirB.id)
    await asignarRol(dirB.id, centroB.id, 'admin')
    cDirB = await clientFor(dirB)
    su = await createTestUser({ nombre: 'Plataforma Cinturon' })
    extras.push(su.id)
    const { error: errSu } = await serviceClient
      .from('platform_admins')
      .insert({ usuario_id: su.id })
    expect(errSu).toBeNull()

    await realQuePerdioSuRol('E', true)
    await realQuePerdioSuRol('E2', false)
    K.SC = await invitarReal('SC')
    await aMedias(K.SC, { donde: 'consentimiento', bloqueo: true })
    const entraSC = await anonClient().auth.signInWithPassword({
      email: K.SC.email,
      password: PASS,
    })
    expect(entraSC.error, 'premisa SC: entra con su contraseña (el bloqueo falló)').toBeNull()
    K.SD = await invitarReal('SD')
    await aMedias(K.SD, { donde: 'consentimiento' })
    // SS: un alta a medias (bloqueada, sin aceptar, nunca entró) que además es superusuario. Desde
    // `20270226120000` el superusuario no tiene roles propios (`superusuario_con_rol`): antes SS tenía además
    // su rol del alta vivo; ahora, sin rol, ser superusuario es lo único que la separa de SD, y es lo que se
    // mide. La tabla de superusuarios solo se escribe en migraciones (ADR-0061): ninguna sesión puede montarlo,
    // así que se pone con el servicio, como en «el mismo conjunto».
    K.SS = await invitarReal('SS')
    await aMedias(K.SS, { donde: 'consentimiento' })
    const { error: errSs } = await serviceClient
      .from('platform_admins')
      .insert({ usuario_id: K.SS.id! })
    expect(errSs).toBeNull()
  }, 300_000)

  afterAll(async () => {
    if (K.SS?.id) await serviceClient.from('platform_admins').delete().eq('usuario_id', K.SS.id)
    await serviceClient.from('profes_aulas').delete().eq('aula_id', aulaB.id)
    await serviceClient.from('invitaciones').delete().eq('centro_id', centroB.id)
    await deleteTestCentro(centroB.id)
  }, 120_000)

  it('P1: la regla marca SD y S3, y no marca a E, E2, SC ni SS', async () => {
    const e = await cuenta(K.E.email)
    const e2 = await cuenta(K.E2.email)
    const sc = await cuenta(K.SC.email)
    expect(e!.last_sign_in_at, 'premisa: E entró').toBeTruthy()
    expect(e2!.last_sign_in_at ?? null, 'premisa: E2 nunca entró').toBeNull()
    expect(sc!.last_sign_in_at, 'premisa: SC entró').toBeTruthy()
    for (const k of ['E', 'E2'] as const) {
      const filas = await filasDeRol(K[k].id!)
      expect(filas.length, `premisa ${k}: una fila de rol`).toBe(1)
      expect(filas[0]!.deleted_at, `premisa ${k}: retirada`).not.toBeNull()
    }
    expect(await filasDeRol(K.SC.id!), 'premisa SC: ninguna fila de rol').toEqual([])
    expect(await rolesVivos(C.S3!.id!), 'premisa S3: su rol vivo (el legado, sin acuse)').toEqual([
      'profe',
    ])
    const regla = await reglaComoDireccion()
    const marca = (c: Caso) =>
      regla.some((f) => f.invitacion_id === c.invitacionId && f.usuario_id === c.id)
    expect(await rolesVivos(K.SS.id!), 'premisa SS: sin rol (superusuario)').toEqual([])
    expect(await bloqueada(K.SS.email), 'premisa SS: bloqueada, como SD').toBe(true)
    const { count: esSuper } = await serviceClient
      .from('platform_admins')
      .select('usuario_id', { count: 'exact', head: true })
      .eq('usuario_id', K.SS.id!)
    expect(esSuper, 'premisa SS: superusuario').toBe(1)
    const medida = {
      E: marca(K.E),
      E2: marca(K.E2),
      SC: marca(K.SC),
      SD: marca(K.SD),
      S3: marca(C.S3!),
      SS: marca(K.SS),
    }
    console.warn('MEDIDA la regla de A marca', JSON.stringify(medida))
    expect(medida).toEqual({ E: false, E2: false, SC: false, SD: true, S3: true, SS: false })
  })

  it('P1b: el cinturón, por su lado: E, E2, SC, SS y el superusuario usadas; S3 y SD no', async () => {
    const u = await cuenta(su.email)
    expect(u!.last_sign_in_at ?? null, 'premisa: el superusuario nunca entró').toBeNull()
    expect(await filasDeRol(su.id), 'premisa: el superusuario sin roles').toEqual([])
    const medida: Record<string, boolean | null> = {}
    for (const c of [K.E, K.E2, K.SC, K.SD, C.S3!, K.SS])
      medida[c.clave] = await cuentaYaUsada(serviceClient, c.id!, await invitacionDe(c))
    medida.SU = await cuentaYaUsada(serviceClient, su.id, await invitacionDe(K.SD))
    console.warn('MEDIDA el cinturón', JSON.stringify(medida))
    expect(medida).toEqual({
      E: true,
      E2: true,
      SC: true,
      SD: false,
      S3: false,
      SS: true,
      SU: true,
    })
  })

  it('R17: la cuenta real que perdió su rol en otro centro (entró y tuvo rol) no se borra', async () => {
    await borrarNoBorra(K.E)
  })

  it('R18: la que tuvo un rol en otro centro y nunca entró no se borra', async () => {
    await borrarNoBorra(K.E2)
  })

  it('R19: la que entró y no tiene ninguna fila de rol no se borra', async () => {
    await borrarNoBorra(K.SC)
  })

  it('R24: la del superusuario (su alta quedó a medias, nunca entró) no se borra', async () => {
    await borrarNoBorra(K.SS)
  })

  it('R22: terminar a E (con su aceptación guardada en B) no le da rol en A', async () => {
    comoDireccion()
    const r = await terminarCuentaAMedias(K.E.invitacionId, K.E.id!)
    sesion.cliente = null
    expect(r).toEqual({ success: false, error: 'admin.personal.a_medias.errors.ya_no_esta' })
    expect(await rolesVivos(K.E.id!), 'E sin rol en A').toEqual([])
  })

  it('R23: SC vuelve a aceptar con su enlace y termina su alta ella misma', async () => {
    const r = await aceptar(K.SC)
    expect(r.success, JSON.stringify(r)).toBe(true)
    expect(await rolesVivos(K.SC.id!)).toEqual(['profe'])
    expect(await aceptadaEn(K.SC.invitacionId)).not.toBeNull()
  })

  it('R20: S3 (nunca entró y su único rol es el de este alta) se borra', async () => {
    comoDireccion()
    const r = await borrarCuentaAMedias(C.S3!.invitacionId, C.S3!.id!)
    sesion.cliente = null
    expect(r).toEqual({ success: true, data: { caducada: false } })
    expect(await cuenta(C.S3!.email), 'S3 ya no existe').toBeNull()
    expect(await aceptadaEn(C.S3!.invitacionId), 'su invitación sigue libre').toBeNull()
  })

  it('R21: con la lectura de roles cayendo no borra; sin la caída, SD (nunca usada) se borra', async () => {
    comoDireccion()
    fallos.fallaLecturaTabla = 'roles_usuario'
    fallos.fallidas = 0
    const caida = await borrarCuentaAMedias(K.SD.invitacionId, K.SD.id!)
    const fallidas = fallos.fallidas
    fallos.fallaLecturaTabla = null
    expect(fallidas, 'premisa: la lectura cayó').toBe(1)
    expect(caida).toEqual({ success: false, error: 'common.lectura_fallida' })
    expect(await cuenta(K.SD.email), 'SD sigue existiendo').not.toBeNull()
    comoDireccion()
    const r = await borrarCuentaAMedias(K.SD.invitacionId, K.SD.id!)
    sesion.cliente = null
    expect(r).toEqual({ success: true, data: { caducada: false } })
    expect(await cuenta(K.SD.email), 'SD ya no existe').toBeNull()
  })
})

/**
 * Quien ve el aviso puede actuar, y quien puede actuar lo ve (decisión del responsable del 2026-11-30): y
 * es el mismo conjunto que puede invitar personal. Se mide con la sesión real de cada uno, sin deducirlo
 * del código: entrar en Dirección (`leerCentrosDe`, lo que lee el layout de /admin), ver el alta marcada
 * en la lista, terminar una, borrar otra e invitar. Cada fila tiene que ser toda sí o toda no; si alguien
 * cambia un lado (la lista, un botón o la invitación), se pone rojo. Quien puede actuar, con su propia
 * alta a medias para no comerse la de otro.
 */
describe('quién ve el aviso, quién lo arregla y quién invita: el mismo conjunto', () => {
  type Quien =
    | 'admin'
    | 'directora'
    | 'superusuario'
    | 'profe'
    | 'tutor'
    | 'autorizado'
    | 'otraDireccion'
  const QUIENES: Quien[] = [
    'admin',
    'directora',
    'superusuario',
    'profe',
    'tutor',
    'autorizado',
    'otraDireccion',
  ]
  const sesiones = {} as Record<Quien, { cliente: SupabaseClient<Database>; id: string }>
  const propios = {} as Record<Quien, { terminar: Caso; borrar: Caso }>

  beforeAll(async () => {
    const directoraB = await createTestUser({ nombre: 'Directora B Medias' })
    extras.push(directoraB.id)
    await asignarRol(directoraB.id, centro.id, 'directora')
    const superU = await createTestUser({ nombre: 'Plataforma Medias' })
    extras.push(superU.id)
    const { error: errSuper } = await serviceClient
      .from('platform_admins')
      .insert({ usuario_id: superU.id })
    expect(errSuper).toBeNull()
    sesiones.admin = { cliente: cDirectora, id: directora.id }
    sesiones.directora = { cliente: await clientFor(directoraB), id: directoraB.id }
    sesiones.superusuario = { cliente: await clientFor(superU), id: superU.id }
    for (const k of ['profe', 'tutor', 'autorizado', 'otraDireccion'] as const) {
      const { data } = await otros[k].cliente.auth.getUser()
      sesiones[k] = { cliente: otros[k].cliente, id: data.user!.id }
    }

    // Las altas a medias: una con la aceptación guardada (para terminar) y otra sin ella (para borrar),
    // propias de cada uno que debería poder; las de los que no, compartidas.
    const comun = { terminar: await invitarReal('XN-t'), borrar: await invitarReal('XN-b') }
    await aMedias(comun.terminar, { donde: 'aula' })
    await aMedias(comun.borrar, { donde: 'consentimiento' })
    for (const q of QUIENES) {
      if (q === 'admin' || q === 'directora' || q === 'superusuario') {
        const t = await invitarReal(`X${q}-t`)
        await aMedias(t, { donde: 'aula' })
        const b = await invitarReal(`X${q}-b`)
        await aMedias(b, { donde: 'consentimiento' })
        propios[q] = { terminar: t, borrar: b }
      } else propios[q] = comun
    }
  }, 300_000)

  it('cada uno: o todo (entrar, ver, terminar, borrar, invitar) o nada', async () => {
    const medida: Record<string, Record<string, boolean>> = {}
    for (const q of QUIENES) {
      const { cliente, id } = sesiones[q]
      const { terminar, borrar } = propios[q]
      const centros = await leerCentrosDe(cliente, id)
      const entra = centros.some((c) => c.centroId === centro.id && c.rol === 'admin')

      fallosSesion.actual = cliente
      sesion.cliente = clienteConFallos(fallosSesion)
      const lista = await getInvitacionesProfePendientes(centro.id)
      const ve =
        !lista.aMediasSinComprobar &&
        [terminar, borrar].every(
          (c) =>
            lista.invitaciones.find((i) => i.id === c.invitacionId)?.a_medias?.usuario_id === c.id
        )
      const termina = (await terminarCuentaAMedias(terminar.invitacionId, terminar.id!)).success
      const borra = (await borrarCuentaAMedias(borrar.invitacionId, borrar.id!)).success
      const emailInvita = `medias-invita-${randomUUID()}@nido.test`
      const invita = (
        await invitarProfe(
          {
            nombreCompleto: `Profe invitada por ${q}`,
            email: emailInvita,
            aulaId: aula.id,
            tipoPersonalAula: 'profesora',
          },
          'es'
        )
      ).success
      sesion.cliente = null
      await cuenta(emailInvita) // la cuenta provisional, si salió, a la limpieza
      medida[q] = { entra, ve, termina, borra, invita }

      // Lo que no actúa no toca nada.
      if (!termina) {
        expect(await rolesVivos(terminar.id!), `${q}: sin rol`).toEqual([])
        expect(await bloqueada(terminar.email), `${q}: sigue bloqueada`).toBe(true)
      }
      if (!borra) expect(await cuenta(borrar.email), `${q}: sigue existiendo`).not.toBeNull()
    }
    console.warn('MEDIDA quién', JSON.stringify(medida))

    for (const q of QUIENES) {
      const valores = Object.values(medida[q]!)
      expect(
        valores.every((v) => v === valores[0]),
        `${q}: ${JSON.stringify(medida[q])}`
      ).toBe(true)
    }
    expect(QUIENES.filter((q) => medida[q]!.termina)).toEqual([
      'admin',
      'directora',
      'superusuario',
    ])
  })
})
