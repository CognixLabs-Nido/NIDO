import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

/**
 * Una matrícula del curso activo del centro cuyo niño ya es de otro centro. Bloquea el cierre como un
 * niño sin destino, pero Dirección no puede leer al niño: llega la matrícula, su aula y su fecha de alta,
 * sin el nombre ni el id del niño (`20270214120000`).
 */
export interface MatriculaAjena {
  matricula_id: string
  aula: string
  fecha_alta: string
}

export interface SinResolver {
  /** Los niños del centro sin destino (los que pinta la tabla de revisión). */
  ninos: Set<string>
  /** Las matrículas de niños que ya no son del centro: solo se pueden dar de baja. */
  ajenas: MatriculaAjena[]
}

export async function getSinResolver(cursoDestinoId: string): Promise<SinResolver> {
  const supabase = await createClient()
  return getSinResolverCore(supabase, cursoDestinoId)
}

function esAjena(x: unknown): x is MatriculaAjena {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  return (
    typeof o.matricula_id === 'string' &&
    typeof o.aula === 'string' &&
    typeof o.fecha_alta === 'string'
  )
}

/**
 * Lo que bloquea el cierre del pase de curso, según LA regla (`privado.ninos_sin_resolver`, la misma que
 * comprueba `cerrar_curso` antes de cerrar: censo C, 2026-11-28, «una sola definición de resuelto»).
 * Llega en un solo valor (`total`, `ninos` y `ajenas`), así que el límite de filas de la API no lo corta.
 * `total` cuenta los dos grupos: si no son `ninos` + `ajenas`, o algo no tiene la forma esperada, lanza
 * `LecturaFallida`. Nunca «nadie sin destino».
 */
export async function getSinResolverCore(
  supabase: SupabaseClient<Database>,
  cursoDestinoId: string
): Promise<SinResolver> {
  const { data, error } = await supabase.rpc('ninos_sin_resolver_rollover', {
    p_curso_destino_id: cursoDestinoId,
  })
  if (error) throw new LecturaFallida('getSinResolver', error)
  const v = data as { total?: unknown; ninos?: unknown; ajenas?: unknown } | null
  const ninos = Array.isArray(v?.ninos)
    ? v.ninos.filter((x): x is string => typeof x === 'string')
    : null
  const ajenas = Array.isArray(v?.ajenas) ? v.ajenas.filter(esAjena) : null
  if (
    !ninos ||
    !ajenas ||
    typeof v?.total !== 'number' ||
    ninos.length !== (v.ninos as unknown[]).length ||
    ajenas.length !== (v.ajenas as unknown[]).length ||
    v.total !== ninos.length + ajenas.length
  )
    throw new LecturaFallida('getSinResolver: respuesta sin la forma esperada', null)
  return { ninos: new Set(ninos), ajenas }
}
