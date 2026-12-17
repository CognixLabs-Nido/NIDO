import 'server-only'

import { aplicarMatriculaActiva } from '@/features/matriculas/lib/matricula-activa'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import type {
  CantidadComida,
  MomentoComida,
  PaseDeListaComidaFila,
  PaseDeListaComidaState,
  TipoPlatoComida,
} from '../types'

interface MatriculaJoinNino {
  ninos: {
    id: string
    nombre: string
    apellidos: string | null
    foto_url: string | null
  } | null
}

interface AulaCentro {
  centro_id: string
}

const MOMENTOS: MomentoComida[] = ['desayuno', 'media_manana', 'comida', 'merienda']

/**
 * Compone el estado del pase de lista comida para los 4 momentos en una
 * sola pasada server-side. Reutiliza los lookups comunes (aula, tipo de
 * día, plantilla, menu_dia, niños, alergias, comidas existentes) y
 * construye los 4 estados en memoria.
 *
 * Devuelve `Record<MomentoComida, PaseDeListaComidaState>` para que el
 * cliente cambie de momento como state local instantáneo, sin re-fetch.
 *
 * Reduce de 5+ queries por momento × 4 momentos = 20+ queries
 * secuenciales a ~8 queries totales. La query de `comidas` filtra por
 * `momento IN (...4 momentos)` en una sola pasada.
 *
 * Las 3 ramas tempranas (centro cerrado, sin plantilla, día sin menú)
 * producen el MISMO estado para los 4 momentos — si el centro está
 * cerrado, ningún momento tiene pase de lista. Si hay menú, los 4
 * momentos son `kind: 'listo'` con el mismo array `filas`/`existentes`
 * (filtrados por momento).
 */
