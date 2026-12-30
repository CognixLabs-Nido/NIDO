import type { Database } from '@/types/db'

export type ActionResult<T = void> = { success: true; data: T } | { success: false; error: string }

export function ok<T>(data: T): ActionResult<T> {
  return { success: true, data }
}

export function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

// --- Database row types ------------------------------------------------------
export type AutorizacionRow = Database['public']['Tables']['autorizaciones']['Row']
export type AutorizacionInsert = Database['public']['Tables']['autorizaciones']['Insert']
export type FirmaRow = Database['public']['Tables']['firmas_autorizacion']['Row']
export type FirmaInsert = Database['public']['Tables']['firmas_autorizacion']['Insert']
export type AdministracionRow = Database['public']['Tables']['administraciones_medicacion']['Row']
export type TipoAutorizacion = Database['public']['Enums']['tipo_autorizacion']
export type AutorizacionEstado = Database['public']['Enums']['autorizacion_estado']
export type AutorizacionAmbito = Database['public']['Enums']['autorizacion_ambito']
export type FirmaDecision = Database['public']['Enums']['firma_decision']
export type PoliticaFirmantes = Database['public']['Enums']['politica_firmantes']
export type TipoVinculo = Database['public']['Enums']['tipo_vinculo']

/**
 * Las plantillas legales (el consentimiento de imagen): las crea y las edita la admin del centro
 * (`es_responsable` en la BD, PR 1 del modelo de roles); enviarlas a un aula o al centro es de
 * Dirección. Las de recogida y medicación son de Dirección. Las normas de régimen interno lo fueron
 * hasta el 4b-3 (2026-11-06): ahora son un documento del centro, y el tipo ya no existe.
 */
export const TIPOS_PLANTILLA_DE_LA_ADMIN: ReadonlyArray<TipoAutorizacion> = [
  'autorizacion_imagenes',
]

/** ¿Es una plantilla legal, que solo toca la admin del centro? */
export function esPlantillaDeLaAdmin(a: { es_plantilla: boolean; tipo: TipoAutorizacion }) {
  return a.es_plantilla && TIPOS_PLANTILLA_DE_LA_ADMIN.includes(a.tipo)
}

// --- View models para la UI --------------------------------------------------

/** Estado de firma resultante de un niño dentro de una autorización. */
export type EstadoFirmaNino = 'firmado' | 'pendiente' | 'rechazado' | 'revocado' | 'parcial'

/** Persona autorizada a recoger (recogida, F8). DNI laxo; foto del DNI en F10-3. */
export interface PersonaAutorizada {
  nombre: string
  dni: string
  parentesco?: string
}

/**
 * Referencia a un adjunto sobre Storage atado a la firma (`firmas.datos.adjuntos`,
 * F10-3). En recogida: la **foto del DNI** de una persona autorizada. Se incluye en
 * `datos` al firmar → queda **atado al `texto_hash`**. `metadata.dni` lo enlaza con
 * la persona de la lista. **No** usa la tabla `media` (P-media-reuso).
 */
export interface AdjuntoFirma {
  bucket: string
  path: string
  hash: string
  metadata?: { tipo: 'dni_recogida'; dni?: string }
}

/** Persona autorizada con su foto de DNI opcional (estado del editor, F10-3). */
export interface PersonaAutorizadaEdit extends PersonaAutorizada {
  /** Adjunto del DNI ya subido (ruta+hash); se pliega a `datos.adjuntos` al firmar. */
  dni_adjunto?: AdjuntoFirma
  /** Enlace firmado del DNI subido, solo para el preview en el formulario. */
  dni_url?: string | null
}

/** Adjunto de DNI ya firmado, con enlaces para mostrar (vista detalle). */
export interface AdjuntoDniFirmado {
  /** DNI de la persona a la que pertenece (enlace con la lista). */
  dni?: string
  url: string | null
  urlMiniatura: string | null
}

/** Campos estructurados de una medicación (F8-3a). Adjunto/receta → F10. */
export interface MedicacionDatos {
  medicamento: string
  dosis: string
  via?: string
  pauta: string
  fecha_inicio: string
  fecha_fin: string
}

/** Una firma efectiva (última fila por firmante) para mostrar en el roster. */
export interface FirmaVigente {
  firmante_id: string
  firmante_nombre: string
  rol_firmante: TipoVinculo
  decision: FirmaDecision
  firmado_at: string
}

/** Un firmante requerido por la política, con su decisión vigente (o pendiente). */
export interface FirmanteRequerido {
  firmante_id: string
  firmante_nombre: string
  rol_firmante: TipoVinculo
  /** `null` = aún no se ha pronunciado (pendiente). */
  decision: FirmaDecision | null
  firmado_at: string | null
}

