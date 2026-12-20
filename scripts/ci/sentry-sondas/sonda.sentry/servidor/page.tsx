import { connection } from 'next/server'

// Sonda del check de Sentry: un Server Component que lanza en el render. Solo existe en el build de la CI
// (ver scripts/ci/sentry-sondas/LEEME.md).
export default async function Page() {
  await connection()
  throw new Error('sonda-servidor-render')
}
