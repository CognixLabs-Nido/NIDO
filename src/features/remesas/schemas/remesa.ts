import { z } from 'zod'

import { eurosACentimos } from '@/shared/lib/format-money'

// Esquemas de la remesa SEPA (B-5). Fuente de verdad de tipos vía z.infer.

export const crearRemesaSchema = z.object({
  anio: z.number().int().min(2024).max(2100),
  mes: z.number().int().min(1).max(12),
  reciboIds: z.array(z.string().uuid()).min(1, 'remesas.validation.sin_recibos'),
})
export type CrearRemesaInput = z.infer<typeof crearRemesaSchema>

/** Añadir recibos a una remesa en borrador, mientras su fichero no se haya generado. */
export const anadirARemesaSchema = z.object({
  remesaId: z.string().uuid(),
  reciboIds: z.array(z.string().uuid()).min(1, 'remesas.validation.sin_recibos'),
})
export type AnadirARemesaInput = z.infer<typeof anadirARemesaSchema>

export const marcarRemesaEnviadaSchema = z.object({
  remesaId: z.string().uuid(),
})
export type MarcarRemesaEnviadaInput = z.infer<typeof marcarRemesaEnviadaSchema>

/** El aviso de reabrir una remesa: lo que se lee antes de confirmar (`resumen_reabrir_remesa`). */
export const leerAvisoReabrirSchema = z.object({
  remesaId: z.string().uuid(),
})
export type LeerAvisoReabrirInput = z.infer<typeof leerAvisoReabrirSchema>

/**
 * Reabrir una remesa (`reabrir_remesa`, `20261227120000`) con el número de recibos y el importe
 * que enseñó el aviso: si la remesa cambió entre medias, la BD no reabre (`remesa_cambiada`).
 */
export const reabrirRemesaSchema = z.object({
  remesaId: z.string().uuid(),
  nRecibos: z.number().int().min(0),
  totalCentimos: z.number().int().min(0),
})
export type ReabrirRemesaInput = z.infer<typeof reabrirRemesaSchema>

/**
 * La fecha de cobro de varios recibos a la vez (`fijar_fecha_cobro_recibos`, `20261214120000`).
 * `fecha` null = sin fecha: el banco lo cobra en cuanto pueda. Sin plazos: el banco ajusta.
 */
export const fijarFechaCobroSchema = z.object({
  centroId: z.string().uuid(),
  reciboIds: z
    .array(z.string().uuid())
    .min(1, 'remesas.validation.sin_recibos')
    .max(1000, 'remesas.validation.demasiados_recibos'),
  fecha: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'remesas.validation.fecha_cobro_invalida')
    // Una fecha que existe. zod pasa por aquí aunque el regex ya haya fallado: sin lanzar.
    .refine((f) => {
      const d = new Date(`${f}T12:00:00Z`)
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f
    }, 'remesas.validation.fecha_cobro_invalida')
    .nullable(),
})
export type FijarFechaCobroInput = z.infer<typeof fijarFechaCobroSchema>

// ─── B-6 devoluciones ────────────────────────────────────────────────────────

const fechaDevolucion = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'remesas.validation.fecha_devolucion_invalida')

/**
 * Registra la devolución de un recibo enviado al banco (PR-2): la fecha que dice el banco (nunca
 * futura ni anterior al envío; lo comprueba la action, y la BD) y los gastos que cobra, 0 si no hay.
 */
export const marcarReciboDevueltoSchema = z.object({
  reciboId: z.string().uuid(),
  fecha: fechaDevolucion,
  gastos_euros: z
    .number({ message: 'remesas.validation.gastos_invalidos' })
    .min(0, 'remesas.validation.gastos_invalidos'),
})
export type MarcarReciboDevueltoInput = z.infer<typeof marcarReciboDevueltoSchema>

/** Formas de un cobro manual que no piden importe: se cobra el recibo entero (PR-1a). */
export const FORMAS_COBRO_DIRECTO = ['efectivo', 'transferencia'] as const

/** Formas que ofrece «Marcar cobrado». El cheque pide su importe y va por su propia action (PR-1b). */
export const FORMAS_COBRO_MANUAL = [...FORMAS_COBRO_DIRECTO, 'cheque_guarderia'] as const

/** Cómo se cobra la diferencia de un cheque menor que el recibo: pasar recibo, efectivo o transferencia. */
export const METODOS_DIFERENCIA = ['sepa', 'efectivo', 'transferencia'] as const

const fechaCobro = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'remesas.validation.fecha_cobro_invalida')
/** Vacía = sin nota (la action la guarda como NULL). */
const notaCobro = z.string().trim().max(500, 'remesas.validation.nota_cobro_larga').optional()

/**
 * Marca un recibo como cobrado manualmente (efectivo/transferencia fuera de SEPA): la forma, la
 * fecha (por defecto hoy, nunca futura; lo comprueba la action) y una nota opcional.
 */
