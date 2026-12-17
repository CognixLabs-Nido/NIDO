import type { Database } from '@/types/db'

export type ActionResult<T = void> = { success: true; data: T } | { success: false; error: string }

export function ok<T>(data: T): ActionResult<T> {
  return { success: true, data }
}

export function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

// --- Database row types ------------------------------------------------------
export type PlantillaInformeRow = Database['public']['Tables']['plantillas_informe']['Row']
export type EstadoPlantillaInforme = Database['public']['Enums']['estado_plantilla_informe']

// --- Estructura áreas → ítems (contenido JSONB de la plantilla) --------------
// Cada ítem se valora SIEMPRE con la escala fija de 3 (conseguido/en_proceso/
// no_iniciado): la escala no se configura por ítem; el editor solo pide el texto.
// `id` es la clave estable del ítem (se preserva al editar; el snapshot del
// informe la usará en F9-2 para las respuestas).
export interface ItemInforme {
  id: string
  texto: string
}

export interface AreaInforme {
  titulo: string
  items: ItemInforme[]
}

export type EstructuraInforme = AreaInforme[]

// --- View model para la UI ---------------------------------------------------
export interface PlantillaInformeItem {
  id: string
  titulo: string
  estado: EstadoPlantillaInforme
  estructura: EstructuraInforme
  archivada_at: string | null
  created_at: string
  updated_at: string
}

// --- Campañas de informe (F9-5) ---------------------------------------------
export type CampanaInformeRow = Database['public']['Tables']['campanas_informe']['Row']
export type EstadoCampanaInforme = Database['public']['Enums']['estado_campana_informe']

/** Una campaña del curso activo (item de la lista de dirección). */
export interface CampanaInformeItem {
  id: string
  periodo: PeriodoInforme
  /** Fecha límite (AAAA-MM-DD); informativa, no bloquea el flujo de F9. */
  fecha_limite: string
  estado: EstadoCampanaInforme
  created_at: string
  updated_at: string
}

/** Campañas del curso activo del centro, con el curso al que pertenecen. */
export interface CampanasCursoActivo {
  cursoId: string
  cursoNombre: string
  campanas: CampanaInformeItem[]
}

/**
 * Aviso consolidado de informes pendientes para el INICIO de la profe (F9-5-2).
 * Una sola línea aunque haya varias campañas abiertas (Q1): `n` suma los informes
 * que le faltan; `fechaLimite` es la **más próxima** entre las campañas con
 * pendientes; `urgente`/`vencida` rigen el color (rojo) según el umbral de 3 días.
 */
export interface CampanaPendientesAviso {
  /** Total de informes pendientes (suma de todas las campañas abiertas). */
  n: number
  /** Fecha límite más próxima (AAAA-MM-DD) entre las campañas con pendientes. */
  fechaLimite: string
  /** A ≤ 3 días naturales de la fecha o ya vencida → urgente (rojo). */
  urgente: boolean
  /** La fecha más próxima ya pasó. */
  vencida: boolean
}

/** Un niño pendiente de informe (matrícula activa sin informe publicado). */
export interface NinoPendiente {
  id: string
  nombre: string
  /** NULL si el niño no tiene primer apellido (`ninos.apellidos` es generada, 20270112120000). */
  apellidos: string | null
}

/** «Nombre Apellidos», sin el apellido cuando es NULL (nunca «Nombre null»). */
export function nombreCompleto(n: { nombre: string; apellidos: string | null }): string {
  return [n.nombre, n.apellidos].filter(Boolean).join(' ')
}

/** Progreso de una aula para la terna (curso, período) de una campaña. */
export interface SeguimientoAula {
  aulaId: string
  aulaNombre: string
  /** Niños con matrícula activa en el aula (denominador). */
  total: number
  /** Niños con informe publicado del período (numerador). */
  publicados: number
  /** Niños con matrícula activa SIN informe publicado (borrador o sin iniciar). */
  pendientes: NinoPendiente[]
}

// --- Informes de evolución (F9-2) -------------------------------------------
export type PeriodoInforme = Database['public']['Enums']['periodo_informe']
export type EstadoInforme = Database['public']['Enums']['estado_informe']
export type ValoracionItem = Database['public']['Enums']['valoracion_item_informe']

/** Los 4 períodos por curso, en orden de presentación. */
export const PERIODOS_INFORME: readonly PeriodoInforme[] = [
  'trimestre_1',
  'trimestre_2',
  'trimestre_3',
  'fin_curso',
]

/** Respuesta por ítem dentro de un informe: valoración (escala de 3) + comentario. */
export interface RespuestaItem {
  valoracion: ValoracionItem
  comentario?: string
}

/** Mapa `{ [item_id]: RespuestaItem }` — el contenido de `informes_evolucion.respuestas`. */
export type RespuestasInforme = Record<string, RespuestaItem>

/** Estado del informe de un niño para un período (en la lista del profe). */
export interface InformePeriodoEstado {
  /** id del informe si ya existe; null = «sin iniciar». */
  id: string | null
  estado: EstadoInforme | null
}

/** Un niño del aula con el estado de su informe por período. */
export interface NinoInformes {
  id: string
  nombre: string
  apellidos: string
  /** Estado por período (clave = período). */
  porPeriodo: Record<PeriodoInforme, InformePeriodoEstado>
}

/** Un aula del profe con sus niños y si el profe puede redactar (coordinadora/profesora). */
export interface AulaInformes {
  id: string
  nombre: string
  puedeRedactar: boolean
  ninos: NinoInformes[]
}

// --- Vista de familia (F9-3): solo informes publicados, agrupados ------------
/** Un informe publicado de un período (item de la lista de familia). */
export interface InformeFamiliaItem {
  id: string
  periodo: PeriodoInforme
  /** Siempre 'publicado' (la familia no ve borradores); se conserva para `fondoInforme`. */
  estado: EstadoInforme
  publicado_at: string | null
}

/** Los informes publicados de un niño en un curso académico concreto. */
export interface CursoInformesFamilia {
  cursoId: string
  /** Nombre del curso (p. ej. «2025-2026»); null si la familia no puede leerlo. */
  cursoNombre: string | null
  /** Informes del curso, ordenados por período. */
  items: InformeFamiliaItem[]
}

/** Un hijo con sus informes publicados agrupados por curso (histórico incluido). */
export interface NinoInformesFamilia {
  ninoId: string
  nombre: string
  apellidos: string
  /** Cursos con informes, del más reciente al más antiguo. */
  cursos: CursoInformesFamilia[]
}

/** Detalle de un informe para rellenar/leer (estructura congelada + respuestas). */
export interface InformeEvolucionDetalle {
  id: string
  /** Centro del informe (la vista de familia lo compara con el centro activo). */
  centro_id: string
  nino_id: string
  nino_nombre: string
  periodo: PeriodoInforme
  estado: EstadoInforme
  estructura_snapshot: EstructuraInforme
  respuestas: RespuestasInforme
  observaciones_generales: string | null
  publicado_at: string | null
  notificado_at: string | null
  /** El usuario actual puede redactar/publicar (coordinadora/profesora o admin). */
  puedeRedactar: boolean
}
