// Sonda del check de Sentry: solo existe en el build de la CI (ver scripts/ci/sentry-sondas/LEEME.md).
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  )
}
