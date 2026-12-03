import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { Database } from '@/types/db'

import {
  asignarProfeAula,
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
  matricular,
  type TestCentro,
  type TestNino,
  type TestUser,
} from './setup'

type Args = Database['public']['Functions']['set_info_medica_emergencia_cifrada']['Args']

/**
 * `get_info_medica_emergencia` con sus códigos (`20270226120000`, para el export del artículo 15): «No autorizado»
 * con 42501 y «Niño no encontrado» con P0002 (antes los dos P0001). El export distingue por el código «no puede
 * verla» (sale la nota) de «no se pudo leer» (el export para), no por el texto (`recolectar.ts`).
 */
describe('la ficha médica, con sus códigos', () => {
  let centro: TestCentro
  let nino: TestNino
  let admin: TestUser
  let profeOtraAula: TestUser
  let tutorSinPermiso: TestUser
  const s: Record<string, SupabaseClient<Database>> = {}

  beforeAll(async () => {
    centro = await createTestCentro('Centro Códigos Ficha')
    const curso = await createTestCurso(centro.id)
    const aula = await createTestAula(centro.id, curso.id, 'Aula Códigos')
    const otraAula = await createTestAula(centro.id, curso.id, 'Otra Aula Códigos')
    nino = await createTestNino(centro.id, 'Niño Demo Códigos')
    await matricular(nino.id, aula.id, curso.id)

    admin = await createTestUser({ nombre: 'Admin Códigos' })
    profeOtraAula = await createTestUser({ nombre: 'Profe Otra Aula Códigos' })
    tutorSinPermiso = await createTestUser({ nombre: 'Tutor Sin Permiso Códigos' })
    await asignarRol(admin.id, centro.id, 'admin')
    await asignarRol(profeOtraAula.id, centro.id, 'profe')
    await asignarProfeAula(profeOtraAula.id, otraAula.id, curso.id)
    await asignarRol(tutorSinPermiso.id, centro.id, 'tutor_legal')
    await crearVinculo(nino.id, tutorSinPermiso.id, 'tutor_legal_principal', {
      puede_ver_info_medica: false,
    })
    s.admin = await clientFor(admin)
    s.profe = await clientFor(profeOtraAula)
    s.tutor = await clientFor(tutorSinPermiso)

    const { error } = await s.admin.rpc('set_info_medica_emergencia_cifrada', {
      p_nino_id: nino.id,
      p_alergias_graves: 'Frutos secos',
      p_medicacion_habitual: null,
      p_notas_emergencia: null,
      p_alergias_leves: null,
      p_medico_familia: null,
      p_telefono_emergencia: null,
    } as unknown as Args)
    if (error) throw new Error(`ficha: ${error.message}`)
  }, 120_000)

  afterAll(async () => {
    await deleteTestCentro(centro.id)
    for (const u of [admin, profeOtraAula, tutorSinPermiso]) await deleteTestUser(u.id)
  }, 120_000)

  it('control positivo: Dirección la lee', async () => {
    const { data, error } = await s.admin.rpc('get_info_medica_emergencia', {
      p_nino_id: nino.id,
      p_origen: 'ficha',
    })
    expect(error).toBeNull()
    expect((data ?? []).length).toBe(1)
  })

  it('quien no puede verla recibe 42501 «No autorizado»: el tutor sin permiso y la profe de otra aula', async () => {
    // Premisa: los dos ven al niño por otra vía (son quien la regla excluye de la FICHA, no del niño).
    const { data: esTutor } = await s.tutor.rpc('es_tutor_de', { p_nino_id: nino.id })
    expect(esTutor, 'premisa: el tutor es tutor del niño').toBe(true)
    const { data: esProfe } = await s.profe.rpc('es_profe_de_nino', { p_nino_id: nino.id })
    expect(esProfe, 'premisa: la profe no es de su aula').toBe(false)

    for (const cli of [s.tutor, s.profe]) {
      const { error } = await cli.rpc('get_info_medica_emergencia', {
        p_nino_id: nino.id,
        p_origen: 'export',
      })
      expect(error?.code).toBe('42501')
      expect(error?.message).toBe('No autorizado')
    }
  })

  it('un niño que no existe: P0002', async () => {
    const { error } = await s.admin.rpc('get_info_medica_emergencia', {
      p_nino_id: randomUUID(),
      p_origen: 'ficha',
    })
    expect(error?.code).toBe('P0002')
    expect(error?.message).toMatch(/^Niño no encontrado/)
  })
})
