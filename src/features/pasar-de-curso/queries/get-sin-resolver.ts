import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

export async function getSinResolver(cursoDestinoId: string): Promise<Set<string>> {
  const supabase = await createClient()
  return getSinResolverCore(supabase, cursoDestinoId)
}

/**
 * Los niños sin destino del pase de curso, según LA regla (`privado.ninos_sin_resolver`, la misma que
 * comprueba `cerrar_curso` antes de cerrar: censo C, 2026-11-28, «una sola definición de resuelto»).
 * Llega en un solo valor (`total` y `ninos`), así que el límite de filas de la API no lo corta. Un
 * fallo, o un valor que no cuadra consigo mismo, lanza `LecturaFallida`: nunca «nadie sin destino».
 */
export async function getSinResolverCore(
  supabase: SupabaseClient<Database>,
  cursoDestinoId: string
): Promise<Set<string>> {
  const { data, error } = await supabase.rpc('ninos_sin_resolver_rollover', {
    p_curso_destino_id: cursoDestinoId,
  })
  if (error) throw new LecturaFallida('getSinResolver', error)
  const v = data as { total?: unknown; ninos?: unknown } | null
  const ninos = Array.isArray(v?.ninos)
    ? v.ninos.filter((x): x is string => typeof x === 'string')
    : null
  if (
    !ninos ||
    typeof v?.total !== 'number' ||
    v.total !== ninos.length ||
    ninos.length !== (v.ninos as unknown[]).length
  )
    throw new LecturaFallida('getSinResolver: respuesta sin la forma esperada', null)
  return new Set(ninos)
}
