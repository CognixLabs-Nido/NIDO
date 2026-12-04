import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createTestCentro,
  createTestUser,
  darAcuseDeLaCuenta,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * Ningún rol vivo sin el acuse de la cuenta (`20270226120000`, trigger `roles_usuario_con_acuse`; decisión de Jose
 * del 2026-12-03). El guard `rol-con-acuse.test.ts` cubre el código de la app; esto cubre lo que el guard no ve: el
 * panel de Supabase y las migraciones, que es por donde entró la admin de CEI Ejemplo. Por eso se mide con el
 * servicio, que no pasa por ninguna puerta de la app.
 *
 * Solo al DAR un rol (insertarlo vivo, reactivarlo o pasarlo a otra cuenta): las filas vivas de antes sin acuse (2 en
 * producción el 2026-12-03) se dejan, y la puerta del acuse de la app se lo pide a la persona al entrar.
 */
describe('ningún rol vivo sin el acuse de la cuenta', () => {
  let centro: TestCentro
  let sinAcuse: TestUser
  let conAcuse: TestUser
  let revocado: TestUser
  let legado: TestUser

  const consentimientos = async (usuario_id: string) => {
    const { data, error } = await serviceClient
      .from('consentimientos')
      .select('tipo, revocado_en')
      .eq('usuario_id', usuario_id)
    expect(error).toBeNull()
    return data ?? []
  }
  const darRol = (usuario_id: string, rol: 'profe' | 'directora' = 'profe') =>
    serviceClient.from('roles_usuario').insert({ usuario_id, centro_id: centro.id, rol })

  beforeAll(async () => {
    centro = await createTestCentro('Centro Acuse Al Dar Rol')
    sinAcuse = await createTestUser({ nombre: 'Sin Acuse', acuse: false })
    conAcuse = await createTestUser({ nombre: 'Con Acuse' })
    revocado = await createTestUser({ nombre: 'Acuse Revocado' })
    legado = await createTestUser({ nombre: 'Legado Sin Acuse' })
  })

  afterAll(async () => {
    await serviceClient
      .from('consentimientos')
      .delete()
      .in('usuario_id', [sinAcuse.id, conAcuse.id, revocado.id, legado.id])
    await deleteTestCentro(centro.id)
    for (const u of [sinAcuse, conAcuse, revocado, legado]) await deleteTestUser(u.id)
  })

  it('sin acuse, ni el servicio le da un rol vivo: 23514 sin_acuse', async () => {
    expect(await consentimientos(sinAcuse.id), 'premisa: la cuenta no tiene acuse').toHaveLength(0)
    const { error } = await darRol(sinAcuse.id)
    expect(error?.code).toBe('23514')
    expect(error?.hint).toBe('sin_acuse')
  })

  it('tampoco por dar_rol_de_invitacion (la vía de la invitación y del alta)', async () => {
    const { error } = await serviceClient.rpc('dar_rol_de_invitacion', {
      p_usuario_id: sinAcuse.id,
      p_centro_id: centro.id,
      p_rol: 'tutor_legal',
    })
    expect(error?.code).toBe('23514')
    expect(error?.hint).toBe('sin_acuse')
  })

  it('un rol dado de baja sí entra (no da acceso a nada)', async () => {
    const { error } = await serviceClient.from('roles_usuario').insert({
      usuario_id: sinAcuse.id,
      centro_id: centro.id,
      rol: 'autorizado',
      deleted_at: new Date().toISOString(),
      deleted_reason: 'revocacion_familia',
    })
    expect(error).toBeNull()
  })

  it('y reactivarlo sin acuse, no', async () => {
    const { error } = await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: null, deleted_reason: null })
      .eq('usuario_id', sinAcuse.id)
      .eq('rol', 'autorizado')
    expect(error?.code).toBe('23514')
    expect(error?.hint).toBe('sin_acuse')
  })

  it('con el acuse, entra (control positivo)', async () => {
    expect((await consentimientos(conAcuse.id)).map((c) => c.tipo).sort()).toEqual([
      'privacidad',
      'terminos',
    ])
    const { error } = await darRol(conAcuse.id)
    expect(error).toBeNull()
  })

  it('con los términos revocados, no entra', async () => {
    const { error: errRev } = await serviceClient
      .from('consentimientos')
      .update({ revocado_en: new Date().toISOString() })
      .eq('usuario_id', revocado.id)
      .eq('tipo', 'terminos')
    expect(errRev).toBeNull()
    const t = (await consentimientos(revocado.id)).find((c) => c.tipo === 'terminos')
    expect(t?.revocado_en, 'premisa: los términos están revocados').not.toBeNull()
    const { error } = await darRol(revocado.id)
    expect(error?.code).toBe('23514')
    expect(error?.hint).toBe('sin_acuse')
  })

  it('una fila viva de antes, sin acuse, no se toca: se actualiza y se da de baja', async () => {
    // El LEGADO, montado como pasó en producción: la cuenta tenía rol vivo antes del trigger. Aquí: acuse dado, rol
    // dado, y después las filas de consentimientos borradas con el servicio (el trigger solo mira al DAR un rol).
    const { error: errRol } = await darRol(legado.id, 'directora')
    expect(errRol).toBeNull()
    await serviceClient.from('consentimientos').delete().eq('usuario_id', legado.id)
    expect(await consentimientos(legado.id), 'premisa: el legado no tiene acuse').toHaveLength(0)

    const otra = await serviceClient
      .from('roles_usuario')
      // Una actualización que no da el rol (el mismo rol): no la mira el trigger.
      .update({ rol: 'directora' })
      .eq('usuario_id', legado.id)
      .select('id')
    expect(otra.error).toBeNull()
    expect(otra.data).toHaveLength(1)

    const baja = await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: new Date().toISOString(), deleted_reason: 'revocacion_familia' })
      .eq('usuario_id', legado.id)
      .select('id')
    expect(baja.error).toBeNull()
    expect(baja.data).toHaveLength(1)

    // Y volver a darlo ya no: es dar un rol.
    const vuelve = await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: null, deleted_reason: null })
      .eq('usuario_id', legado.id)
    expect(vuelve.error?.hint).toBe('sin_acuse')
    // Con su acuse otra vez, sí.
    await darAcuseDeLaCuenta(legado.id)
    const ahora = await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: null, deleted_reason: null })
      .eq('usuario_id', legado.id)
    expect(ahora.error).toBeNull()
  })
})
