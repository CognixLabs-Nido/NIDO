import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { getAulaNombresPorIds } from '@/features/aulas/queries/get-aula-nombres'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import type { Database } from '@/types/db'

import type { AulaDestinoRollover, NinoActivoRollover } from '../lib/proponer'
import type { EstadoRollover, PendienteDestino } from '../types'

export async function getEstadoRollover(cursoDestinoId: string): Promise<EstadoRollover | null> {
  const supabase = await createClient()
  return getEstadoRolloverCore(supabase, cursoDestinoId)
}

/**
 * El orden en que la directora ve a los niños activos (decisión del 2026-12-01): apellidos, nombre y, para
 * desempatar, el id. La función no ordena (el orden en que la base devuelve las filas depende del plan, y cambia con
 * las estadísticas); sin esto la lista cambiaría de orden de una recarga a otra.
 */
export function ordenDeLaPantalla(a: NinoActivoRollover, b: NinoActivoRollover): number {
  return (
    (a.apellidos ?? '').localeCompare(b.apellidos ?? '', 'es') ||
    a.nombre.localeCompare(b.nombre, 'es') ||
    (a.nino_id < b.nino_id ? -1 : a.nino_id > b.nino_id ? 1 : 0)
  )
}

/**
 * Núcleo testeable (cliente inyectable). `null`: el curso destino no existe. Una lectura que FALLA lanza
 * `LecturaFallida` (censo C, re-clasificación 168 y los F1/F2 de este fichero, 2026-11-26): antes el destino caído
 * era «Curso destino no encontrado», y las pendientes o los «Finaliza» caídos eran listas vacías con las que
 * `proponerMatriculas` y `confirmarRollover` decidían qué crear y si el curso estaba completo.
 */
export async function getEstadoRolloverCore(
  supabase: SupabaseClient<Database>,
  cursoDestinoId: string
): Promise<EstadoRollover | null> {
  // 1. Curso destino (debe existir; la UI solo lo lanza sobre planificados).
  const { data: destino, error: destErr } = await supabase
    .from('cursos_academicos')
    .select('id, nombre, estado, centro_id')
    .eq('id', cursoDestinoId)
    .is('deleted_at', null)
    .maybeSingle()
  if (destErr) throw new LecturaFallida('getEstadoRollover: curso destino', destErr)
  if (!destino) return null

  // 2. Curso origen = el ACTIVO del mismo centro (de donde salen los niños).
  const { data: origen, error: errOrigen } = await supabase
    .from('cursos_academicos')
    .select('id, nombre')
    .eq('centro_id', destino.centro_id)
    .eq('estado', 'activo')
    .is('deleted_at', null)
    .maybeSingle()
  if (errOrigen) throw new LecturaFallida('getEstadoRollover: curso origen', errOrigen)

  // 3. Aulas del curso destino (config copiada): tramo_edad + capacidad.
  const { data: aulasRaw, error: errAulas } = await supabase
    .from('aulas_curso')
    .select('aula_id, tramo_edad, capacidad, aula:aulas!inner(nombre, deleted_at)')
    .eq('curso_academico_id', cursoDestinoId)
  if (errAulas) throw new LecturaFallida('getEstadoRollover: aulas del destino', errAulas)

  const aulasDestino: AulaDestinoRollover[] = (
    (aulasRaw ?? []) as unknown as Array<{
      aula_id: string
      tramo_edad: number[]
      capacidad: number
      aula: { nombre: string; deleted_at: string | null } | null
    }>
  )
    .filter((r) => r.aula && r.aula.deleted_at === null)
    .map((r) => ({
      aula_id: r.aula_id,
      nombre: r.aula!.nombre,
      tramo_edad: r.tramo_edad,
      capacidad: r.capacidad,
    }))

  // 4. Niños con matrícula ACTIVA en el curso origen (los candidatos a subir), con el aula de origen. Por
  //    `ninos_activos_del_curso` (20270219120000), que mira UNA vez que quien llama es Dirección del centro: con
  //    la sesión, la policy de `ninos` se evaluaba fila a fila y, con un centro grande justo después de meter
  //    muchas matrículas, la lectura pasaba del límite de 8 s y la pantalla daba error a la directora (D11).
  //    La función también está sometida al límite de filas de la API: se pide el recuento exacto.
  let ninosActivos: NinoActivoRollover[] = []
  if (origen) {
    const {
      data: filas,
      error: errMat,
      count: countMat,
    } = await supabase.rpc('ninos_activos_del_curso', { p_curso_id: origen.id }, { count: 'exact' })
    if (errMat) throw new LecturaFallida('getEstadoRollover: niños activos', errMat)
    exigeCompleta('niños activos', filas, countMat)

    const nombresAula = await getAulaNombresPorIds(
      supabase,
      (filas ?? []).map((r) => r.aula_origen_id)
    )

    ninosActivos = (filas ?? []).map((r) => ({
      nino_id: r.nino_id,
      nombre: r.nombre,
      apellidos: r.apellidos,
      fecha_nacimiento: r.fecha_nacimiento,
      aula_origen_id: r.aula_origen_id,
      aula_origen_nombre: nombresAula.get(r.aula_origen_id) ?? null,
    }))
    ninosActivos.sort(ordenDeLaPantalla)
  }

  // 5. Pendientes ya creadas en el destino (propuesta persistida → idempotencia).
  const {
    data: pendRaw,
    error: errPend,
    count: countPend,
  } = await supabase
    .from('matriculas')
    .select('nino_id, aula_id', { count: 'exact' })
    .eq('curso_academico_id', cursoDestinoId)
    .eq('estado', 'pendiente')
    .is('deleted_at', null)
  if (errPend) throw new LecturaFallida('getEstadoRollover: pendientes del destino', errPend)
  exigeCompleta('pendientes del destino', pendRaw, countPend)

  const pendientes = (pendRaw ?? []) as PendienteDestino[]

  // 6. F-3-A: niños marcados "Finaliza" en el destino (destino real, no ausencia de aula).
  const {
    data: finRaw,
    error: errFin,
    count: countFin,
  } = await supabase
    .from('rollover_finaliza')
    .select('nino_id', { count: 'exact' })
    .eq('curso_academico_id', cursoDestinoId)
  if (errFin) throw new LecturaFallida('getEstadoRollover: los que finalizan', errFin)
  exigeCompleta('los que finalizan', finRaw, countFin)
  const finalizados = (finRaw ?? []).map((r) => r.nino_id)

  return {
    cursoDestino: {
      id: destino.id,
      nombre: destino.nombre,
      estado: destino.estado,
      centroId: destino.centro_id,
    },
    cursoOrigen: origen ? { id: origen.id, nombre: origen.nombre } : null,
    aulasDestino,
    ninosActivos,
    pendientes,
    finalizados,
  }
}

/**
 * El límite de filas de la API (`max_rows`, 1000 en producción y en la CI) corta una lectura SIN error.
 * Medido el 2026-11-28 (`cerrar-curso-lectura-corta`): con 1001 activos la lectura trae 1000. Con lo
 * cortado, la pantalla y `proponerMatriculas` decidirían sobre una lista a la que le falta gente; se pide
 * el recuento exacto y, si no coincide, no se sigue. (El cierre no depende de esto: lo comprueba la base.)
 */
function exigeCompleta(que: string, filas: unknown[] | null, total: number | null) {
  if (total === null || (filas?.length ?? 0) !== total)
    throw new LecturaFallida(`getEstadoRollover: ${que} cortada`, { code: 'lectura_cortada' })
}