export async function getPaseDeListaComidaTodosMomentos(
  aulaId: string,
  fecha: string
): Promise<Record<MomentoComida, PaseDeListaComidaState>> {
  const supabase = await createClient()

  const { data: aula, error: errAula } = await supabase
    .from('aulas')
    .select('centro_id')
    .eq('id', aulaId)
    .maybeSingle()

  // C, 2026-11-23: una lectura que falla no se pinta como «sin plantilla», «día sin menú» ni
  // «nada apuntado»; el pase no sale (como con las alertas médicas).
  if (errAula) throw new Error(`pase de comidas, aula: ${errAula.message}`)
  if (!aula) {
    return broadcastSinPlantilla()
  }
  const centroId = (aula as AulaCentro).centro_id

  // 1. Centro abierto?
  const { data: tipoDia, error: errTipoDia } = await supabase.rpc('tipo_de_dia', {
    p_centro_id: centroId,
    p_fecha: fecha,
  })
  if (errTipoDia) throw new Error(`pase de comidas, tipo de día: ${errTipoDia.message}`)
  const abiertos = ['lectivo', 'escuela_verano', 'escuela_navidad', 'jornada_reducida']
  if (tipoDia && !abiertos.includes(tipoDia)) {
    return broadcast({
      kind: 'centro_cerrado',
      tipo: tipoDia as Extract<PaseDeListaComidaState, { kind: 'centro_cerrado' }>['tipo'],
    })
  }

  // 2. Plantilla publicada del mes?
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

  if (errPlantilla) throw new Error(`pase de comidas, plantilla: ${errPlantilla.message}`)
  if (!plantilla) {
    return broadcastSinPlantilla()
  }

  // 3. menu_dia para la fecha?
  const { data: menu, error: errMenu } = await supabase
    .from('menu_dia')
    .select('*')
    .eq('plantilla_id', plantilla.id)
    .eq('fecha', fecha)
    .maybeSingle()

  if (errMenu) throw new Error(`pase de comidas, menú del día: ${errMenu.message}`)
  if (!menu) {
    return broadcast({ kind: 'dia_sin_menu' })
  }

  // 4. Niños del aula con matrícula activa.
  const { data: matriculas, error: errMatriculas } = await aplicarMatriculaActiva(
    supabase
      .from('matriculas')
      .select('ninos(id, nombre, apellidos, foto_url)')
      .eq('aula_id', aulaId)
  )

  if (errMatriculas) throw new Error(`pase de comidas, matrículas: ${errMatriculas.message}`)
  const ninosBruto = ((matriculas ?? []) as MatriculaJoinNino[])
    .map((m) => m.ninos)
    .filter((n): n is NonNullable<MatriculaJoinNino['ninos']> => n !== null)

  if (ninosBruto.length === 0) {
    return broadcast({ kind: 'listo', menu, filas: [], existentes: [], sinComprobarSolidos: [] })
  }

  // 5. Filtrar via nino_toma_comida_solida en paralelo.
  const solidosChecks = await Promise.all(
    ninosBruto.map(async (n) => {
      const { data, error } = await supabase.rpc('nino_toma_comida_solida', {
        p_nino_id: n.id,
      })
      if (error) {
        logger.warn('nino_toma_comida_solida failed', error.message)
        // Sin leer no se supone que come sólidos: fuera de la lista, y la pantalla lo dice (C,
        // 2026-11-23: a un bebé de biberón no se le ofrece comida).
        return { ninoId: n.id, toma: false, sinComprobar: true, sinDatos: false }
      }
      // NULL = nadie lo ha contestado (sin registro vivo o lactancia vacía). Sale en el pase,
      // marcado: ni que sí (un bebé de biberón) ni que no (nadie podría apuntar lo que come). C,
      // 2026-11-23/24. El tipo generado dice `boolean`, pero la función devuelve NULL.
      const valor = data as boolean | null
      if (valor === null) return { ninoId: n.id, toma: true, sinComprobar: false, sinDatos: true }
      return { ninoId: n.id, toma: valor, sinComprobar: false, sinDatos: false }
    })
  )
  const idsSinDatos = new Set(solidosChecks.filter((c) => c.sinDatos).map((c) => c.ninoId))
  const ninosIdsSolidos = new Set(solidosChecks.filter((c) => c.toma).map((c) => c.ninoId))
  const ninos = ninosBruto.filter((n) => ninosIdsSolidos.has(n.id))
  const idsSinComprobar = new Set(solidosChecks.filter((c) => c.sinComprobar).map((c) => c.ninoId))
  const sinComprobarSolidos = ninosBruto.filter((n) => idsSinComprobar.has(n.id))

  // 6. Alergias graves + agendas en paralelo (1 query cada una).
  const ninoIds = ninos.map((n) => n.id)
  const [medicasRes, agendasRes] = await Promise.all([
    supabase.rpc('alertas_medicas', { p_nino_ids: ninoIds }),
    supabase
      .from('agendas_diarias')
      .select('id, nino_id')
      .in('nino_id', ninoIds)
      .eq('fecha', fecha),
  ])

  // Un fallo aquí no puede pintarse como «sin alergia»: sin las alertas, la lista no sale.
  if (medicasRes.error) throw new Error(`alertas médicas: ${medicasRes.error.message}`)
  const alergiaByNino = new Map<string, boolean>()
  for (const m of medicasRes.data ?? []) {
    alergiaByNino.set(m.nino_id, m.alergia_grave)
  }
  if (agendasRes.error) throw new Error(`pase de comidas, agendas: ${agendasRes.error.message}`)
  const agendaIdByNino = new Map<string, string>(
    ((agendasRes.data ?? []) as Array<{ id: string; nino_id: string }>).map((a) => [
      a.nino_id,
      a.id,
    ])
  )

  const filas: PaseDeListaComidaFila[] = ninos
    .map((n) => ({
      nino: n,
      alergiaGrave: alergiaByNino.get(n.id) ?? false,
      sinDatosPedagogicos: idsSinDatos.has(n.id),
    }))
    .sort((a, b) => a.nino.nombre.localeCompare(b.nino.nombre))

  // 7. Comidas existentes para los 4 momentos en una sola query.
  const agendaIds = Array.from(agendaIdByNino.values())
  const existentesPorMomento: Record<
    MomentoComida,
    Array<{
      nino_id: string
      tipo_plato: TipoPlatoComida
      cantidad: CantidadComida
      descripcion: string | null
      comida_id: string
    }>
  > = {
    desayuno: [],
    media_manana: [],
    comida: [],
    merienda: [],
  }

  if (agendaIds.length > 0) {
    const { data: comidas, error: errComidas } = await supabase
      .from('comidas')
      .select('id, agenda_id, momento, cantidad, descripcion, tipo_plato')
      .in('agenda_id', agendaIds)
      .not('tipo_plato', 'is', null)

    if (errComidas) throw new Error(`pase de comidas, comidas apuntadas: ${errComidas.message}`)
    const agendaToNino = new Map<string, string>()
    for (const [nino, ag] of agendaIdByNino.entries()) agendaToNino.set(ag, nino)

    for (const c of (comidas ?? []) as Array<{
      id: string
      agenda_id: string
      momento: MomentoComida
      cantidad: CantidadComida
      descripcion: string | null
      tipo_plato: TipoPlatoComida
    }>) {
      existentesPorMomento[c.momento].push({
        nino_id: agendaToNino.get(c.agenda_id)!,
        tipo_plato: c.tipo_plato,
        cantidad: c.cantidad,
        descripcion: c.descripcion,
        comida_id: c.id,
      })
    }
  }

  // Construir los 4 estados con menú compartido (todos `kind: 'listo'`).
  const result = {} as Record<MomentoComida, PaseDeListaComidaState>
  for (const m of MOMENTOS) {
    result[m] = {
      kind: 'listo',
      menu,
      filas,
      existentes: existentesPorMomento[m],
      sinComprobarSolidos,
    }
  }
  return result
}

function broadcast(state: PaseDeListaComidaState): Record<MomentoComida, PaseDeListaComidaState> {
  const r = {} as Record<MomentoComida, PaseDeListaComidaState>
  for (const m of MOMENTOS) r[m] = state
  return r
}

function broadcastSinPlantilla(): Record<MomentoComida, PaseDeListaComidaState> {
  return broadcast({ kind: 'sin_plantilla_publicada' })
}
