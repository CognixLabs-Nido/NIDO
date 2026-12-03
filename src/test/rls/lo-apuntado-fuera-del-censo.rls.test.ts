import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestAula,
  type TestCentro,
  type TestCurso,
  type TestNino,
  type TestUser,
} from './setup'

/**
 * Lo apuntado fuera del censo C, cerrado (`20270227120000`, decisión del responsable del 2026-12-03). Quien escribe
 * dice el valor: sin él, la fila no entra (23502), en vez de guardar uno que nadie eligió. Cada caso, con su control
 * positivo (el mismo escritor, mandando la columna, entra). El origen de las líneas lo miden
 * `f43-motor-recibos-familia` (el motor y el esporádico) e `historial-recibos-familia` (el re-giro).
 */
let centro: TestCentro
let curso: TestCurso
let aula: TestAula
let nino: TestNino
/** El del control de la matrícula: si el caso «sin estado» llegara a entrar, su matrícula activa no lo tumba. */
let ninoControl: TestNino
let firmante: TestUser
const cuentas: string[] = []
const clave = `apuntado-${randomUUID()}`

beforeAll(async () => {
  centro = await createTestCentro('Centro Lo Apuntado')
  curso = await createTestCurso(centro.id)
  aula = await createTestAula(centro.id, curso.id)
  nino = await createTestNino(centro.id)
  ninoControl = await createTestNino(centro.id)
  firmante = await createTestUser({ nombre: 'Firmante Apuntado' })
}, 90_000)

afterAll(async () => {
  await serviceClient.from('avisos_plataforma').delete().eq('clave', clave)
  await serviceClient.from('acuses_alta').delete().eq('nino_id', nino.id)
  await serviceClient.from('matriculas').delete().in('nino_id', [nino.id, ninoControl.id])
  await deleteTestCentro(centro.id)
  for (const id of [firmante.id, ...cuentas]) await deleteTestUser(id)
})

describe('la matrícula dice su estado', () => {
  it('sin estado no entra (23502): ya no nace «activa», la que se cobra', async () => {
    const { error } = await serviceClient
      .from('matriculas')
      // @ts-expect-error -- lo que se mide es justo la fila sin estado
      .insert({ nino_id: nino.id, aula_id: aula.id, curso_academico_id: curso.id })
    expect(error?.code).toBe('23502')
    expect(error?.message).toContain('estado')
  })

  it('con su estado, entra (control)', async () => {
    const { error } = await serviceClient.from('matriculas').insert({
      estado: 'pendiente',
      nino_id: ninoControl.id,
      aula_id: aula.id,
      curso_academico_id: curso.id,
    })
    expect(error).toBeNull()
  })
})

describe('el acuse del alta dice su método', () => {
  const fila = { nino_id: '', centro_id: '', tipo: 'normas' as const, firmante_id: '' }
  beforeAll(() =>
    Object.assign(fila, { nino_id: nino.id, centro_id: centro.id, firmante_id: firmante.id })
  )

  it('sin método no entra (23502)', async () => {
    // @ts-expect-error -- lo que se mide es justo la fila sin método
    const { error } = await serviceClient.from('acuses_alta').insert({ ...fila })
    expect(error?.code).toBe('23502')
    expect(error?.message).toContain('metodo')
  })

  it('con su método, entra (control)', async () => {
    const { error } = await serviceClient
      .from('acuses_alta')
      .insert({ ...fila, metodo: 'checkbox' })
    expect(error).toBeNull()
  })
})

describe('la cuenta nace con su idioma', () => {
  async function existe(email: string): Promise<boolean> {
    const { data } = await serviceClient.auth.admin.listUsers({ perPage: 1000 })
    const u = data?.users.find((x) => x.email === email)
    if (u) cuentas.push(u.id)
    return u !== undefined
  }

  it('sin idioma en los metadatos, la cuenta no nace (antes, «es» que nadie eligió)', async () => {
    const email = `sin-idioma-${randomUUID().slice(0, 8)}@nido.test`
    const { data, error } = await serviceClient.auth.admin.createUser({
      email,
      password: `Pw-${randomUUID()}`,
      email_confirm: true,
      user_metadata: { nombre_completo: 'Sin Idioma' },
    })
    if (data.user) cuentas.push(data.user.id)
    expect(error, 'GoTrue contesta el error de la base').not.toBeNull()
    expect(await existe(email)).toBe(false)
  })

  it('con idioma, nace con el que se mandó (control)', async () => {
    const email = `con-idioma-${randomUUID().slice(0, 8)}@nido.test`
    const { data, error } = await serviceClient.auth.admin.createUser({
      email,
      password: `Pw-${randomUUID()}`,
      email_confirm: true,
      user_metadata: { nombre_completo: 'Con Idioma', idioma_preferido: 'va' },
    })
    expect(error).toBeNull()
    cuentas.push(data.user!.id)
    const { data: u } = await serviceClient
      .from('usuarios')
      .select('idioma_preferido')
      .eq('id', data.user!.id)
      .single()
    expect(u?.idioma_preferido).toBe('va')
  })
})

describe('el aviso de la cuenta de Auth perdida', () => {
  it('avisar_plataforma acepta cuenta_auth_sin_borrar y lo deja abierto', async () => {
    const { error } = await serviceClient.rpc('avisar_plataforma', {
      p_tipo: 'cuenta_auth_sin_borrar',
      p_clave: clave,
      p_detalle: 'borrar y anonimizar',
    })
    expect(error).toBeNull()
    const { data } = await serviceClient
      .from('avisos_plataforma')
      .select('tipo, veces, resuelto_en')
      .eq('clave', clave)
    expect(data).toEqual([{ tipo: 'cuenta_auth_sin_borrar', veces: 1, resuelto_en: null }])
  })

  it('un tipo que no está en la lista, no (control del CHECK)', async () => {
    const { error } = await serviceClient.rpc('avisar_plataforma', {
      p_tipo: 'otro_tipo',
      p_clave: clave,
      p_detalle: 'x',
    })
    expect(error?.code).toBe('23514')
  })
})
