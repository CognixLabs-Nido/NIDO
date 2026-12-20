import * as Sentry from '@sentry/nextjs'

import { esLecturaFallida, tieneDigest } from '@/shared/lib/lectura-fallida'

/**
 * Lo que recoge un límite de error de React (`LimiteSeccion`, el `error.tsx` común) ya no es un error
 * «no capturado»: React lo da por manejado y el SDK del navegador no se entera. Sin esta llamada, un fallo
 * del navegador dentro de un límite no llega a Sentry (medido con el receptor falso, 19-12-2026: un error
 * suelto llegaba y el mismo error dentro de `LimiteSeccion` o de un `error.tsx` no).
 *
 * Un error que trae `digest` nació en el SERVIDOR: Next lo manda al navegador sin el mensaje y ya lo
 * capturó `onRequestError` donde se lanzó. Capturarlo aquí lo contaría dos veces. La excepción es una
 * `LecturaFallida` lanzada en el NAVEGADOR: también trae `digest` (el suyo, el de las lecturas), pero conserva
 * su tipo, y nadie la ha mandado todavía. Una del servidor llega sin el tipo, solo con el `digest`.
 */
export function capturarFalloDeLimite(error: unknown): void {
  if (tieneDigest(error) && !esLecturaFallida(error)) return
  Sentry.captureException(error)
}
