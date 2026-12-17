import { logger } from './logger'

/**
 * Para las escrituras «de fondo» que la pantalla lanza sin esperar (marcar visto/leído, guardar la vista
 * preferida). Antes iban con `void accion()`: si no se guardaba, nadie se enteraba. Medido el 2026-12-17: en
 * las 8, la pantalla NO da el guardado por hecho (el aviso sigue, el contador no baja), así que basta con
 * que el fallo quede registrado. Sin texto nuevo en pantalla (decisión del usuario del 2026-12-17).
 */
export function registrarSiFalla(
  etiqueta: string,
  escritura: Promise<{ success: boolean; error?: string }>
): Promise<{ success: boolean; error?: string } | null> {
  return escritura.then(
    (r) => {
      if (!r.success) logger.warn(`${etiqueta}: no se guardó`, r.error)
      return r
    },
    (e: unknown) => {
      logger.warn(`${etiqueta}: lanzó`, e instanceof Error ? e.name : String(e))
      return null
    }
  )
}
