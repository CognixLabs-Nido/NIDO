import type { Database } from '@/types/db'

export type ActionResult<T = void> = { success: true; data: T } | { success: false; error: string }

export function ok<T>(data: T): ActionResult<T> {
  return { success: true, data }
}

export function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

export type EstadoPlantilla = Database['public']['Enums']['estado_plantilla_menu']
export type MomentoComida = Database['public']['Enums']['momento_comida']
export type CantidadComida = Database['public']['Enums']['cantidad_comida']

export type PlantillaMenuRow = Database['public']['Tables']['plantillas_menu_mensual']['Row']
export type MenuDiaRow = Database['public']['Tables']['menu_dia']['Row']

/** Pareja plantilla + sus filas menu_dia para el editor mensual. */
export interface PlantillaConMenus {
  plantilla: PlantillaMenuRow
  menus: MenuDiaRow[]
}

/**
 * Lo que hay que decir del menú de un día (2026-12-16). `menu_del_dia` devuelve NULL en dos casos distintos, y
 * el widget los juntaba: decía «no se ha publicado el menú de este mes» también cuando sí se había publicado y
 * ese día no tenía menú, que es falso. Un fallo de lectura no es ninguno de los tres: lanza. Desde el 2026-12-19 el
 * motivo lo da la base en la misma respuesta (`menu_del_dia_con_motivo`, `leerMenuConMotivo`).
 */
export type MenuDelDiaResultado =
  | { kind: 'menu'; menu: MenuDelDiaParaFamilia }
  | { kind: 'sin_plantilla_publicada' }
  | { kind: 'dia_sin_menu' }

/** Resumen del menú del día para el widget familia (B56). */
export interface MenuDelDiaParaFamilia {
  fecha: string
  desayuno: string | null
  media_manana: string | null
  comida_primero: string | null
  comida_segundo: string | null
  comida_postre: string | null
  merienda: string | null
}
