import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { asignarAulaPropuestaCore } from '@/features/pasar-de-curso/lib/mutaciones-rollover'

import {
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * El primer «Activar» de un centro (decisión del 2026-12-17): es el único camino que deja un curso activo sin
 * `cerrar_curso`, y no pasa a activas las matrículas pendientes. Se mide si a ese primer «Activar» puede llegar una
 * pendiente, y por dónde. PA1: el centro que crea la plataforma (el camino de un centro nuevo) nace con su curso
 * activo. PA2: en un centro sin curso activo, el alta no pone niños. PA3: la sesión de su admin sí, por la API, y
 * qué hace «Activar» con la pendiente de ese niño.
 */
const sufijo = () => Math.random().toString(36).slice(2, 8)

describe('El primer «Activar» de un centro', () => {
  const usuarios: TestUser[] = []
  const centros: string[] = []
  let su: TestUser
  let ad: TestUser
  let z: { id: string }
  let c1: { id: string }
  let a1: { id: string }

  beforeAll(async () => {
    su = await createTestUser({ nombre: 'Superusuario Primer Activar' })
    ad = await createTestUser({ nombre: 'Admin Primer Activar' })
    usuarios.push(su, ad)
    const { error } = await serviceClient.from('platform_admins').insert({ usuario_id: su.id })
    if (error) throw new Error(`sembrar superusuario: ${error.message}`)
    z = await createTestCentro(`Centro Sin Curso Activo ${sufijo()}`)
    centros.push(z.id)
    c1 = await createTestCurso(z.id, 'planificado')
    a1 = await createTestAula(z.id, c1.id, 'Aula Primer Activar')
    await asignarRol(ad.id, z.id, 'admin')
  })

  afterAll(async () => {
    for (const c of centros) await deleteTestCentro(c)
    for (const u of usuarios) await deleteTestUser(u.id)
  })

  async function ninosDeZ() {
    const { count, error } = await serviceClient
      .from('ninos')
      .select('id', { count: 'exact', head: true })
      .eq('centro_id', z.id)
    if (error) throw new Error(error.message)
    return count
  }

  it('PA1: el centro que crea la plataforma nace con su curso activo, sin pasar por «Activar»', async () => {
    const cSu = await clientFor(su)
    expect((await cSu.rpc('is_superadmin')).data).toBe(true)
    const r = await cSu
      .rpc('platform_crear_centro', {
        p_nombre: `Centro Plataforma Primer Activar ${sufijo()}`,
        p_direccion: 'Calle Demo 1',
        p_telefono: '600000000',
        p_email_contacto: 'contacto@example.test',
        p_idioma: 'es',
        p_curso_nombre: '2026-27',
        p_curso_inicio: '2026-09-01',
        p_curso_fin: '2027-07-31',
        p_email_admin: `admin.${sufijo()}@example.test`,
      })
      .single()
    expect(r.error).toBeNull()
    const centroId = (r.data as { centro_id: string }).centro_id
    centros.push(centroId)
    const cursos = await serviceClient
      .from('cursos_academicos')
      .select('id, estado')
      .eq('centro_id', centroId)
    expect(cursos.data?.map((c) => c.estado)).toEqual(['activo'])
    const activo = await serviceClient.rpc('curso_activo_de_centro', { p_centro_id: centroId })
    expect(activo.data).toBe(cursos.data?.[0]?.id)
  })

  it('PA2: en un centro sin curso activo, el alta no pone niños', async () => {
    const cAd = await clientFor(ad)
    // Premisa: Z no tiene curso activo, y AD es su Dirección (lee sus cursos).
    expect(
      (await serviceClient.rpc('curso_activo_de_centro', { p_centro_id: z.id })).data
    ).toBeNull()
    const leidos = await cAd.from('cursos_academicos').select('id').eq('centro_id', z.id)
    expect(leidos.data?.map((c) => c.id)).toEqual([c1.id])
    expect(await ninosDeZ()).toBe(0)

    const alta = await cAd.rpc('crear_o_anadir_a_familia', {
      p_nombre_nino: 'Nino Primer Activar',
      p_primer_apellido_nino: 'Demo',
      p_segundo_apellido_nino: '',
      p_fecha_nacimiento: '2024-03-15',
      p_centro_id: z.id,
      p_aula_id: a1.id,
      p_tutor_email: `tutor.${sufijo()}@example.test`,
      p_tutor_nombre_completo: 'Tutora Demo',
      p_parentesco: '',
      p_descripcion_parentesco: '',
      p_usuario_id: null as unknown as string,
      p_permisos: {},
    })
    expect({ alta: alta.error?.code ?? 'PASA', ninos: await ninosDeZ() }).toEqual({
      alta: 'P0002',
      ninos: 0,
    })
  })

  it('PA3: por la API, su admin pone un niño, lo propone a C1 y «Activar» deja la pendiente sin activar', async () => {
    const cAd = await clientFor(ad)
    expect(
      (await serviceClient.rpc('curso_activo_de_centro', { p_centro_id: z.id })).data
    ).toBeNull()
    const familia = await cAd
      .from('familias')
      .insert({ centro_id: z.id, etiqueta: 'Familia Primer Activar' })
      .select('id')
      .single()
    expect(familia.error).toBeNull()
    const nino = await cAd
      .from('ninos')
      .insert({
        centro_id: z.id,
        familia_id: familia.data!.id,
        nombre: 'Nino Directo',
        primer_apellido: 'Demo',
        fecha_nacimiento: '2024-03-15',
        requiere_ambos_firmantes: false,
      })
      .select('id')
      .single()
    expect(nino.error?.code ?? 'PASA').toBe('PASA')
    const asignada = await asignarAulaPropuestaCore(cAd, c1.id, nino.data!.id, a1.id)
    expect(asignada.success).toBe(true)
    const activar = await cAd
      .from('cursos_academicos')
      .update({ estado: 'activo' })
      .eq('id', c1.id)
      .select('id')
    const m = await serviceClient.from('matriculas').select('estado').eq('nino_id', nino.data!.id)
    expect({
      activar: activar.error?.code ?? `PASA ${activar.data?.length}`,
      matriculas: m.data?.map((r) => r.estado),
    }).toEqual({ activar: 'PASA 1', matriculas: ['pendiente'] })
  })
})
