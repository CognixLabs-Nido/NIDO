import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/db'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

type MenuDiaRow = Database['public']['Tables']['menu_dia']['Row']

/** El menú de un día del centro, o por qué no lo hay. Un fallo no es ninguno de los tres: lanza. */
export type MenuConMotivo =
  | { motivo: 'menu'; menu: MenuDiaRow }
  | { motivo: 'sin_plantilla_publicada' }
  | { motivo: 'dia_sin_menu' }

/**
 * Una sola lectura: `menu_del_dia_con_motivo(centro, fecha)` (decisiones del 2026-12-19, «Centro y Menú medidos
 * con sesión de profesora…» y «`menu_del_dia_con_motivo`…»). La función decide el motivo dentro, sin pasar por la
 * RLS, y a quien no es del centro le da 42501. Antes eran dos lecturas: `menu_del_dia` y, si no había menú, la
 * plantilla leída con la sesión; si la RLS negaba la plantilla, el vacío se pintaba «no se ha publicado». Ahora
 * «no puedo leerlo» solo llega como error, y aquí LANZA `LecturaFallida`, también si la respuesta no tiene la
 * forma esperada (nunca se cae a «no hay»).
 */
export async function leerMenuConMotivo(
  supabase: SupabaseClient<Database>,
  centroId: string,
  fecha: string
): Promise<MenuConMotivo> {
  const { data, error } = await supabase.rpc('menu_del_dia_con_motivo', {
    p_centro_id: centroId,
    p_fecha: fecha,
  })
  if (error) throw new LecturaFallida('menu_del_dia_con_motivo', error)

  const r = (data ?? null) as { motivo?: unknown; menu?: unknown } | null
  if (r?.motivo === 'sin_plantilla_publicada' && r.menu === null) {
    return { motivo: 'sin_plantilla_publicada' }
  }
  if (r?.motivo === 'dia_sin_menu' && r.menu === null) return { motivo: 'dia_sin_menu' }
  if (r?.motivo === 'menu' && esFilaDeMenu(r.menu, fecha)) return { motivo: 'menu', menu: r.menu }
  throw new LecturaFallida('menu_del_dia_con_motivo: respuesta sin la forma esperada', {
    message: `motivo ${typeof r?.motivo === 'string' ? r.motivo : typeof r?.motivo}`,
  })
}

function esFilaDeMenu(m: unknown, fecha: string): m is MenuDiaRow {
  if (typeof m !== 'object' || m === null) return false
  const o = m as Record<string, unknown>
  return typeof o.id === 'string' && typeof o.plantilla_id === 'string' && o.fecha === fecha
}
