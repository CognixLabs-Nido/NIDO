import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

import type { Database } from '@/types/db'

import { crearVinculoProfeAula } from '../vincular-profe-aula'

/**
 * Tests del auto-vínculo profe↔aula (F11-C-2). Cubre el INSERT que ejecuta el
 * camino de accept de cuenta nueva (y, vía el mismo helper, el de B8): que persiste
 * el `tipo_personal_aula` correcto y el profe/aula correctos (aislamiento), y que
 * captura el 23505 de coordinadora como mensaje amable. Cliente Supabase falso con
 * cola de respuestas; `calls` registra el patch del insert.
 */

const PROFE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const AULA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'

interface Resp {
  data: unknown
  error: unknown
}

function makeFake(responses: Resp[], cursoActivo: Resp = { data: 'curso-1', error: null }) {
  const calls: { table: string; op: 'insert' | 'update'; patch: unknown }[] = []
  let i = 0
  const next = (): Resp => responses[i++] ?? { data: null, error: null }

  function builder(table: string) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {}
    b.select = () => b
    b.eq = () => b
    b.is = () => b
    b.limit = () => b
    b.single = () => b
    b.maybeSingle = () => b
    b.insert = (patch: unknown) => {
      calls.push({ table, op: 'insert', patch })
      return b
    }
    b.update = (patch: unknown) => {
      calls.push({ table, op: 'update', patch })
      return b
    }
    b.then = (resolve: (v: Resp) => unknown) => {
      // F11-H: la lookup de `aulas` (centro_id para resolver el curso activo) no
      // consume la cola — esa cola es para el INSERT en profes_aulas.
      if (table === 'aulas') return resolve({ data: { centro_id: 'centro-1' }, error: null })
      return resolve(next())
    }
    return b
  }

  const fake = {
    from: (table: string) => builder(table),
    // F11-H: curso activo del centro del aula (siempre presente en estos tests).
    rpc: (_fn: string, _args: unknown) => Promise.resolve(cursoActivo),
  } as unknown as SupabaseClient<Database>
  return { fake, calls }
}

describe('crearVinculoProfeAula', () => {
  it('inserta en profes_aulas con el profe, aula y tipo correctos', async () => {
    const { fake, calls } = makeFake([{ data: null, error: null }])
    const r = await crearVinculoProfeAula(fake, {
      profeId: PROFE,
      aulaId: AULA,
      tipoPersonalAula: 'coordinadora',
    })
    expect(r.error).toBeNull()
    expect(calls[0]?.table).toBe('profes_aulas')
    expect(calls[0]?.patch).toMatchObject({
      profe_id: PROFE,
      aula_id: AULA,
      tipo_personal_aula: 'coordinadora',
    })
  })

  // 2026-12-03 (la forma (d)): sin tipo en la invitación ya no se inventa «profesora»; no se crea el vínculo y
  // se dice. Antes: `?? 'profesora'`.
  it('tipo NULL: no inventa el rol, no inserta nada y lo dice (sin_tipo_personal)', async () => {
    const { fake, calls } = makeFake([{ data: null, error: null }])
    const r = await crearVinculoProfeAula(fake, {
      profeId: PROFE,
      aulaId: AULA,
      tipoPersonalAula: null,
    })
    expect(r.error).toBe('auth.invitation.errors.sin_tipo_personal')
    expect(calls.filter((c) => c.table === 'profes_aulas')).toEqual([])
  })

  it('control: con tipo, inserta ese rol y la fecha de hoy (el vínculo empieza al aceptar)', async () => {
    const { fake, calls } = makeFake([{ data: null, error: null }])
    const r = await crearVinculoProfeAula(fake, {
      profeId: PROFE,
      aulaId: AULA,
      tipoPersonalAula: 'profesora',
    })
    expect(r.error).toBeNull()
    expect(calls[0]?.patch).toMatchObject({
      tipo_personal_aula: 'profesora',
      fecha_inicio: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    })
  })

  it('23505 de coordinadora → mensaje amable (decisión E)', async () => {
    const { fake } = makeFake([{ data: null, error: { code: '23505', message: 'dup' } }])
    const r = await crearVinculoProfeAula(fake, {
      profeId: PROFE,
      aulaId: AULA,
      tipoPersonalAula: 'coordinadora',
    })
    expect(r.error).toBe('auth.invitation.errors.coordinadora_ocupada')
  })

  it('error genérico de inserción → profe_aula_failed', async () => {
    const { fake } = makeFake([{ data: null, error: { code: '23503', message: 'fk' } }])
    const r = await crearVinculoProfeAula(fake, {
      profeId: PROFE,
      aulaId: AULA,
      tipoPersonalAula: 'profesora',
    })
    expect(r.error).toBe('auth.invitation.errors.profe_aula_failed')
  })

  // Censo C (2026-11-25, «¿este arreglo convierte en fallo algo que hoy funciona?»): el codemod hizo
  // LANZAR esta lectura, y en `acceptInvitationCore` eso se saltaba el rollback de la cuenta recién
  // creada. El helper contesta sus errores en `{ error }`: la lectura fallida va por ahí, y el llamador
  // deshace la cuenta como con cualquier otro error. Antes decía «sin curso activo», que era falso.
  it('la lectura del curso activo falla: { error: lectura_fallida }, sin lanzar y sin insertar', async () => {
    const { fake, calls } = makeFake([], { data: null, error: { message: 'timeout' } })
    const r = await crearVinculoProfeAula(fake, {
      profeId: PROFE,
      aulaId: AULA,
      tipoPersonalAula: 'profesora',
    })
    expect(r).toEqual({ error: 'common.lectura_fallida' })
    expect(calls).toEqual([])
  })
})
