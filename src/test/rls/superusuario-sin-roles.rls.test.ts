import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createTestCentro,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * El superusuario no tiene roles propios (ADR-0061; `20270226120000`, decisión de Jose del 2026-12-03): ni se le da
 * un rol vivo, ni entra en `platform_admins` quien tiene uno. Hasta esa migración lo sostenía que nadie lo hiciera.
 * Se mide con el servicio, que es como entra cualquier escritura que no pasa por la app (el panel, una migración).
 *
 * Las cuentas llevan el acuse (`createTestUser`): el trigger del acuse dispara antes (orden alfabético) y sin él la
 * respuesta sería `sin_acuse`, no la que se mide aquí.
 */
describe('el superusuario, sin roles propios', () => {
  let centro: TestCentro
  let superU: TestUser
  let conRol: TestUser
  let normal: TestUser

  const rolesVivos = async (usuario_id: string) => {
    const { data, error } = await serviceClient
      .from('roles_usuario')
      .select('id')
      .eq('usuario_id', usuario_id)
      .is('deleted_at', null)
    expect(error).toBeNull()
    return (data ?? []).length
  }
  const esSuper = async (usuario_id: string) => {
    const { data, error } = await serviceClient
      .from('platform_admins')
      .select('usuario_id')
      .eq('usuario_id', usuario_id)
    expect(error).toBeNull()
    return (data ?? []).length === 1
  }

  beforeAll(async () => {
    centro = await createTestCentro('Centro Super Sin Roles')
    superU = await createTestUser({ nombre: 'Super Sin Roles' })
    conRol = await createTestUser({ nombre: 'Con Rol Super' })
    normal = await createTestUser({ nombre: 'Normal Super' })
    const { error } = await serviceClient.from('platform_admins').insert({ usuario_id: superU.id })
    if (error) throw new Error(`sembrar superusuario: ${error.message}`)
  })

  afterAll(async () => {
    await serviceClient.from('platform_admins').delete().in('usuario_id', [superU.id, conRol.id])
    await deleteTestCentro(centro.id)
    for (const u of [superU, conRol, normal]) await deleteTestUser(u.id)
  })

  it('control positivo: a una cuenta normal, con su acuse, el servicio le da el rol', async () => {
    const { error } = await serviceClient
      .from('roles_usuario')
      .insert({ usuario_id: normal.id, centro_id: centro.id, rol: 'directora' })
    expect(error).toBeNull()
    expect(await rolesVivos(normal.id)).toBe(1)
  })

  it('al superusuario no se le da un rol vivo: ni por la tabla ni por dar_rol_de_invitacion', async () => {
    expect(await esSuper(superU.id), 'premisa: está en platform_admins').toBe(true)
    const tabla = await serviceClient
      .from('roles_usuario')
      .insert({ usuario_id: superU.id, centro_id: centro.id, rol: 'admin' })
    expect(tabla.error?.code).toBe('23514')
    expect(tabla.error?.hint).toBe('superusuario_con_rol')
    const rpc = await serviceClient.rpc('dar_rol_de_invitacion', {
      p_usuario_id: superU.id,
      p_centro_id: centro.id,
      p_rol: 'directora',
    })
    expect(rpc.error?.code).toBe('23514')
    expect(rpc.error?.hint).toBe('superusuario_con_rol')
    expect(await rolesVivos(superU.id)).toBe(0)
  })

  it('quien tiene un rol vivo no entra en platform_admins; dado de baja, sí; y entonces no lo recupera', async () => {
    const { error: errRol } = await serviceClient
      .from('roles_usuario')
      .insert({ usuario_id: conRol.id, centro_id: centro.id, rol: 'profe' })
    expect(errRol, 'premisa: tiene un rol vivo').toBeNull()

    const vivo = await serviceClient.from('platform_admins').insert({ usuario_id: conRol.id })
    expect(vivo.error?.code).toBe('23514')
    expect(vivo.error?.hint).toBe('superusuario_con_rol')
    expect(await esSuper(conRol.id)).toBe(false)

    const { error: errBaja } = await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: new Date().toISOString(), deleted_reason: 'revocacion_familia' })
      .eq('usuario_id', conRol.id)
    expect(errBaja).toBeNull()
    const deBaja = await serviceClient.from('platform_admins').insert({ usuario_id: conRol.id })
    expect(deBaja.error).toBeNull()
    expect(await esSuper(conRol.id)).toBe(true)

    // Ya superusuario, su rol retirado no vuelve a la vida.
    const reactiva = await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: null, deleted_reason: null })
      .eq('usuario_id', conRol.id)
    expect(reactiva.error?.code).toBe('23514')
    expect(reactiva.error?.hint).toBe('superusuario_con_rol')
    expect(await rolesVivos(conRol.id)).toBe(0)
  })
})
