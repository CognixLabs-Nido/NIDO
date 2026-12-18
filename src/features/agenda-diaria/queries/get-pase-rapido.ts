import 'server-only'

import { aplicarMatriculaActiva } from '@/features/matriculas/lib/matricula-activa'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import type { CantidadComida, CantidadSueno, MomentoComida } from '../schemas/agenda-diaria'

export type MenuDiaRow = Database['public']['Tables']['menu_dia']['Row']
type TipoDia = Database['public']['Enums']['tipo_dia_centro']

export interface NinoDelPase {
  id: string
  nombre: string
  apellidos: string | null
  foto_url: string | null
}

export interface ValorDelPase<C> {
  cantidad: C
  comentario: string | null
}

export interface FilaPaseRapido {
  nino: NinoDelPase
  alergiaGrave: boolean
  /**
   * Si sale en las cuatro comidas. Sí cuando come sólidos y cuando nadie lo ha contestado (`sinDatosPedagogicos`, que
   * la pantalla avisa); no, el bebé de biberón y aquel cuya respuesta no se pudo leer (C, 2026-11-23: los sólidos no
   * se suponen). En la siesta salen todos.
   */
  comeSolidos: boolean
  /** Nadie ha contestado si come sólidos: sale, marcado (C, 2026-11-24). */
  sinDatosPedagogicos: boolean
  /** Marcado ausente hoy en Asistencia: sale al final y atenuado (decisión 10 del 2026-12-18). */
  ausente: boolean
  comidas: Partial<Record<MomentoComida, ValorDelPase<CantidadComida>>>
  siesta: ValorDelPase<CantidadSueno> | null
}

/**
 * El menú del día, si lo hay. No para nada (decisión 2 del 2026-12-18: «el pase funciona sin menú publicado; si
 * existe se muestra arriba y nunca bloquea»); los dos «no hay» se dicen distintos porque son cosas distintas.
 */
export type MenuDelPase =
  | { kind: 'menu'; menu: MenuDiaRow }
  | { kind: 'sin_plantilla_publicada' }
  | { kind: 'dia_sin_menu' }
  /** No se pudo leer: se dice así, y el pase sigue (el menú no bloquea, tampoco cuando falla). */
  | { kind: 'no_leido' }

export type PaseRapidoState =
  | { kind: 'centro_cerrado'; tipo: TipoDia }
  | {
      kind: 'listo'
      menu: MenuDelPase
      /** Los presentes primero, por nombre; los ausentes al final, por nombre. */
      filas: FilaPaseRapido[]
      /** Los que no se pudo comprobar si comen sólidos: fuera de las comidas, y la pantalla los nombra. */
      sinComprobarSolidos: NinoDelPase[]
    }

const ABIERTOS: TipoDia[] = ['lectivo', 'escuela_verano', 'escuela_navidad', 'jornada_reducida']

/**
 * Todo lo que necesita el pase rápido de un aula en un día: los niños con matrícula activa, lo apuntado de cada
 * momento y de la siesta, quién está ausente y el menú. Una lectura que falla LANZA: nunca se pinta como «nada
 * apuntado» (se pasaría encima de lo que hay), «sin alergia» ni «presente».
 */
