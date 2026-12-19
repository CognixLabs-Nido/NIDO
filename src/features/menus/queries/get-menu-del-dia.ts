import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import type { MenuDelDiaResultado, MenuDiaRow } from '../types'

/**
 * El menú de un día del centro, con el motivo cuando no lo hay (2026-12-16).
 *
 * Wrapper sobre `menu_del_dia(centro, fecha)`, que da el menú aplicable consultando la plantilla `publicada`
 * del mes y año, o NULL. Ese NULL son dos casos, y se distinguen leyendo si el mes tiene plantilla
 * publicada (la misma lectura que la pantalla «Comida» de la profesora; la familia y la profesora la leen por
 * `pertenece_a_centro`):
 * - sin plantilla publicada → `sin_plantilla_publicada`;
 * - con plantilla, pero sin fila para ese día → `dia_sin_menu`.
 *
 * Si cualquiera de las dos lecturas falla, LANZA `LecturaFallida`: nunca se dice «no hay menú» por un error.
 */
export async function getMenuDelDia(centroId: string, fecha: string): Promise<MenuDelDiaResultado> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('menu_del_dia', {
    p_centro_id: centroId,
    p_fecha: fecha,
  })

  if (error) {
    logger.warn('getMenuDelDia failed', error.message)
    throw new LecturaFallida('getMenuDelDia', error)
  }

  // PG composite type que puede llegar como objeto (PostgREST) o null.
  const row = (Array.isArray(data) ? data[0] : data) as MenuDiaRow | null
  if (row && row.id) {
    return {
      kind: 'menu',
      menu: {
        fecha: row.fecha,
        desayuno: row.desayuno,
        media_manana: row.media_manana,
        comida_primero: row.comida_primero,
        comida_segundo: row.comida_segundo,
        comida_postre: row.comida_postre,
        merienda: row.merienda,
      },
    }
  }

  const [anio, mes] = fecha.split('-').map((s) => Number(s))
  const { data: plantilla, error: errPlantilla } = await supabase
    .from('plantillas_menu_mensual')
    .select('id')
    .eq('centro_id', centroId)
    .eq('estado', 'publicada')
    .eq('mes', mes)
    .eq('anio', anio)
    .is('deleted_at', null)
    .maybeSingle()
  if (errPlantilla) throw new LecturaFallida('getMenuDelDia: plantilla', errPlantilla)

  return plantilla ? { kind: 'dia_sin_menu' } : { kind: 'sin_plantilla_publicada' }
}
