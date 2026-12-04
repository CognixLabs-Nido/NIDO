import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { Database } from '@/types/db'

import {
  asignarRol,
  clientFor,
  createTestCentro,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * Los avisos de plataforma (`20270226120000`, decisión de Jose del 2026-12-03): lo que antes solo iba a Sentry y
 * solo puede resolver quien opera. Los escribe solo el servidor (`avisar_plataforma`), los lee y los cierra solo el
 * superusuario. Uno abierto por tipo y clave: si vuelve a pasar, suma.
 */
describe('avisos_plataforma', () => {
  let centro: TestCentro
  let admin: TestUser
  let superU: TestUser
  let cAdmin: SupabaseClient<Database>
  let cSuper: SupabaseClient<Database>
  // Una clave propia de esta ejecución: la tabla es de toda la plataforma.
  const clave = `test-${randomUUID()}`

  const filas = async () => {
    const { data, error } = await serviceClient
      .from('avisos_plataforma')
      .select('id, tipo, veces, detalle, resuelto_en, resuelto_por')
      .eq('clave', clave)
      .order('primero_en')
    expect(error).toBeNull()
    return data ?? []
  }

  beforeAll(async () => {
    centro = await createTestCentro('Centro Avisos')
    admin = await createTestUser({ nombre: 'Admin Avisos' })
    superU = await createTestUser({ nombre: 'Super Avisos' })
    await asignarRol(admin.id, centro.id, 'admin')
    const { error } = await serviceClient.from('platform_admins').insert({ usuario_id: superU.id })
    if (error) throw new Error(`sembrar superusuario: ${error.message}`)
    cAdmin = await clientFor(admin)
    cSuper = await clientFor(superU)
  })

  afterAll(async () => {
    await serviceClient.from('avisos_plataforma').delete().eq('clave', clave)
    await serviceClient.from('platform_admins').delete().eq('usuario_id', superU.id)
    await deleteTestCentro(centro.id)
    for (const u of [admin, superU]) await deleteTestUser(u.id)
  })

  it('premisa: uno es superusuario y el otro no', async () => {
    expect((await cSuper.rpc('is_superadmin')).data).toBe(true)
    expect((await cAdmin.rpc('is_superadmin')).data).toBe(false)
    expect(await filas()).toHaveLength(0)
  })

  it('con sesión nadie avisa, tampoco el superusuario: 42501 y sin fila', async () => {
    for (const c of [cAdmin, cSuper]) {
      const { error } = await c.rpc('avisar_plataforma', {
        p_tipo: 'export_sin_registrar',
        p_clave: clave,
        p_detalle: 'desde una sesión',
      })
      expect(error?.code).toBe('42501')
    }
    expect(await filas()).toHaveLength(0)
  })

  it('el servidor avisa; la segunda vez, suma en la misma fila', async () => {
    for (const detalle of ['primera', 'segunda']) {
      const { error } = await serviceClient.rpc('avisar_plataforma', {
        p_tipo: 'export_sin_registrar',
        p_clave: clave,
        p_detalle: detalle,
      })
      expect(error).toBeNull()
    }
    const f = await filas()
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ tipo: 'export_sin_registrar', veces: 2, detalle: 'segunda' })
  })

  it('un tipo que no está en la lista: 23514', async () => {
    const { error } = await serviceClient.rpc('avisar_plataforma', {
      p_tipo: 'otra_cosa',
      p_clave: clave,
      p_detalle: 'x',
    })
    expect(error?.code).toBe('23514')
  })

  it('lo lee el superusuario; la admin de un centro, nada', async () => {
    const sup = await cSuper.from('avisos_plataforma').select('id').eq('clave', clave)
    expect(sup.error).toBeNull()
    expect(sup.data).toHaveLength(1)
    const adm = await cAdmin.from('avisos_plataforma').select('id').eq('clave', clave)
    expect(adm.error).toBeNull()
    expect(adm.data).toHaveLength(0)
  })

  it('con sesión no se escribe la tabla a pelo, tampoco el superusuario', async () => {
    const [f] = await filas()
    for (const c of [cAdmin, cSuper]) {
      const ins = await c.from('avisos_plataforma').insert({
        tipo: 'export_sin_registrar',
        clave: `${clave}-x`,
        detalle: 'x',
        veces: 1,
        primero_en: new Date().toISOString(),
        ultimo_en: new Date().toISOString(),
      })
      expect(ins.error?.code).toBe('42501')
      const upd = await c
        .from('avisos_plataforma')
        .update({ resuelto_en: new Date().toISOString() })
        .eq('id', f!.id)
      expect(upd.error?.code).toBe('42501')
    }
    expect((await filas())[0]!.resuelto_en).toBeNull()
  })

  it('resolver: la admin no (42501); el superusuario sí, una vez; después, uno nuevo abre otra fila', async () => {
    const [f] = await filas()
    const adm = await cAdmin.rpc('resolver_aviso_plataforma', { p_id: f!.id })
    expect(adm.error?.code).toBe('42501')
    expect((await filas())[0]!.resuelto_en).toBeNull()

    const r1 = await cSuper.rpc('resolver_aviso_plataforma', { p_id: f!.id })
    expect(r1.error).toBeNull()
    expect(r1.data).toBe(true)
    const r2 = await cSuper.rpc('resolver_aviso_plataforma', { p_id: f!.id })
    expect(r2.data).toBe(false)
    const tras = await filas()
    expect(tras[0]).toMatchObject({ resuelto_por: superU.id })
    expect(tras[0]!.resuelto_en).not.toBeNull()

    const { error } = await serviceClient.rpc('avisar_plataforma', {
      p_tipo: 'export_sin_registrar',
      p_clave: clave,
      p_detalle: 'otra vez',
    })
    expect(error).toBeNull()
    const despues = await filas()
    expect(despues).toHaveLength(2)
    expect(despues[1]).toMatchObject({ veces: 1, resuelto_en: null })
  })
})
