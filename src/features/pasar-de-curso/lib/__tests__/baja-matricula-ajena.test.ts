import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { darDeBajaMatriculaAjenaCore } from '../baja-matricula-ajena'

vi.mock('@/shared/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }))

/**
 * La baja de la matrícula de un niño que ya no es del centro la decide la base
 * (`dar_de_baja_matricula_ajena`); la app traduce sus respuestas y no da nada por hecho sin ella.
 */
const MATRICULA = '33333333-3333-4333-8333-333333333333'

function cliente(error: unknown) {
  const rpc = vi.fn(async () => ({ data: error ? null : { matricula_id: MATRICULA }, error }))
  return { c: { rpc } as unknown as SupabaseClient<Database>, rpc }
}

describe('darDeBajaMatriculaAjenaCore', () => {
  it('llama a la función con la matrícula y, sin error, ok', async () => {
    const { c, rpc } = cliente(null)
    expect(await darDeBajaMatriculaAjenaCore(c, MATRICULA)).toEqual({
      success: true,
      data: undefined,
    })
    expect(rpc).toHaveBeenCalledWith('dar_de_baja_matricula_ajena', { p_matricula_id: MATRICULA })
  })

  it.each([
    [{ code: '42501', message: 'no autorizado' }, 'rollover.errors.baja_ajena_no_autorizado'],
    [{ code: 'P0001', hint: 'no_es_ajena', message: 'x' }, 'rollover.errors.matricula_no_ajena'],
    [{ code: 'P0001', hint: 'otra', message: 'x' }, 'rollover.errors.baja_ajena_fallo'],
    [{ code: '57014', message: 'timeout' }, 'rollover.errors.baja_ajena_fallo'],
  ])('%o → %s', async (error, clave) => {
    const { c } = cliente(error)
    expect(await darDeBajaMatriculaAjenaCore(c, MATRICULA)).toEqual({
      success: false,
      error: clave,
    })
  })
})
