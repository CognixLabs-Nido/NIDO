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

/**
 * Compone el estado del pase de lista comida para (aulaId, fecha, momento).
 *
 * Cubre los 4 casos posibles como discriminated union:
 *  - centro cerrado (festivo/vacaciones/fin de semana/cerrado).
 *  - centro abierto pero sin plantilla publicada para el mes.
 *  - plantilla publicada pero ese día concreto no tiene menu_dia.
 *  - listo: menú + niños que toman sólidos + comidas existentes.
 *
 * RLS filtra automáticamente cada SELECT — un usuario sin acceso al
 * aula recibe arrays vacíos.
 */
export async function getPaseDeListaComida(
  aulaId: string,
  fecha: string,
  momento: MomentoComida
): Promise<PaseDeListaComidaState> {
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
    return { kind: 'sin_plantilla_publicada' }
  }
  const centroId = (aula as AulaCentro).centro_id

  // 1. Centro abierto? Si no, devuelve el tipo del día.
  const { data: tipoDia, error: errTipoDia } = await supabase.rpc('tipo_de_dia', {
    p_centro_id: centroId,
    p_fecha: fecha,
  })
  if (errTipoDia) throw new Error(`pase de comidas, tipo de día: ${errTipoDia.message}`)
  const abiertos = ['lectivo', 'escuela_verano', 'escuela_navidad', 'jornada_reducida']
  if (tipoDia && !abiertos.includes(tipoDia)) {
    return {
      kind: 'centro_cerrado',
      tipo: tipoDia as PaseDeListaComidaState extends { kind: 'centro_cerrado' }
        ? PaseDeListaComidaState['tipo']
        : never,
    }
  }

  // 2. Hay plantilla publicada para mes/año?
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
    return { kind: 'sin_plantilla_publicada' }
  }

  // 3. Hay menu_dia para esa fecha?
  const { data: menu, error: errMenu } = await supabase
    .from('menu_dia')
    .select('*')
    .eq('plantilla_id', plantilla.id)
    .eq('fecha', fecha)
    .maybeSingle()

  if (errMenu) throw new Error(`pase de comidas, menú del día: ${errMenu.message}`)
  if (!menu) {
    return { kind: 'dia_sin_menu' }
  }

  // 4. Listar niños del aula que toman sólidos.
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
    return {
      kind: 'listo',
      menu,
      filas: [],
      existentes: [],
      sinComprobarSolidos: [],
    }
  }

  // Filtrar via helper nino_toma_comida_solida (excluye materna/biberon).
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

  // Alergias graves para el badge en la fila.
  const { data: medicas, error: errorMedicas } = await supabase.rpc('alertas_medicas', {
    p_nino_ids: ninos.map((n) => n.id),
  })
  // Un fallo aquí no puede pintarse como «sin alergia»: sin las alertas, la lista no sale.
  if (errorMedicas) throw new Error(`alertas médicas: ${errorMedicas.message}`)

  const alergiaByNino = new Map<string, boolean>()
  for (const m of medicas ?? []) {
    alergiaByNino.set(m.nino_id, m.alergia_grave)
  }

  const filas: PaseDeListaComidaFila[] = ninos
    .map((n) => ({
      nino: n,
      alergiaGrave: alergiaByNino.get(n.id) ?? false,
      sinDatosPedagogicos: idsSinDatos.has(n.id),
    }))
    .sort((a, b) => a.nino.nombre.localeCompare(b.nino.nombre))

  // 5. Comidas ya registradas para esos niños/fecha/momento, filtradas
  //    por tipo_plato no nulo (las del batch del pase de lista). Necesitamos
  //    saber la agenda_id de cada niño para esa fecha.
  const { data: agendas, error: errAgendas } = await supabase
    .from('agendas_diarias')
    .select('id, nino_id')
    .in(
      'nino_id',
      ninos.map((n) => n.id)
    )
    .eq('fecha', fecha)

  if (errAgendas) throw new Error(`pase de comidas, agendas: ${errAgendas.message}`)
  const agendaIdByNino = new Map<string, string>(
    ((agendas ?? []) as Array<{ id: string; nino_id: string }>).map((a) => [a.nino_id, a.id])
  )

  const agendaIds = Array.from(agendaIdByNino.values())
  let existentes: Array<{
    nino_id: string
    tipo_plato: TipoPlatoComida
    cantidad: CantidadComida
    descripcion: string | null
    comida_id: string
  }> = []

  if (agendaIds.length > 0) {
    const { data: comidas, error: errComidas } = await supabase
      .from('comidas')
      .select('id, agenda_id, momento, cantidad, descripcion, tipo_plato')
      .in('agenda_id', agendaIds)
      .eq('momento', momento)
      .not('tipo_plato', 'is', null)

    if (errComidas) throw new Error(`pase de comidas, comidas apuntadas: ${errComidas.message}`)
    const agendaToNino = new Map<string, string>()
    for (const [nino, ag] of agendaIdByNino.entries()) agendaToNino.set(ag, nino)

    existentes = (
      (comidas ?? []) as Array<{
        id: string
        agenda_id: string
        cantidad: CantidadComida
        descripcion: string | null
        tipo_plato: TipoPlatoComida
      }>
    ).map((c) => ({
      nino_id: agendaToNino.get(c.agenda_id)!,
      tipo_plato: c.tipo_plato,
      cantidad: c.cantidad,
      descripcion: c.descripcion,
      comida_id: c.id,
    }))
  }

  return {
    kind: 'listo',
    menu,
    filas,
    existentes,
    sinComprobarSolidos,
  }
}
