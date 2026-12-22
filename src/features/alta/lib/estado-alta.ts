/**
 * F11-G — modelo del wizard de alta del tutor. Cada paso persiste por su cuenta (guardable y
 * reanudable). El paso `cuenta` (creación de la cuenta del tutor 1) vive en `/invitation/[token]`
 * (pre-login); del paso 2 en adelante el MISMO wizard corre en `/alta/[ninoId]` ya autenticado
 * (arquitectura A). Por eso en `/alta` el paso `cuenta` queda inalcanzable (`PASO_MIN_AUTENTICADO`).
 *
 * El orden es el de la decisión del 2026-12-21 (el orden de las pantallas del alta): cuenta,
 * documentos del centro, datos del menor, pedagógicos e idiomas, familia, tutor 1, tutor 2, salud y
 * emergencias, servicios, gastos de gestión, SEPA y firma. Hasta entonces el 2 era «Acuses» (los
 * documentos y una nota de privacidad repetida), el menor era una sola pantalla y la ficha médica iba
 * en dos (`medico` y `emergencia`).
 *
 * El último paso es `firma` (10b-2): firmar la ficha cierra el alta.
 */
export const PASOS_ALTA = [
  'cuenta',
  // Sale solo si el niño tiene algún documento del centro (decisión del 2026-12-21).
  'documentos',
  'menor',
  'pedagogicos',
  'familia',
  'tutor1',
  'tutor2',
  'salud',
  // Fase 8b: la petición de servicios, solo si el centro ofrece alguno en Cuotas.
  'servicios',
  // Fase 9: los gastos de gestión, solo si el curso del alta tiene importe.
  'gastos',
  // Sin CID del centro no se firma ningún mandato (0c).
  'sepa',
  'firma',
] as const

export type PasoAlta = (typeof PASOS_ALTA)[number]

/**
 * En `/alta` (post-login) el primer paso navegable es el que va detrás de `cuenta`, que es siempre el
 * primero: `documentos` o, sin documentos, `menor`. Es un índice sobre los pasos de ESE alta
 * (`pasosAlta`), no sobre `PASOS_ALTA`. El wizard SIEMPRE arranca aquí: no se guarda en ningún sitio
 * en qué paso se quedó nadie, cada pantalla se rellena con lo guardado y es el cierre quien exige la
 * completitud. Por eso cambiar el orden no deja colgada un alta a medias.
 *
 * NOTA — hubo un heurístico de "reanudación" (`pasoInicialAlta`) que saltaba a la ficha médica según
 * identidad + acuse médico. Se retiró: como el alta nace con la identidad ya cargada
 * (`invitar-al-alta` fija nombre/apellidos/fecha), el salto se disparaba en la PRIMERA entrada y el
 * tutor se saltaba documentos, menor y tutor (normas, imagen, documentos).
 */
export const PASO_MIN_AUTENTICADO = 1

/** Lo que decide qué pasos tiene un alta; las dos páginas del alta lo pasan al wizard. */
export interface CondicionesPasosAlta {
  /** Sin CID del centro no se firma ningún mandato (0c, 2026-11-04): sin paso `sepa`. */
  centroTieneCid: boolean
  /** Sin ningún concepto de servicio en Cuotas, sin paso `servicios` (fase 8b). */
  centroTieneServicios: boolean
  /** Sin importe de gastos de gestión para el curso del alta, sin paso `gastos` (fase 9). */
  cursoTieneGastos: boolean
  /** Sin ningún documento del centro para el niño, sin paso `documentos` (2026-12-21). */
  centroTieneDocumentos: boolean
}

/**
 * Los pasos del alta de un niño. El último es siempre `firma`, que cierra el alta al firmar: la
 * familia con el dedo (10b-2) y, en el alta en papel, Dirección registra la firma del tutor legal que
 * firmó el papel (10b-3).
 */
export function pasosAlta(c: CondicionesPasosAlta): readonly PasoAlta[] {
  return PASOS_ALTA.filter(
    (p) =>
      (p !== 'sepa' || c.centroTieneCid) &&
      (p !== 'servicios' || c.centroTieneServicios) &&
      (p !== 'gastos' || c.cursoTieneGastos) &&
      (p !== 'documentos' || c.centroTieneDocumentos)
  )
}
