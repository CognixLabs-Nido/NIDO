import { z } from 'zod'

import { horaSchema as horaSchemaComun } from '@/shared/lib/hora'

// --- Helpers ------------------------------------------------------------------
const horaSchema = horaSchemaComun('agenda.validation.hora_invalida')
const fechaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'agenda.validation.fecha_invalida')
const observacionesSchema = z.string().max(500, 'agenda.validation.observaciones_largas')

// --- ENUMs --------------------------------------------------------------------
export const estadoGeneralEnum = z.enum(['bien', 'regular', 'mal', 'mixto'])
export const humorEnum = z.enum(['feliz', 'tranquilo', 'inquieto', 'triste', 'cansado'])
export const momentoComidaEnum = z.enum(['desayuno', 'media_manana', 'comida', 'merienda'])
export const cantidadComidaEnum = z.enum(['todo', 'mayoria', 'mitad', 'poco', 'nada'])
export const tipoBiberonEnum = z.enum(['materna', 'formula', 'agua', 'infusion', 'zumo'])
// El sueño es CUÁNTO ha dormido (decisión de Jose del 2026-12-17): estas cinco, en este orden.
export const cantidadSuenoEnum = z.enum(['nada', 'poco', 'media_siesta', 'casi_toda', 'toda'])
export const tipoDeposicionEnum = z.enum(['pipi', 'caca', 'mixto'])
export const consistenciaDeposicionEnum = z.enum(['normal', 'dura', 'blanda', 'diarrea'])
export const cantidadDeposicionEnum = z.enum(['mucha', 'normal', 'poca'])

export type EstadoGeneral = z.infer<typeof estadoGeneralEnum>
export type Humor = z.infer<typeof humorEnum>
export type MomentoComida = z.infer<typeof momentoComidaEnum>
export type CantidadComida = z.infer<typeof cantidadComidaEnum>
export type TipoBiberon = z.infer<typeof tipoBiberonEnum>
export type CantidadSueno = z.infer<typeof cantidadSuenoEnum>
export type TipoDeposicion = z.infer<typeof tipoDeposicionEnum>
export type ConsistenciaDeposicion = z.infer<typeof consistenciaDeposicionEnum>
export type CantidadDeposicion = z.infer<typeof cantidadDeposicionEnum>

// --- Cabecera (1 por nino/fecha) ---------------------------------------------
export const agendaCabeceraInputSchema = z.object({
  nino_id: z.string().uuid(),
  fecha: fechaSchema,
  estado_general: estadoGeneralEnum.nullable(),
  humor: humorEnum.nullable(),
  observaciones_generales: observacionesSchema.nullable(),
})

export type AgendaCabeceraInput = z.infer<typeof agendaCabeceraInputSchema>

// --- Comida -------------------------------------------------------------------
// Una fila por niño y momento (UNIQUE (agenda_id, momento), 20270302120000): la escriben igual la pantalla
// por niño y el pase rápido, en cada clic. `descripcion` es el comentario de ese momento.
export const comidaInputSchema = z.object({
  momento: momentoComidaEnum,
  cantidad: cantidadComidaEnum,
  descripcion: observacionesSchema.nullable(),
})

export type ComidaInput = z.infer<typeof comidaInputSchema>

// --- Biberón ------------------------------------------------------------------
export const biberonInputSchema = z.object({
  id: z.string().uuid().optional(),
  hora: horaSchema,
  cantidad_ml: z.coerce
    .number()
    .int()
    .min(0, 'agenda.validation.ml_min')
    .max(500, 'agenda.validation.ml_max'),
  tipo: tipoBiberonEnum,
  // Sin `.default`: lo dice la profe (forma (d), 2026-12-03; la columna tampoco tiene DEFAULT desde 20270226120000).
  tomado_completo: z.boolean(),
  observaciones: observacionesSchema.nullable(),
})

export type BiberonInput = z.infer<typeof biberonInputSchema>

// --- Sueño (la siesta del día) --------------------------------------------------
// Una por día (UNIQUE (agenda_id)). La cantidad es lo que se marca de un clic; las horas, si alguien las pone.
export const suenoInputSchema = z
  .object({
    cantidad: cantidadSuenoEnum,
    // Sin la clave, las horas guardadas no se tocan: el pase rápido no las enseña y no las pisa.
    hora_inicio: horaSchema.nullable().optional(),
    hora_fin: horaSchema.nullable().optional(),
    observaciones: observacionesSchema.nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.hora_inicio && v.hora_fin && v.hora_fin <= v.hora_inicio) {
      ctx.addIssue({
        code: 'custom',
        path: ['hora_fin'],
        message: 'agenda.validation.sueno_fin_anterior',
      })
    }
  })

export type SuenoInput = z.infer<typeof suenoInputSchema>

// --- Deposición ---------------------------------------------------------------
export const deposicionInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    hora: horaSchema.nullable(),
    tipo: tipoDeposicionEnum,
    consistencia: consistenciaDeposicionEnum.nullable(),
    cantidad: cantidadDeposicionEnum,
    observaciones: observacionesSchema.nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.tipo === 'pipi' && v.consistencia) {
      ctx.addIssue({
        code: 'custom',
        path: ['consistencia'],
        message: 'agenda.validation.consistencia_solo_caca',
      })
    }
  })

export type DeposicionInput = z.infer<typeof deposicionInputSchema>

// --- Tablas de evento que admiten "marcar como erróneo" -----------------------
// Comidas y siesta no: son una fila por momento y día, y se corrigen marcando otra opción.
export const tablaEventoEnum = z.enum(['biberones', 'deposiciones'])
export type TablaEvento = z.infer<typeof tablaEventoEnum>

// Detecta si un valor de `observaciones` ya tiene el prefijo de anulado.
export const PREFIX_ANULADO = '[anulado] '
export function esAnulado(observaciones: string | null | undefined): boolean {
  return Boolean(observaciones && observaciones.startsWith(PREFIX_ANULADO))
}
