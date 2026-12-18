import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/db'

import { combinarPase, type FilaPase, type ParteDia } from './pase-servicios'

type Client = SupabaseClient<Database>

/** Ids por petición: un `.in()` largo no cabe en la URL de PostgREST. */
const LOTE = 150

/**
 * PR-12 — el listado único de un día: los niños del centro (nombre y clase y, desde la 8b, quién
 * tiene la mensual ese día y lo que pidió la familia, por
 * `listado_pase_servicios`, que no abre a la profe la ficha de los niños de otras aulas) con lo
 * ya apuntado en `parte_servicio_diario` (RLS: Dirección o cualquier profe del centro). Recibe el
 * cliente: la página pasa el de la sesión y el test de RLS el suyo. Un error se lanza.
 */
export async function leerPaseServicios(
  supabase: Client,
  centroId: string,
  fecha: string
): Promise<FilaPase[]> {
  const { data: listado, error } = await supabase.rpc('listado_pase_servicios', {
    p_centro_id: centroId,
    // Fase 8b: la mensual vigente ESE día, no hoy.
    p_fecha: fecha,
  })
  if (error) throw new Error(`leerPaseServicios listado: ${error.code ?? ''} ${error.message}`)
  return combinarPase(listado ?? [], await leerPartes(supabase, centroId, fecha, listado ?? []))
}

/**
 * El pase de UN aula (2026-12-18), por `listado_pase_servicios_aula`: la consulta trae solo los niños de ese aula,
 * con la misma puerta y la misma regla de las mensuales que la del centro (no filtra en pantalla lo del centro). El
 * parte del día se lee por los ids de esos niños. Un error se lanza.
 */
export async function leerPaseServiciosAula(
  supabase: Client,
  aulaId: string,
  centroId: string,
  fecha: string
): Promise<FilaPase[]> {
  const { data: listado, error } = await supabase.rpc('listado_pase_servicios_aula', {
    p_aula_id: aulaId,
    p_fecha: fecha,
  })
  if (error) throw new Error(`leerPaseServiciosAula listado: ${error.code ?? ''} ${error.message}`)
  return combinarPase(listado ?? [], await leerPartes(supabase, centroId, fecha, listado ?? []))
}

async function leerPartes(
  supabase: Client,
  centroId: string,
  fecha: string,
  alumnos: readonly { nino_id: string }[]
): Promise<ParteDia[]> {
  const partes: ParteDia[] = []
  const ids = alumnos.map((a) => a.nino_id)
  for (let i = 0; i < ids.length; i += LOTE) {
    const { data, error: e } = await supabase
      .from('parte_servicio_diario')
      .select('nino_id, servicio, presente')
      .eq('centro_id', centroId)
      .eq('fecha', fecha)
      .in('nino_id', ids.slice(i, i + LOTE))
    if (e) throw new Error(`leerPaseServicios partes: ${e.code ?? ''} ${e.message}`)
    partes.push(...(data ?? []))
  }
  return partes
}