export const marcarCobradoManualSchema = z.object({
  reciboId: z.string().uuid(),
  forma: z.enum(FORMAS_COBRO_DIRECTO),
  fecha: fechaCobro,
  nota: notaCobro,
})
export type MarcarCobradoManualInput = z.infer<typeof marcarCobradoManualSchema>

/**
 * Cobra un recibo con cheque guardería / ticket restaurant (PR-1b): el importe del cheque, la
 * fecha, la nota y, si el cheque es menor que el recibo, cómo se cobra la diferencia. Si es mayor,
 * el sobrante queda pendiente (PR-1c). Que la diferencia lleve método lo comprueba la BD
 * (`cobrar_recibo_con_cheque`), que es la que conoce el total.
 */
export const cobrarConChequeSchema = z.object({
  reciboId: z.string().uuid(),
  importe_euros: z
    .number({ message: 'remesas.validation.importe_cheque_invalido' })
    .positive('remesas.validation.importe_cheque_invalido'),
  fecha: fechaCobro,
  nota: notaCobro,
  metodoDiferencia: z.enum(METODOS_DIFERENCIA).optional(),
})
export type CobrarConChequeInput = z.infer<typeof cobrarConChequeSchema>

/**
 * El formulario de «Marcar cobrado», que conoce el total del recibo: con cheque, el importe es
 * obligatorio y, si es menor, hay que elegir cómo se cobra la diferencia. Si es mayor, el sobrante
 * queda pendiente y se resuelve después (PR-1c). Un recibo sin importe no se cobra con cheque.
 */
export function crearCobroDialogSchema(totalCentimos: number) {
  return z
    .object({
      reciboId: z.string().uuid(),
      forma: z.enum(FORMAS_COBRO_MANUAL),
      fecha: fechaCobro,
      nota: notaCobro,
      importe_euros: z.number({ message: 'remesas.validation.importe_cheque_invalido' }).optional(),
      metodoDiferencia: z.enum(METODOS_DIFERENCIA).optional(),
    })
    .superRefine((v, ctx) => {
      if (v.forma !== 'cheque_guarderia') return
      const importe = v.importe_euros
      if (importe === undefined || !Number.isFinite(importe) || importe <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['importe_euros'],
          message: 'remesas.validation.importe_cheque_invalido',
        })
        return
      }
      const centimos = eurosACentimos(importe)
      if (totalCentimos <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['importe_euros'],
          message: 'remesas.errors.recibo_sin_importe',
        })
      } else if (centimos < totalCentimos && !v.metodoDiferencia) {
        ctx.addIssue({
          code: 'custom',
          path: ['metodoDiferencia'],
          message: 'remesas.validation.falta_metodo_diferencia',
        })
      }
    })
}
export type CobroDialogInput = z.infer<ReturnType<typeof crearCobroDialogSchema>>

/**
 * Las salidas de una devolución: volver a pasarla por el banco (re-giro por total + gastos),
 * cobrarla en efectivo o por transferencia (PR-2), o arrastrarla al siguiente recibo de la familia
 * como una línea por total + gastos (PR-14).
 */
export const SALIDAS_DEVOLUCION = [
  'banco',
  'efectivo',
  'transferencia',
  'siguiente_recibo',
] as const
export type SalidaDevolucion = (typeof SALIDAS_DEVOLUCION)[number]

/** Las salidas que cobran la devolución en mano: piden la fecha del cobro y admiten nota. */
export function salidaConCobro(salida: SalidaDevolucion): boolean {
  return salida === 'efectivo' || salida === 'transferencia'
}

/**
 * Resuelve una devolución, una sola vez (`resolver_devolucion`). Efectivo y transferencia piden la
 * fecha del cobro y admiten nota; el banco y el siguiente recibo no piden nada más.
 */
export const resolverDevolucionSchema = z
  .object({
    reciboId: z.string().uuid(),
    salida: z.enum(SALIDAS_DEVOLUCION, { message: 'remesas.validation.salida_requerida' }),
    fecha: fechaCobro.optional(),
    nota: notaCobro,
  })
  .superRefine((v, ctx) => {
    if (salidaConCobro(v.salida) && !v.fecha) {
      ctx.addIssue({
        code: 'custom',
        path: ['fecha'],
        message: 'remesas.validation.fecha_cobro_invalida',
      })
    }
  })
export type ResolverDevolucionInput = z.infer<typeof resolverDevolucionSchema>

// Config del acreedor. CID obligatorio; BIC opcional (8 u 11); IBAN opcional al
// editar (vacío = preservar el cifrado existente), con longitud SEPA si se aporta.
export const datosAcreedorSchema = z.object({
  identificador_acreedor: z
    .string()
    .trim()
    .min(8, 'remesas.validation.cid_invalido')
    .max(35, 'remesas.validation.cid_invalido'),
  bic_acreedor: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || v.length === 8 || v.length === 11,
      'remesas.validation.bic_invalido'
    ),
  iban: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || (v.length >= 15 && v.length <= 34),
      'remesas.validation.iban_invalido'
    ),
})
export type DatosAcreedorInput = z.infer<typeof datosAcreedorSchema>
