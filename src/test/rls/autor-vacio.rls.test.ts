import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'

import {
  asignarProfeAula,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * Lo que la BASE deja pasar cuando una acción escribe con el autor a NULL (2026-12-17, los 168 getUser). Con
 * Auth caído, `getUser` da `user: null` SIN borrar la sesión, y seis acciones hacían `userId ?? null` y
 * escribían igual: PostgREST acepta el token de la persona y ninguna política mira la columna del autor.
 *
 * Dos, con nombre propio (decisión del usuario del 2026-12-17):
 *  - `batch-upsert-asistencias` / `upsert-asistencia`: el upsert por (niño, fecha) con `registrada_por: null`
 *    sobre una asistencia que YA tenía autor la deja a NULL: borra un dato que estaba.
 *  - `crear-ausencia`: la ausencia entra con `reportada_por: null` y su propia autora (la profe) ya no puede
 *    cancelarla: la política de UPDATE le exige `reportada_por = auth.uid()`.
 *
 * Las llamadas son las MISMAS que hacen las acciones (mismo upsert, mismo insert, mismo update de cancelar),
 * con el cliente de la profe. Lo que cierra el defecto está en las acciones (se paran antes de escribir si
 * Auth no contesta); esto mide por qué hace falta: la base no lo para. Sujetos sintéticos.
 */
describe('RLS — escribir con el autor a NULL', () => {
  let centro: { id: string }
  let curso: { id: string }
  let aula: { id: string }
  let nino: { id: string }
  let profe: TestUser
  const asistencias: string[] = []
  const ausencias: string[] = []
  const hoy = hoyMadrid()

  beforeAll(async () => {
    centro = await createTestCentro('Centro Autor Vacio')
    curso = await createTestCurso(centro.id)
    aula = await createTestAula(centro.id, curso.id, 'Aula Autor Vacio')
    nino = await createTestNino(centro.id, 'Niño Autor Vacio')
    await matricular(nino.id, aula.id, curso.id)
    profe = await createTestUser({ nombre: 'Profe Autor Vacio' })
    await asignarRol(profe.id, centro.id, 'profe')
    await asignarProfeAula(profe.id, aula.id)
  }, 120_000)

  afterAll(async () => {
    if (asistencias.length) await serviceClient.from('asistencias').delete().in('id', asistencias)
    if (ausencias.length) await serviceClient.from('ausencias').delete().in('id', ausencias)
    await serviceClient.from('profes_aulas').delete().eq('profe_id', profe.id)
    await serviceClient.from('roles_usuario').delete().eq('usuario_id', profe.id)
    await deleteTestUser(profe.id)
    await serviceClient.from('matriculas').delete().eq('nino_id', nino.id)
    await serviceClient.from('ninos').delete().eq('id', nino.id)
    await serviceClient.from('aulas').delete().eq('id', aula.id)
    await serviceClient.from('cursos_academicos').delete().eq('id', curso.id)
    await deleteTestCentro(centro.id)
  }, 90_000)

  it('asistencias: el upsert con registrada_por null BORRA el autor que ya estaba', async () => {
    const c = await clientFor(profe)
    const fila = (registrada_por: string | null) => ({
      nino_id: nino.id,
      fecha: hoy,
      estado: 'presente' as const,
      hora_llegada: '09:00',
      observaciones: null,
      registrada_por,
    })
    // 1. La profe pasa lista con Auth contestando (como `batchUpsertAsistencias`).
    const r1 = await c
      .from('asistencias')
      .upsert([fila(profe.id)], { onConflict: 'nino_id,fecha' })
      .select('id')
    expect(r1.error).toBeNull()
    expect(r1.data).toHaveLength(1)
    asistencias.push(r1.data![0]!.id)
    const antes = await serviceClient
      .from('asistencias')
      .select('registrada_por')
      .eq('id', r1.data![0]!.id)
      .single()
    // Premisa: la fila tiene autor (si esto fallara, lo de abajo no mediría nada).
    expect(antes.data?.registrada_por).toBe(profe.id)

    // 2. La misma profe vuelve a guardar con Auth caído: `userId ?? null`.
    const r2 = await c
      .from('asistencias')
      .upsert([fila(null)], { onConflict: 'nino_id,fecha' })
      .select('id')
    expect(r2.error).toBeNull()
    expect(r2.data).toHaveLength(1)
    const despues = await serviceClient
      .from('asistencias')
      .select('registrada_por')
      .eq('id', r1.data![0]!.id)
      .single()
    expect(despues.error).toBeNull()
    expect(despues.data?.registrada_por).toBeNull()
  })

  it('ausencias: entra con reportada_por null y su autora ya NO puede cancelarla (contraste: con autor, sí)', async () => {
    const c = await clientFor(profe)
    const insertar = (reportada_por: string | null, descripcion: string) =>
      c
        .from('ausencias')
        .insert({
          nino_id: nino.id,
          fecha_inicio: hoy,
          fecha_fin: hoy,
          motivo: 'enfermedad',
          descripcion,
          reportada_por,
        })
        .select('id')
        .single()
    // El UPDATE de `cancelarAusencia`, con el cliente de la profe.
    const cancelar = (id: string, descripcion: string) =>
      c
        .from('ausencias')
        .update({ descripcion: `[cancelada] ${descripcion}` })
        .eq('id', id)
        .select('id')

    // Contraste primero: con autor, la profe la cancela (si esto fallara, el «no puede» de abajo no mediría nada).
    const conAutor = await insertar(profe.id, 'con autor')
    expect(conAutor.error).toBeNull()
    ausencias.push(conAutor.data!.id)
    const okCancelar = await cancelar(conAutor.data!.id, 'con autor')
    expect(okCancelar.error).toBeNull()
    expect(okCancelar.data).toHaveLength(1)

    // Como `crearAusencia` con Auth caído: la base la deja entrar.
    const sinAutor = await insertar(null, 'sin autor')
    expect(sinAutor.error).toBeNull()
    ausencias.push(sinAutor.data!.id)

    // Y su autora ya no puede cancelarla: 0 filas, la descripción igual.
    const noCancela = await cancelar(sinAutor.data!.id, 'sin autor')
    expect(noCancela.error).toBeNull()
    expect(noCancela.data).toEqual([])
    const fila = await serviceClient
      .from('ausencias')
      .select('descripcion, reportada_por')
      .eq('id', sinAutor.data!.id)
      .single()
    expect(fila.data).toEqual({ descripcion: 'sin autor', reportada_por: null })
  })
})
