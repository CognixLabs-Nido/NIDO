import { z } from 'zod'

// --- Result pattern (idéntico al resto de features) -------------------------
export type ActionResult<T = void> = { success: true; data: T } | { success: false; error: string }

export function ok<T>(data: T): ActionResult<T> {
  return { success: true, data }
}

export function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

/** Por qué la titular mira lo bloqueado (CHECK de `accesos_datos_bloqueados.motivo_tipo`). */
export const MOTIVOS_TIPO = [
  'agencia_tributaria',
  'juzgado',
  'reclamacion',
  'proteccion_datos',
  'otro',
] as const
export type MotivoTipo = (typeof MOTIVOS_TIPO)[number]

/**
 * Los apartados que devuelve `ver_datos_bloqueados`, en el orden en que se enseñan: la ficha médica
 * del niño de baja (20261211120000) y los de `privado.contenido_bloqueado`.
 */
export const APARTADOS = [
  'ficha_medica',
  'firmas',
  'autorizaciones',
  'consentimientos',
  'acuses_alta',
  'firmas_documentos',
  // 10b-3 (`20270129120000`): la ficha del alta firmada, sin la foto (la foto es de la 10c).
  'firmas_ficha',
  'medicacion_administrada',
  'lecturas_ficha_medica',
  // `20270220120000`: la etiqueta de la familia que se quedó sin nadie, cerrada al purgar al último.
  'etiqueta_familia',
  // `20270221120000`: los datos del titular de un mandato cerrado (los siete; el PDF, con su botón). El mandato,
  // fiscal, sigue a la vista: lo que se cierra son los datos personales de su titular.
  'titular_mandato',
] as const

export const MOTIVO_MIN = 10
export const MOTIVO_MAX = 1000

export const VerDatosBloqueadosSchema = z.object({
  centroId: z.string().uuid(),
  sujetoTipo: z.enum(['nino', 'usuario']),
  sujetoId: z.string().uuid(),
  motivoTipo: z.enum(MOTIVOS_TIPO),
  motivo: z.string().trim().min(MOTIVO_MIN).max(MOTIVO_MAX),
  accion: z.enum(['ver', 'descargar']),
})
export type VerDatosBloqueadosInput = z.infer<typeof VerDatosBloqueadosSchema>

export type Fila = Record<string, unknown>

/** Lo que devuelve `ver_datos_bloqueados`: desde cuándo y las filas de cada apartado. */
export interface ContenidoBloqueado {
  bloqueadoDesde: string | null
  apartados: Record<string, Fila[]>
}

// --- Retención por procedimiento abierto (20261206120000) -------------------

/** Lo que la BD admite por llamada (`privado.retencion_lista`). */
export const RETENCION_MAX_SUJETOS = 1000

const SujetosRetencionSchema = z
  .array(z.object({ tipo: z.enum(['nino', 'usuario']), id: z.string().uuid() }))
  .min(1)
  .max(RETENCION_MAX_SUJETOS)

export const PonerRetencionSchema = z.object({
  centroId: z.string().uuid(),
  sujetos: SujetosRetencionSchema,
  motivoTipo: z.enum(MOTIVOS_TIPO),
  motivo: z.string().trim().min(MOTIVO_MIN).max(MOTIVO_MAX),
})
export type PonerRetencionInput = z.infer<typeof PonerRetencionSchema>

export const QuitarRetencionSchema = z.object({
  centroId: z.string().uuid(),
  sujetos: SujetosRetencionSchema,
  motivo: z.string().trim().min(MOTIVO_MIN).max(MOTIVO_MAX),
})
export type QuitarRetencionInput = z.infer<typeof QuitarRetencionSchema>
