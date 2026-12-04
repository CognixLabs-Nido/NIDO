import { z } from 'zod'

// F-4-0: catálogo de conceptos con MODELO ÚNICO de valor. Un concepto es:
//  · signo   (+1 cobro / −1 descuento)
//  · tipo_valor ('fijo' → importe en euros ; 'porcentaje' → % con 2 decimales)
//  · tipo_concepto (mensual/diario/esporadico = periodicidad; el ENUM se mantiene)
//  · ambito  (nino/familia) ; servicio (comedor/matinera/vespertina): obligatorio si diario;
//    opcional en un mensual que sea cobro fijo por niño (PR-4: quien tiene ese mensual no paga
//    los días del servicio). Ver `admiteServicio`.
//  · concepto_base_id: el concepto sobre el que se calcula un descuento porcentual (1:1).
//    Siempre en un descuento porcentual; opcional en uno fijo, para que una familia pueda
//    elegir porcentaje en su asignación (PR-8). Un cobro no la lleva.
// La UI trabaja en EUROS/% ; la action convierte a céntimos/basis points.
export const TIPOS_CONCEPTO = ['mensual', 'diario', 'esporadico'] as const
export const SERVICIOS_DIARIOS = ['comedor', 'matinera', 'vespertina'] as const
export const SIGNOS = [1, -1] as const
export const TIPOS_VALOR = ['fijo', 'porcentaje'] as const
export const AMBITOS = ['nino', 'familia'] as const
// Cómo se asigna el concepto (F-1): 'automatico' → proponer_asignaciones lo siembra a
// todos (niño → alumnos activos; familia → familias; descuento → familias con 2+ hijos);
// 'manual' → no se propone, la directora lo asigna a mano. Sin valor de partida (2026-12-03, la
// forma (d)): ni el formulario ni la columna lo ponen; lo elige Dirección. En un diario no se pregunta:
// es siempre automático (CHECK `conceptos_cobro_diario_automatico`), y la pantalla lo dice.
export const APLICACIONES = ['automatico', 'manual'] as const

/**
 * PR-4: ¿puede este concepto llevar servicio? El diario siempre (lo exige). Un mensual solo si
 * es un cobro fijo por niño, que es lo único que el motor cobra por niño cada mes: entonces el
 * servicio dice de qué es la cuota, y el motor no cobra los días de ese servicio a quien la
 * tiene. Mismas reglas que el CHECK `conceptos_cobro_modelo_valor`.
 */
export function admiteServicio(v: {
  tipo_concepto: (typeof TIPOS_CONCEPTO)[number]
  signo: number
  tipo_valor: (typeof TIPOS_VALOR)[number]
  ambito: (typeof AMBITOS)[number]
}): boolean {
  if (v.tipo_concepto === 'diario') return true
  return (
    v.tipo_concepto === 'mensual' && v.signo === 1 && v.tipo_valor === 'fijo' && v.ambito === 'nino'
  )
}

// Importe fijo en euros (nullable). El input vacío manda null; NaN no pasa .min(0).
const importeEurosField = z
  .number({ message: 'conceptos_cobro.validation.precio_invalido' })
  .min(0, 'conceptos_cobro.validation.precio_negativo')
  .max(100000, 'conceptos_cobro.validation.precio_largo')
  .nullable()

// Porcentaje en % (0–100, hasta 2 decimales). La action lo convierte a basis points.
const porcentajeField = z
  .number({ message: 'conceptos_cobro.validation.porcentaje_invalido' })
  .min(0, 'conceptos_cobro.validation.porcentaje_negativo')
  .max(100, 'conceptos_cobro.validation.porcentaje_largo')
  .nullable()

export const conceptoCobroSchema = z
  .object({
    nombre: z
      .string()
      .trim()
      .min(1, 'conceptos_cobro.validation.nombre_requerido')
      .max(120, 'conceptos_cobro.validation.nombre_largo'),
    signo: z.union([z.literal(1), z.literal(-1)], {
      message: 'conceptos_cobro.validation.signo_invalido',
    }),
    tipo_valor: z.enum(TIPOS_VALOR, { message: 'conceptos_cobro.validation.tipo_valor_invalido' }),
    tipo_concepto: z.enum(TIPOS_CONCEPTO, {
      message: 'conceptos_cobro.validation.tipo_invalido',
    }),
    ambito: z.enum(AMBITOS, { message: 'conceptos_cobro.validation.ambito_invalido' }),
    // Opcional solo porque en un diario no se pregunta; fuera del diario la exige el refine (c2).
    aplicacion: z
      .enum(APLICACIONES, {
        message: 'conceptos_cobro.validation.aplicacion_invalido',
      })
      .optional(),
    importe_euros: importeEurosField,
    porcentaje: porcentajeField,
    servicio: z.enum(SERVICIOS_DIARIOS).nullable(),
    // Concepto base del descuento porcentual (uuid del catálogo). Nullable.
    concepto_base_id: z.string().uuid().nullable(),
    activo: z.boolean(),
    // B1-2: el precio unitario se resuelve por año de nacimiento del niño (tabla
    // tarifa_concepto_anio). Solo tiene sentido en conceptos por niño; en ámbito familia
    // el motor cae a la base, así que buildConceptoRow lo fuerza a false en ese caso.
    tarifa_por_anio_nacimiento: z.boolean(),
  })
  .superRefine((v, ctx) => {
    // (c2) la aplicación la elige Dirección, salvo en un diario (siempre automático).
    if (v.tipo_concepto !== 'diario' && v.aplicacion == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['aplicacion'],
        message: 'conceptos_cobro.validation.aplicacion_invalido',
      })
    }
    // (a) valor: fijo ⇒ importe ; porcentaje ⇒ porcentaje. Exclusivos.
    if (v.tipo_valor === 'fijo' && v.importe_euros == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['importe_euros'],
        message: 'conceptos_cobro.validation.importe_requerido',
      })
    }
    if (v.tipo_valor === 'porcentaje' && v.porcentaje == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['porcentaje'],
        message: 'conceptos_cobro.validation.porcentaje_requerido',
      })
    }
    // (b) periodicidad: diario ⇒ servicio. En un mensual es opcional (admiteServicio) y
    // buildConceptoRow lo anula donde no cabe; el esporádico no lleva.
    if (v.tipo_concepto === 'diario' && v.servicio == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['servicio'],
        message: 'conceptos_cobro.validation.servicio_requerido',
      })
    }
    // (c) base: descuento porcentual ⇒ exige concepto base; descuento fijo ⇒ opcional (PR-8:
    // con base, una familia puede elegir porcentaje); cobro ⇒ no lleva.
    const esDescuentoPorcentual = v.signo === -1 && v.tipo_valor === 'porcentaje'
    if (esDescuentoPorcentual && v.concepto_base_id == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['concepto_base_id'],
        message: 'conceptos_cobro.validation.concepto_base_requerido',
      })
    }
    if (v.signo !== -1 && v.concepto_base_id != null) {
      ctx.addIssue({
        code: 'custom',
        path: ['concepto_base_id'],
        message: 'conceptos_cobro.validation.concepto_base_no_permitido',
      })
    }
  })

export type ConceptoCobroInput = z.infer<typeof conceptoCobroSchema>
