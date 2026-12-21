import { connection } from 'next/server'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import { Limite } from './Limite'

// Sonda del check de Sentry (scripts/ci/sentry-sondas/LEEME.md; decisión del 2026-12-20, «el digest distinto por
// lectura se mide en el simulacro»): UNA petición con DOS LecturaFallida distintas, una detrás de otra. Next guarda
// los errores de la petición por su `digest`; con uno repetido, la segunda se reportaría como la primera.
async function Lee({ n, tras }: { n: number; tras: number }): Promise<React.ReactNode> {
  await connection()
  await new Promise((r) => setTimeout(r, tras))
  throw new LecturaFallida(`sonda-lectura-${n}`, { message: 'sonda' })
}

export default function Page() {
  return (
    <main>
      <Limite>
        <Lee n={1} tras={0} />
      </Limite>
      <Limite>
        <Lee n={2} tras={200} />
      </Limite>
    </main>
  )
}
