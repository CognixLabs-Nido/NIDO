import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestFamilia,
  deleteTestCentro,
  serviceClient,
  FECHA_INCORPORACION_DE_TEST,
} from './setup'

/**
 * F11 · Alta tutor-driven · Pieza 2b — esqueleto + matrícula pendiente + activación.
 *
 * Migración 20260616160000_phase11_alta_p2b_ninos_nullable (apellidos/fecha_nacimiento
 * pasan a NULL). Verifica los contratos de datos de la pieza:
 *   1. Se puede insertar un ESQUELETO de niño con apellidos/fecha_nacimiento NULL.
 *   2. La matrícula del esqueleto nace 'pendiente' (fecha_baja NULL).
 *   3. "Activar matrícula" = UPDATE estado pendiente→activa (lo que la pieza 2a deja
 *      entrar en operativas).
 *
 * La orquestación de alta (`activarMatricula` y el alta por invitación) usa createClient/
 * next/headers → no invocable en vitest; se verifica en preview. El dedupe nino_id-aware
 * tiene su propio test unit con mocks (`send-invitation.dedupe.test.ts`).
 */

describe('Alta P2b — esqueleto (DB)', () => {
  let centro: { id: string }
  let curso: { id: string }
  let aula: { id: string; curso_academico_id: string }
  let familiaId: string

  beforeAll(async () => {
    centro = await createTestCentro('Centro Alta P2b')
    curso = await createTestCurso(centro.id)
    aula = await createTestAula(centro.id, curso.id)
    // familia_id es NOT NULL (F-2b-3): el esqueleto necesita familia. Se crea explícita
    // (no vía createTestNino, que setearía apellidos/fecha_nacimiento y rompería el test).
    familiaId = await createTestFamilia(centro.id)
  })

  afterAll(async () => {
    await deleteTestCentro(centro.id)
  })

  it('inserta un esqueleto de niño con apellidos/fecha_nacimiento NULL', async () => {
    const { data: nino, error } = await serviceClient
      .from('ninos')
      .insert({
        requiere_ambos_firmantes: false,
        centro_id: centro.id,
        familia_id: familiaId,
        nombre: 'Esqueleto Demo',
      })
      .select('id, nombre, apellidos, fecha_nacimiento')
      .single()
    expect(error).toBeNull()
    expect(nino?.apellidos).toBeNull()
    expect(nino?.fecha_nacimiento).toBeNull()

    if (nino) {
      await serviceClient.from('ninos').delete().eq('id', nino.id)
    }
  })

  it('matrícula del esqueleto nace pendiente y se activa con UPDATE estado', async () => {
    const { data: nino } = await serviceClient
      .from('ninos')
      .insert({
        requiere_ambos_firmantes: false,
        centro_id: centro.id,
        familia_id: familiaId,
        nombre: 'Esqueleto Activar',
      })
      .select('id')
      .single()
    expect(nino).not.toBeNull()
    const ninoId = nino!.id

    const hoy = '2026-09-01'
    const { data: mat, error: matErr } = await serviceClient
      .from('matriculas')
      .insert({
        nino_id: ninoId,
        aula_id: aula.id,
        curso_academico_id: aula.curso_academico_id,
        fecha_alta: hoy,
        estado: 'pendiente',
      })
      .select('id, estado, fecha_baja')
      .single()
    expect(matErr).toBeNull()
    expect(mat?.estado).toBe('pendiente')
    expect(mat?.fecha_baja).toBeNull()

    // Fase 8a: activar exige la fecha de incorporación del niño (la pone Dirección al validar).
    const inc = await serviceClient
      .from('ninos')
      .update({ fecha_incorporacion: FECHA_INCORPORACION_DE_TEST })
      .eq('id', ninoId)
    expect(inc.error).toBeNull()
    // "Activar matrícula": pendiente → activa (idempotencia por .eq('estado','pendiente')).
    const { data: activada } = await serviceClient
      .from('matriculas')
      .update({ estado: 'activa' })
      .eq('id', mat!.id)
      .eq('estado', 'pendiente')
      .select('id, estado')
      .maybeSingle()
    expect(activada?.estado).toBe('activa')

    // Re-activar no encuentra fila pendiente (idempotente).
    const { data: reintento } = await serviceClient
      .from('matriculas')
      .update({ estado: 'activa' })
      .eq('id', mat!.id)
      .eq('estado', 'pendiente')
      .select('id')
      .maybeSingle()
    expect(reintento).toBeNull()

    await serviceClient.from('matriculas').delete().eq('id', mat!.id)
    await serviceClient.from('ninos').delete().eq('id', ninoId)
  })
})
