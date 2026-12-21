import { connection } from 'next/server'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// Sonda del cartel: solo existe en el build de Pantallas (scripts/ci/cartel-sondas/LEEME.md).
export default async function Page() {
  await connection()
  throw new LecturaFallida('sonda-cartel', { message: 'sonda' })
}
