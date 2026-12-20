// Sonda del check de Sentry: un route handler que lanza. Solo existe en el build de la CI
// (ver scripts/ci/sentry-sondas/LEEME.md).
export async function GET(): Promise<Response> {
  throw new Error('sonda-route-handler')
}
