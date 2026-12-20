import { connection } from 'next/server'

import { LimiteSeccion } from '@/shared/components/LimiteSeccion'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// Sonda del cartel: solo existe en el build de Pantallas (scripts/ci/cartel-sondas/LEEME.md).
async function Revienta(): Promise<React.ReactNode> {
  await connection()
  throw new LecturaFallida('sonda-cartel-seccion', { message: 'sonda' })
}

export default function Page() {
  return (
    <main>
      <p data-testid="sonda-al-lado">la sonda sigue</p>
      <LimiteSeccion>
        <Revienta />
      </LimiteSeccion>
    </main>
  )
}
