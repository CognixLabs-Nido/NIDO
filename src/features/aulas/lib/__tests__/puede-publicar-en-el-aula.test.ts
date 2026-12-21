import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

import { esTutorLegalDe } from '@/features/ninos/lib/es-tutor-legal'
import { esLecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

import { puedePublicarEnElAula } from '../tarjetas-del-aula'

/**
 * Las dos decisiones que preguntan a la base en vez de repetir la regla (decisión del 2026-12-21): publicar en Fotos
 * (`es_redactor_de_aula`) y ser tutor legal del niño (`es_tutor_legal_de`). Lo que se mide: qué se pregunta, que la
 * respuesta de la base es la respuesta, y que una pregunta que falla lanza en vez de decir «no».
 */
function baseQueContesta(respuesta: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(respuesta)
  return { rpc, supabase: { rpc } as unknown as SupabaseClient<Database> }
}

describe('publicar en Fotos del aula', () => {
  it('Dirección publica sin preguntar', async () => {
    const { rpc, supabase } = baseQueContesta({ data: false, error: null })
    expect(await puedePublicarEnElAula(supabase, 'admin', 'A')).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('la profesora, lo que diga la base de ESE aula', async () => {
    const si = baseQueContesta({ data: true, error: null })
    expect(await puedePublicarEnElAula(si.supabase, 'profe', 'A')).toBe(true)
    expect(si.rpc).toHaveBeenCalledWith('es_redactor_de_aula', { p_aula_id: 'A' })
    const no = baseQueContesta({ data: false, error: null })
    expect(await puedePublicarEnElAula(no.supabase, 'profe', 'A')).toBe(false)
  })

  it('si la pregunta falla, lanza LecturaFallida: no es «no puede»', async () => {
    const { supabase } = baseQueContesta({ data: null, error: { message: 'caída' } })
    const e = await puedePublicarEnElAula(supabase, 'profe', 'A').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
  })
})

describe('tutor legal del niño, en la ficha del hijo', () => {
  it('lo que diga la base de ESE niño', async () => {
    const si = baseQueContesta({ data: true, error: null })
    expect(await esTutorLegalDe(si.supabase, 'N')).toBe(true)
    expect(si.rpc).toHaveBeenCalledWith('es_tutor_legal_de', { p_nino_id: 'N' })
    const no = baseQueContesta({ data: false, error: null })
    expect(await esTutorLegalDe(no.supabase, 'N')).toBe(false)
  })

  it('si la pregunta falla, lanza LecturaFallida: no es «no es tutor legal»', async () => {
    const { supabase } = baseQueContesta({ data: null, error: { message: 'caída' } })
    const e = await esTutorLegalDe(supabase, 'N').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
  })
})
