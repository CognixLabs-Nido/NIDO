import 'server-only'

import { createClient } from '@/lib/supabase/server'

import { leerMenuConMotivo } from '../lib/leer-menu-con-motivo'
import type { MenuDelDiaResultado } from '../types'

/**
 * El menú de un día del centro, con el motivo cuando no lo hay (2026-12-16; desde el 2026-12-19, en una sola
 * lectura: `leerMenuConMotivo`):
 * - sin plantilla publicada del mes → `sin_plantilla_publicada`;
 * - con plantilla, pero sin fila para ese día → `dia_sin_menu`.
 *
 * Si la lectura falla, LANZA `LecturaFallida`: nunca se dice «no hay menú» por un error, tampoco si la RLS le
 * negara la plantilla a quien lee (la función no pasa por ella).
 */
export async function getMenuDelDia(centroId: string, fecha: string): Promise<MenuDelDiaResultado> {
  const supabase = await createClient()
  const r = await leerMenuConMotivo(supabase, centroId, fecha)
  if (r.motivo !== 'menu') return { kind: r.motivo }
  const m = r.menu
  return {
    kind: 'menu',
    menu: {
      fecha: m.fecha,
      desayuno: m.desayuno,
      media_manana: m.media_manana,
      comida_primero: m.comida_primero,
      comida_segundo: m.comida_segundo,
      comida_postre: m.comida_postre,
      merienda: m.merienda,
    },
  }
}
