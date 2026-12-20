import { connection } from 'next/server'

// Sonda del cartel: solo existe en el build de Pantallas (scripts/ci/cartel-sondas/LEEME.md).
export default async function Page() {
  await connection()
  throw new TypeError('sonda-cartel-crash')
}
