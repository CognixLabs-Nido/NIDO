import * as Sentry from '@sentry/react-native'

/**
 * Sentry de la app, en su PROPIO proyecto (plan de la app, PR 1: «Sentry en un proyecto aparte»): su DSN llega al
 * construir la app (`EXPO_PUBLIC_SENTRY_DSN`); sin él no se inicia y no sale nada. Sin datos personales: ni IP ni
 * cabeceras (`sendDefaultPii: false`), como el de la web.
 */
export function iniciarSentry(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN
  if (!dsn) return
  Sentry.init({ dsn, sendDefaultPii: false, tracesSampleRate: 0 })
}
