'use client'

import { useEffect } from 'react'

import { seVeComoLectura } from '@/shared/lib/lectura-fallida'
import { capturarFalloDeLimite } from '@/shared/lib/sentry/capturar-fallo-de-limite'

import { FalloDelPrograma } from './FalloDelPrograma'
import { NoSePudoLeer } from './NoSePudoLeer'

/**
 * El `error.tsx` común (censo C, 2026-11-25): lo que se ve cuando una página no se pudo leer. Va en cada
 * sección con layout (teacher, family, admin…), para que la navegación de la sección siga a la vista; el
 * de la raíz de `[locale]` recoge el resto. «Reintentar» vuelve a renderizar la página. El fallo nacido en
 * el navegador se manda a Sentry desde aquí; el del servidor ya lo mandó `onRequestError` donde se lanzó.
 *
 * Solo una LECTURA pinta «no se ha podido leer» (decisión del 2026-12-20, «un crash no se ve como una lectura
 * fallida»): lo demás es un fallo del programa y lleva su propio cartel, con «Recargar» (`FalloDelPrograma`).
 */
export function ErrorDeSeccion({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    capturarFalloDeLimite(error)
  }, [error])

  if (!seVeComoLectura(error)) return <FalloDelPrograma alcance="pagina" />
  return <NoSePudoLeer alcance="pagina" reintentar={reset} />
}
