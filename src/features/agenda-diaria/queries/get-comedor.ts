import 'server-only'

import { leerMenuConMotivo } from '@/features/menus/lib/leer-menu-con-motivo'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import type { CantidadComida, MomentoComida } from '../schemas/agenda-diaria'

import {
  centroDelDia,
  ninosDelDia,
  presentesPrimero,
  type NinoDelDia,
  type TipoDia,
  type ValorApuntado,
} from './leer-aula-del-dia'

export type MenuDiaRow = Database['public']['Tables']['menu_dia']['Row']

export interface FilaComedor {
  nino: NinoDelDia
  alergiaGrave: boolean
  /**
   * Si sale en las comidas. Sí cuando come sólidos y cuando nadie lo ha contestado (`sinDatosPedagogicos`, que la
   * pantalla avisa); no, el bebé de biberón y aquel cuya respuesta no se pudo leer (C, 2026-11-23: los sólidos no se
   * suponen).
   */
  comeSolidos: boolean
  /** Nadie ha contestado si come sólidos: sale, marcado (C, 2026-11-24). */
  sinDatosPedagogicos: boolean
  ausente: boolean
  comidas: Partial<Record<MomentoComida, ValorApuntado<CantidadComida>>>
}

/**
 * El menú del día, si lo hay. No para nada (decisión 2 del 2026-12-18: «funciona sin menú publicado; si existe se
 * muestra arriba y nunca bloquea»); los dos «no hay» se dicen distintos porque son cosas distintas.
 */
export type MenuDelComedor =
  | { kind: 'menu'; menu: MenuDiaRow }
  | { kind: 'sin_plantilla_publicada' }
  | { kind: 'dia_sin_menu' }
  /** No se pudo leer: se dice así, y Comedor sigue (el menú no bloquea, tampoco cuando falla). */
  | { kind: 'no_leido' }

export type ComedorState =
  | { kind: 'centro_cerrado'; tipo: TipoDia }
  | {
      kind: 'listo'
      menu: MenuDelComedor
      /** Los presentes primero, por nombre; los ausentes al final, por nombre. */
      filas: FilaComedor[]
      /** Los que no se pudo comprobar si comen sólidos: fuera de las comidas, y la pantalla los nombra. */
      sinComprobarSolidos: NinoDelDia[]
    }

/**
 * Todo lo que necesita Comedor de un aula en un día (decisión del 2026-12-19: el pase de antes se parte en Comedor y
 * Siesta): los niños con matrícula activa, si comen sólidos, lo apuntado de cada momento, quién está ausente y el
 * menú. Una lectura que falla LANZA: nunca se pinta como «nada apuntado», «sin alergia» ni «presente».
 */
export async function getComedor(aulaId: string, fecha: string): Promise<ComedorState> {
  const supabase = await createClient()

  const centro = await centroDelDia(supabase, 'comedor', aulaId, fecha)
  if (centro.kind === 'centro_cerrado') return centro

  const menu = await leerMenu(supabase, centro.centroId, fecha)

  const dia = await ninosDelDia(supabase, 'comedor', aulaId, fecha)
  if (dia.ninos.length === 0) return { kind: 'listo', menu, filas: [], sinComprobarSolidos: [] }

  const solidos = await Promise.all(
    dia.ninos.map(async (n) => {
      const { data, error } = await supabase.rpc('nino_toma_comida_solida', { p_nino_id: n.id })
      if (error) {
        logger.warn('nino_toma_comida_solida failed', error.message)
        return { id: n.id, come: false, sinComprobar: true, sinDatos: false }
      }
      // El tipo generado dice `boolean`, pero la función devuelve NULL cuando nadie lo ha contestado.
      const v = data as boolean | null
      if (v === null) return { id: n.id, come: true, sinComprobar: false, sinDatos: true }
      return { id: n.id, come: v, sinComprobar: false, sinDatos: false }
    })
  )
  const solidoDe = new Map(solidos.map((s) => [s.id, s]))

  const comidasDe = new Map<string, FilaComedor['comidas']>()
  const agendaIds = [...dia.ninoDeAgenda.keys()]
  if (agendaIds.length > 0) {
    const comidas = await supabase
      .from('comidas')
      .select('agenda_id, momento, cantidad, descripcion')
      .in('agenda_id', agendaIds)
    if (comidas.error) throw new Error(`comedor, comidas apuntadas: ${comidas.error.message}`)
    for (const c of comidas.data ?? []) {
      const nino = dia.ninoDeAgenda.get(c.agenda_id)!
      const acc = comidasDe.get(nino) ?? {}
      acc[c.momento] = { cantidad: c.cantidad, comentario: c.descripcion }
      comidasDe.set(nino, acc)
    }
  }

  const filas: FilaComedor[] = dia.ninos
    .map((n) => {
      const s = solidoDe.get(n.id)!
      return {
        nino: n,
        alergiaGrave: dia.alergia.get(n.id) ?? false,
        comeSolidos: s.come,
        sinDatosPedagogicos: s.sinDatos,
        ausente: dia.ausentes.has(n.id),
        comidas: comidasDe.get(n.id) ?? {},
      }
    })
    .sort(presentesPrimero)

  return {
    kind: 'listo',
    menu,
    filas,
    sinComprobarSolidos: dia.ninos.filter((n) => solidoDe.get(n.id)!.sinComprobar),
  }
}

/**
 * El menú del día con su motivo, en una sola lectura (`leerMenuConMotivo`, decisiones del 2026-12-19): si falla,
 * `no_leido`, y Comedor sigue. Antes se leía la plantilla con la sesión, y una plantilla negada por la RLS salía
 * «no hay menú publicado».
 */
async function leerMenu(
  supabase: Awaited<ReturnType<typeof createClient>>,
  centroId: string,
  fecha: string
): Promise<MenuDelComedor> {
  try {
    const r = await leerMenuConMotivo(supabase, centroId, fecha)
    return r.motivo === 'menu' ? { kind: 'menu', menu: r.menu } : { kind: r.motivo }
  } catch (e) {
    logger.warn('comedor: menú sin leer', e instanceof Error ? e.message : 'desconocido')
    return { kind: 'no_leido' }
  }
}
