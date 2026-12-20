'use client'

import { useState } from 'react'

import { rechazoEsFalloDelPrograma, tieneDigest } from '@/shared/lib/lectura-fallida'

import { accionQueNoLee, accionQueRevienta } from './acciones'

// Sonda del cartel: solo existe en el build de Pantallas (scripts/ci/cartel-sondas/LEEME.md). Pinta lo que decide
// la regla de NinoAgendaCard con el rechazo de verdad, y si traía `digest`.
export function Sonda() {
  const [resultado, setResultado] = useState('')
  const probar = (accion: () => Promise<string>) => () => {
    setResultado('')
    accion().then(
      () => setResultado('resuelta'),
      (e: unknown) =>
        setResultado(
          `${rechazoEsFalloDelPrograma(e) ? 'programa' : 'lectura'} digest:${tieneDigest(e) ? 'si' : 'no'}`
        )
    )
  }
  return (
    <main>
      <button type="button" onClick={probar(accionQueRevienta)}>
        revienta
      </button>
      <button type="button" onClick={probar(accionQueNoLee)}>
        no-lee
      </button>
      <output data-testid="sonda-resultado">{resultado}</output>
    </main>
  )
}
