import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import {
  clientFor,
  createTestCentro,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * La puerta del acuse (decisión de Jose del 2026-12-03, opción B). Medido ese día: la admin de un centro se creó a
 * mano (panel de Supabase + una migración) sin términos ni privacidad, y `acceptPendingInvitationCore` daba un rol a
 * una cuenta que ya existía suponiendo que «ya los dio al registrarse». Aquí, con sesiones reales:
 *   - una cuenta sin acuse no recibe el rol al aceptar una invitación, y se le dice;
 *   - la salida existe: la propia cuenta, con su sesión, acepta en la puerta (`aceptarTerminos`), y entonces sí;
 *   - nadie acepta por ella: ni sin marcar las casillas, ni la sesión de otra cuenta.
 */

const sesion = vi.hoisted(() => ({ actual: null as SupabaseClient<Database> | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('test: falta la sesión de quien actúa')
    return sesion.actual
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }),
}))

const { acusesQueFaltan } = await import('@/features/auth/lib/acuse-de-la-cuenta')
const { aceptarTerminos } = await import('@/features/auth/actions/aceptar-terminos')
const { acceptPendingInvitationCore } = await import('@/features/auth/actions/accept-invitation')

let centro: { id: string }
let cuenta: TestUser
let otra: TestUser
let invitacionId: string

async function filasDeAcuse(usuarioId: string): Promise<number> {
  const { count, error } = await serviceClient
    .from('consentimientos')
    .select('id', { count: 'exact', head: true })
    .eq('usuario_id', usuarioId)
    .in('tipo', ['terminos', 'privacidad'])
  if (error) throw new Error(error.message)
  return count ?? -1
}
async function rolesEnElCentro(usuarioId: string): Promise<number> {
  const { count, error } = await serviceClient
    .from('roles_usuario')
    .select('id', { count: 'exact', head: true })
    .eq('usuario_id', usuarioId)
    .eq('centro_id', centro.id)
    .is('deleted_at', null)
  if (error) throw new Error(error.message)
  return count ?? -1
}
const aceptarInvitacion = () =>
  acceptPendingInvitationCore(
    { serviceClient, user: { id: cuenta.id, email: cuenta.email } },
    invitacionId
  )

beforeAll(async () => {
  centro = await createTestCentro('Acuse de la cuenta')
  // Sin acuse: es la premisa (desde `20270226120000` las cuentas de test lo traen por defecto).
  cuenta = await createTestUser({ nombre: 'Admin Hecha A Mano', acuse: false })
  otra = await createTestUser({ nombre: 'Otra Cuenta Acuse' })
  const { data, error } = await serviceClient
    .from('invitaciones')
    .insert({
      email: cuenta.email,
      rol_objetivo: 'admin',
      centro_id: centro.id,
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  invitacionId = data.id
}, 120_000)

afterAll(async () => {
  await serviceClient.from('invitaciones').delete().eq('id', invitacionId)
  for (const u of [cuenta, otra]) if (u) await deleteTestUser(u.id)
  if (centro) await deleteTestCentro(centro.id)
})

describe('la puerta del acuse', () => {
  it('premisa: una cuenta hecha sin aceptar nada no tiene acuse (lo lee ella misma, con su sesión)', async () => {
    expect(await filasDeAcuse(cuenta.id)).toBe(0)
    expect(await acusesQueFaltan(await clientFor(cuenta), cuenta.id)).toEqual([
      'terminos',
      'privacidad',
    ])
  })

  it('aceptar una invitación de admin sin acuse: no da el rol, no marca la invitación, y lo dice', async () => {
    expect(await aceptarInvitacion()).toEqual({
      success: false,
      error: 'auth.invitation.errors.falta_acuse',
    })
    expect(await rolesEnElCentro(cuenta.id)).toBe(0)
    const { data } = await serviceClient
      .from('invitaciones')
      .select('accepted_at')
      .eq('id', invitacionId)
      .single()
    expect(data?.accepted_at).toBeNull()
  })

  it('sin marcar las casillas, la puerta no registra nada', async () => {
    sesion.actual = await clientFor(cuenta)
    expect(await aceptarTerminos({ terminos: false, privacidad: true })).toEqual({
      success: false,
      error: 'auth.validation.terms_required',
    })
    expect(await filasDeAcuse(cuenta.id)).toBe(0)
  })

  it('nadie acepta por ella: la sesión de otra cuenta no registra su acuse', async () => {
    const { error } = await (
      await clientFor(otra)
    ).rpc('registrar_consentimiento', {
      p_usuario_id: cuenta.id,
      p_tipo: 'terminos',
      p_version: 'v1.0',
    })
    expect(error?.code).toBe('42501')
    expect(await filasDeAcuse(cuenta.id)).toBe(0)
  })

  it('la salida: ella acepta en la puerta, con su sesión; ya no le falta nada y la invitación entra', async () => {
    sesion.actual = await clientFor(cuenta)
    expect(await aceptarTerminos({ terminos: true, privacidad: true })).toEqual({
      success: true,
      data: { registrados: 2 },
    })
    const { data: filas } = await serviceClient
      .from('consentimientos')
      .select('tipo, version, metodo_firma')
      .eq('usuario_id', cuenta.id)
    // Orden alfabético aquí: `.order('tipo')` ordena por el del enum.
    expect([...(filas ?? [])].sort((a, b) => a.tipo.localeCompare(b.tipo))).toEqual([
      { tipo: 'privacidad', version: 'v1.0', metodo_firma: 'digital' },
      { tipo: 'terminos', version: 'v1.0', metodo_firma: 'digital' },
    ])
    expect(await acusesQueFaltan(await clientFor(cuenta), cuenta.id)).toEqual([])
    expect(await aceptarInvitacion()).toEqual({ success: true, data: { rol: 'admin' } })
    expect(await rolesEnElCentro(cuenta.id)).toBe(1)
  })
})
