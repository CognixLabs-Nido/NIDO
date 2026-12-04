import { eurosACentimos } from '@/shared/lib/format-money'

import { admiteServicio, type ConceptoCobroInput } from '../schemas/concepto-cobro'

/**
 * F-4-0 — Traduce el input del formulario (euros/%) a las columnas del modelo único
 * de `conceptos_cobro`. Aplica las MISMAS reglas que el CHECK `conceptos_cobro_modelo_valor`:
 *  · fijo → importe_centimos (porcentaje_bp NULL) ; porcentaje → porcentaje_bp (importe NULL).
 *  · servicio si diario, o si es un mensual de cobro fijo por niño (PR-4); NULL en el resto.
 *  · concepto_base_id solo en un descuento (signo=−1): obligatorio si es porcentual, opcional
 *    si es fijo (PR-8); NULL en un cobro.
 *  · un diario es siempre automático: el día suelto lo tienen todos y el parte decide (CHECK
 *    `conceptos_cobro_diario_automatico`).
 * Devuelve las columnas comunes a INSERT y UPDATE (sin centro_id, que solo va en INSERT).
 */
/** Fuera del diario la aplicación la elige Dirección y el esquema la exige; sin ella no se inventa. */
function aplicacionElegida(input: ConceptoCobroInput): 'automatico' | 'manual' {
  if (input.aplicacion == null) throw new Error('buildConceptoRow: aplicación sin elegir')
  return input.aplicacion
}

export function buildConceptoRow(input: ConceptoCobroInput) {
  const esFijo = input.tipo_valor === 'fijo'
  return {
    nombre: input.nombre,
    tipo_concepto: input.tipo_concepto,
    signo: input.signo,
    ambito: input.ambito,
    // F-1: 'automatico' entra en proponer_asignaciones; 'manual' solo asignación a mano.
    aplicacion: input.tipo_concepto === 'diario' ? 'automatico' : aplicacionElegida(input),
    tipo_valor: input.tipo_valor,
    importe_centimos:
      esFijo && input.importe_euros != null ? eurosACentimos(input.importe_euros) : null,
    // Porcentaje de la UI (%) → basis points (10% → 1000). Redondeo entero (bp es integer).
    porcentaje_bp: !esFijo && input.porcentaje != null ? Math.round(input.porcentaje * 100) : null,
    servicio: admiteServicio(input) ? input.servicio : null,
    concepto_base_id: input.signo === -1 ? input.concepto_base_id : null,
    activo: input.activo,
    // B1-2: el precio por año solo aplica a conceptos por niño; en ámbito familia el motor
    // cae a la base → se fuerza a false (coherencia app, espejo del nulling de servicio).
    tarifa_por_anio_nacimiento:
      input.ambito === 'familia' ? false : input.tarifa_por_anio_nacimiento,
  }
}
