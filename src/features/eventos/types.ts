import type { Database } from '@/types/db'

export type ActionResult<T = void> = { success: true; data: T } | { success: false; error: string }

export function ok<T>(data: T): ActionResult<T> {
  return { success: true, data }
}

export function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

// --- Database row types ------------------------------------------------------
export type EventoRow = Database['public']['Tables']['eventos']['Row']
export type EventoInsert = Database['public']['Tables']['eventos']['Insert']
export type ConfirmacionRow = Database['public']['Tables']['confirmaciones_evento']['Row']
export type AmbitoEvento = Database['public']['Enums']['ambito_evento']
export type TipoEvento = Database['public']['Enums']['tipo_evento']
export type EventoEstado = Database['public']['Enums']['evento_estado']
export type ConfirmacionEstado = Database['public']['Enums']['confirmacion_estado']

// --- View models para la UI --------------------------------------------------

/** Evento tal y como lo consume el calendario y el detalle. */
export interface EventoCalendario {
  id: string
  ambito: AmbitoEvento
  tipo: TipoEvento
  titulo: string
  descripcion: string | null
  lugar: string | null
  fecha: string
  fecha_fin: string | null
  hora_inicio: string | null
  hora_fin: string | null
  requiere_confirmacion: boolean
  estado: EventoEstado
  aula_id: string | null
  nino_id: string | null
}

/** Fila del roster de confirmaciones (staff) / del control de la familia.
 *  `estado='pendiente'` = no hay fila en `confirmaciones_evento` aún. */
export interface RosterConfirmacion {
  nino_id: string
  nino_nombre: string
  estado: ConfirmacionEstado
  comentario: string | null
  confirmado_at: string | null
  /**
   * Quien mira es tutor legal de este niño: confirma por él. El autorizado no confirma ni lee las
   * confirmaciones (decisión de Jose del 2026-11-13, «solo confirman los padres»; sustituye a la
   * ADR-0038, que dejaba a cualquier tutor del niño).
   */
  puede_confirmar: boolean
}

/** Detalle de un evento + su roster (filtrado por RLS según el rol que consulta). */
export interface EventoDetalle {
  evento: EventoCalendario
  roster: RosterConfirmacion[]
  /** El centro del evento: la familia solo abre los del centro en el que está (`eventoDeFamilia`). */
  centro_id: string
  /** El usuario actual creó el evento. Junto a `esAdmin` gatea editar/cancelar (D8). */
  es_autor: boolean
  /**
   * `false`: no se pudo leer de qué niños es tutor legal quien mira, así que `puede_confirmar` no dice nada. La
   * vista de familia lo dice en vez de esconder el bloque (censo C, re-clasificación 139, 2026-11-26).
   */
  confirmaciones_leidas: boolean
}