/** Fila del roster por niño: firmantes requeridos + estado agregado calculado. */
export interface RosterFirmaNino {
  nino_id: string
  nino_nombre: string
  estado: EstadoFirmaNino
  firmantes: FirmanteRequerido[]
}

/** Autorización tal y como la consume la lista. */
export interface AutorizacionItem {
  id: string
  tipo: TipoAutorizacion
  titulo: string
  estado: AutorizacionEstado
  texto_definitivo: boolean
  evento_id: string | null
  nino_id: string | null
  /** true = formato durable del catálogo (no firmable). false = instancia firmable. */
  es_plantilla: boolean
  /** Audiencia de la instancia (niño/aula/centro); null en plantillas y salida. */
  ambito: AutorizacionAmbito | null
  vigencia_desde: string | null
  vigencia_hasta: string | null
  created_at: string
  /** Solo en la vista familia: estado de firma del niño del tutor. */
  estado_firma?: EstadoFirmaNino
}

/** Plantilla durable del catálogo (es_plantilla=true) tal y como la consume la lista. */
export interface PlantillaCatalogoItem {
  id: string
  tipo: TipoAutorizacion
  titulo: string
  estado: AutorizacionEstado
  texto_definitivo: boolean
}

/** Plantilla publicada (tipo A) seleccionable en la acción «Enviar». */
export interface PlantillaEnviableItem {
  id: string
  tipo: TipoAutorizacion
  titulo: string
}

/**
 * Una administración de medicación para la lista del registro (F8-3b).
 * `confirmado_por` null = pendiente de confirmación por un 2.º staff distinto.
 */
export interface AdministracionItem {
  id: string
  administrado_por: string
  administrado_por_nombre: string
  administrado_en: string
  medicamento: string
  dosis: string
  notas: string | null
  confirmado_por: string | null
  confirmado_por_nombre: string | null
  confirmado_at: string | null
}

/** Detalle de una autorización + su roster por niño (filtrado por RLS). */
export interface AutorizacionDetalle {
  id: string
  /** Centro de la autorización (la vista de familia lo compara con el centro activo). */
  centro_id: string
  tipo: TipoAutorizacion
  titulo: string
  texto: string
  texto_version: string
  texto_definitivo: boolean
  estado: AutorizacionEstado
  firmantes_requeridos: PoliticaFirmantes
  evento_id: string | null
  nino_id: string | null
  /** El aula de una autorización de ámbito aula (patrón A), o `null`. */
  aula_id: string | null
  /** true = formato del catálogo (no firmable; se envía a una audiencia). */
  es_plantilla: boolean
  /** Audiencia de la instancia (niño/aula/centro); null en plantillas y salida. */
  ambito: AutorizacionAmbito | null
  /** Instancia A/B2 → la plantilla de la que deriva; null en plantillas/salida/legacy. */
  plantilla_id: string | null
  vigencia_desde: string | null
  vigencia_hasta: string | null
  /** ¿Es firmable AHORA? (publicada + texto_definitivo + dentro de vigencia; las plantillas NO). */
  firmable: boolean
  /** El usuario actual creó la autorización (gatea editar/publicar/anular junto a esAdmin). */
  es_autor: boolean
  roster: RosterFirmaNino[]
  /**
   * Recogida: lista de personas de la firma VIGENTE (la más reciente de las que siguen
   * `firmado`; vacía si la familia revocó o rechazó). Ver `firmaConDatosVigente`.
   */
  personas_vigentes?: PersonaAutorizada[]
  /** Recogida: fotos de DNI de la firma vigente, firmadas para mostrar (F10-3). */
  adjuntos_recogida?: AdjuntoDniFirmado[]
  /** Medicación: campos de la firma vigente (null si la familia revocó o rechazó). */
  medicacion_vigente?: MedicacionDatos | null
  /** Recogida/medicación: ¿el hash de la firma vigente cuadra con texto+datos? `null` si no hay firma vigente. */
  integridad_ok?: boolean | null
  /**
   * Recogida/medicación: estado de firma del niño de la instancia (el del roster). Con
   * `revocado`/`rechazado` la pantalla avisa de que NO hay autorización vigente en vez
   * de dejar el hueco en blanco.
   */
  estado_firma_nino?: EstadoFirmaNino
  /**
   * Recogida: el niño, cuando quien mira no lo ve en el roster (la profe de otra aula, 2026-11-21:
   * cualquier profe del centro consulta la recogida en la puerta). Sale de `nombres_de_recogidas`,
   * solo a través de su recogida. `null` si la base no lo da (el niño sin matrícula activa).
   */
  nino_recogida?: { nombre: string; apellidos: string | null } | null
}
