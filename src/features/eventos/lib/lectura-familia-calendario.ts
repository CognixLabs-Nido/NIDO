import 'server-only'

import { getCalendarioMes } from '@/features/calendario-centro/queries/get-calendario-mes'
import { tipoResuelto } from '@/features/calendario-centro/lib/calendario-grid'
import type { TipoDiaCentro } from '@/features/calendario-centro/schemas/dia-centro'
import { alcanceComoFamilia, esDeSuFamilia } from '@/features/centros/contexto/alcance-como-familia'

import { getEventoDetalle } from '../queries/get-evento-detalle'
import { getEventosMes } from '../queries/get-eventos-mes'
import type { EventoDetalle } from '../types'

import { hoyMadridYmd } from './server-helpers'

/**
 * El calendario de la familia, el de `/family/calendario` y el de la app (spec `app-movil-familia.md`, «Los cierres
 * de la profesora-madre»): los días del centro y los eventos del mes que son de su familia. Con el perfil de familia
 * de alguien del personal, la RLS le da también los eventos de su aula y de sus alumnos: solo los de su familia
 * (decisión del 2026-12-28). Para una familia, todos los que ya veía.
 */
export async function calendarioFamilia(centroId: string, anio: number, mes: number) {
  const [overrides, todos, alcance] = await Promise.all([
    getCalendarioMes(centroId, anio, mes),
    getEventosMes(centroId, anio, mes),
    alcanceComoFamilia(centroId),
  ])
  return { overrides, eventos: todos.filter((e) => esDeSuFamilia(alcance, e)) }
}

/**
 * Los días del mes con su tipo ya resuelto (el del centro, o el de la semana si no lo marcó), para quien pinta sin
 * copiar la regla: el mismo `tipoResuelto` que la web.
 */
export function diasDelMes(
  anio: number,
  mes: number,
  overrides: { fecha: string; tipo: TipoDiaCentro; observaciones: string | null }[]
): { fecha: string; tipo: TipoDiaCentro; observaciones: string | null }[] {
  const mapa = new Map(overrides.map((o) => [o.fecha, o]))
  const dias = []
  const ultimo = new Date(anio, mes, 0).getDate()
  for (let d = 1; d <= ultimo; d++) {
    const fecha = new Date(anio, mes - 1, d)
    const clave = `${anio}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    dias.push({
      fecha: clave,
      tipo: tipoResuelto(fecha, mapa),
      observaciones: mapa.get(clave)?.observaciones ?? null,
    })
  }
  return dias
}

/**
 * Un evento para la familia (la app; en la web, el diálogo del calendario). Lo que el calendario de la familia no
 * enseña no se abre: de otro centro, o no de su familia (el mismo `esDeSuFamilia` de la lista), `null`. Y del roster,
 * solo los niños por los que confirma quien mira (`puede_confirmar`), como la vista de familia del diálogo.
 */
export async function eventoDeFamilia(
  centroId: string,
  eventoId: string
): Promise<(EventoDetalle & { ventanaAbierta: boolean }) | null> {
  const [detalle, alcance] = await Promise.all([
    getEventoDetalle(eventoId),
    alcanceComoFamilia(centroId),
  ])
  if (!detalle || detalle.centro_id !== centroId || !esDeSuFamilia(alcance, detalle.evento))
    return null
  return {
    ...detalle,
    roster: detalle.roster.filter((r) => r.puede_confirmar),
    // Ventana D12: se confirma hasta la fecha (inicio) del evento, inclusive; la misma regla que la acción.
    ventanaAbierta: hoyMadridYmd() <= detalle.evento.fecha,
  }
}