export async function getPaseRapido(aulaId: string, fecha: string): Promise<PaseRapidoState> {
  const supabase = await createClient()

  const { data: aula, error: errAula } = await supabase
    .from('aulas')
    .select('centro_id')
    .eq('id', aulaId)
    .maybeSingle()
  if (errAula) throw new Error(`pase rápido, aula: ${errAula.message}`)
  if (!aula) throw new Error('pase rápido, aula: no se ve')
  const centroId = aula.centro_id

  const { data: tipoDia, error: errTipoDia } = await supabase.rpc('tipo_de_dia', {
    p_centro_id: centroId,
    p_fecha: fecha,
  })
  if (errTipoDia) throw new Error(`pase rápido, tipo de día: ${errTipoDia.message}`)
  if (tipoDia && !ABIERTOS.includes(tipoDia)) return { kind: 'centro_cerrado', tipo: tipoDia }

  const menu = await leerMenu(supabase, centroId, fecha)

  const { data: matriculas, error: errMatriculas } = await aplicarMatriculaActiva(
    supabase
      .from('matriculas')
      .select('ninos(id, nombre, apellidos, foto_url)')
      .eq('aula_id', aulaId)
  )
  if (errMatriculas) throw new Error(`pase rápido, matrículas: ${errMatriculas.message}`)
  const ninos = ((matriculas ?? []) as Array<{ ninos: NinoDelPase | null }>)
    .map((m) => m.ninos)
    .filter((n): n is NinoDelPase => n !== null)
  if (ninos.length === 0) return { kind: 'listo', menu, filas: [], sinComprobarSolidos: [] }
  const ids = ninos.map((n) => n.id)

  const solidos = await Promise.all(
    ninos.map(async (n) => {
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

  const [medicas, agendas, asistencias] = await Promise.all([
    supabase.rpc('alertas_medicas', { p_nino_ids: ids }),
    supabase.from('agendas_diarias').select('id, nino_id').in('nino_id', ids).eq('fecha', fecha),
    supabase.from('asistencias').select('nino_id, estado').in('nino_id', ids).eq('fecha', fecha),
  ])
  if (medicas.error) throw new Error(`alertas médicas: ${medicas.error.message}`)
  if (agendas.error) throw new Error(`pase rápido, agendas: ${agendas.error.message}`)
  if (asistencias.error) throw new Error(`pase rápido, asistencias: ${asistencias.error.message}`)

  const alergia = new Map((medicas.data ?? []).map((m) => [m.nino_id, m.alergia_grave]))
  const ausentes = new Set(
    (asistencias.data ?? []).filter((a) => a.estado === 'ausente').map((a) => a.nino_id)
  )
  const ninoDeAgenda = new Map((agendas.data ?? []).map((a) => [a.id, a.nino_id]))
  const agendaIds = [...ninoDeAgenda.keys()]

  const comidasDe = new Map<string, FilaPaseRapido['comidas']>()
  const siestaDe = new Map<string, ValorDelPase<CantidadSueno>>()
  if (agendaIds.length > 0) {
    const [comidas, suenos] = await Promise.all([
      supabase
        .from('comidas')
        .select('agenda_id, momento, cantidad, descripcion')
        .in('agenda_id', agendaIds),
      supabase
        .from('suenos')
        .select('agenda_id, cantidad, observaciones')
        .in('agenda_id', agendaIds),
    ])
    if (comidas.error) throw new Error(`pase rápido, comidas apuntadas: ${comidas.error.message}`)
    if (suenos.error) throw new Error(`pase rápido, siestas apuntadas: ${suenos.error.message}`)
    for (const c of comidas.data ?? []) {
      const nino = ninoDeAgenda.get(c.agenda_id)!
      const acc = comidasDe.get(nino) ?? {}
      acc[c.momento] = { cantidad: c.cantidad, comentario: c.descripcion }
      comidasDe.set(nino, acc)
    }
    for (const s of suenos.data ?? [])
      siestaDe.set(ninoDeAgenda.get(s.agenda_id)!, {
        cantidad: s.cantidad,
        comentario: s.observaciones,
      })
  }

  const filas: FilaPaseRapido[] = ninos
    .map((n) => {
      const s = solidoDe.get(n.id)!
      return {
        nino: n,
        alergiaGrave: alergia.get(n.id) ?? false,
        comeSolidos: s.come,
        sinDatosPedagogicos: s.sinDatos,
        ausente: ausentes.has(n.id),
        comidas: comidasDe.get(n.id) ?? {},
        siesta: siestaDe.get(n.id) ?? null,
      }
    })
    .sort(
      (a, b) => Number(a.ausente) - Number(b.ausente) || a.nino.nombre.localeCompare(b.nino.nombre)
    )

  return {
    kind: 'listo',
    menu,
    filas,
    sinComprobarSolidos: ninos.filter((n) => solidoDe.get(n.id)!.sinComprobar),
  }
}

async function leerMenu(
  supabase: Awaited<ReturnType<typeof createClient>>,
  centroId: string,
  fecha: string
): Promise<MenuDelPase> {
  const [anio, mes] = fecha.split('-').map(Number)
  const { data: plantilla, error } = await supabase
    .from('plantillas_menu_mensual')
    .select('id')
    .eq('centro_id', centroId)
    .eq('estado', 'publicada')
    .eq('mes', mes)
    .eq('anio', anio)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) {
    logger.warn('pase rápido: plantilla del menú sin leer', error.message)
    return { kind: 'no_leido' }
  }
  if (!plantilla) return { kind: 'sin_plantilla_publicada' }
  const { data: menu, error: errMenu } = await supabase
    .from('menu_dia')
    .select('*')
    .eq('plantilla_id', plantilla.id)
    .eq('fecha', fecha)
    .maybeSingle()
  if (errMenu) {
    logger.warn('pase rápido: menú del día sin leer', errMenu.message)
    return { kind: 'no_leido' }
  }
  return menu ? { kind: 'menu', menu } : { kind: 'dia_sin_menu' }
}
