import { after } from 'next/server'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { contestar } from '@/lib/app-movil/ruta'
import { conSesionDeLaApp, tokenDeLaCabecera } from '@/lib/app-movil/sesion'
import { escrituraSecundariaFallida } from '@/shared/lib/tras-escritura'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Salir desde la app: lo mismo que `signOut` de la web (la misma llamada a Auth, y si Auth no contesta, a Sentry y un
 * reintento de revocar después de responder). La app borra su sesión del dispositivo pase lo que pase, como la web
 * borra sus cookies: lo que se pide al pulsar «Salir» es que en ese dispositivo no quede la sesión. Por eso contesta
 * siempre que sí.
 */
export async function POST(request: Request): Promise<Response> {
  const token = tokenDeLaCabecera(request.headers.get('authorization'))
  if (!token) return contestar({ success: true, data: null })
  await conSesionDeLaApp({ token, centroId: null, perfil: null, memoria: new Map() }, async () => {
    const supabase = await createClient()
    const { error } = await supabase.auth.signOut()
    if (error) {
      // aviso: la sesión ya no está en el dispositivo; lo que queda vivo (el refresh token en el servidor, hasta que
      // caduque) solo lo puede revocar quien opera, y lo ve en Sentry.
      escrituraSecundariaFallida('app: salir: GoTrue no revocó la sesión', error)
      after(async () => {
        const { error: errReintento } = await createServiceRoleClient().auth.admin.signOut(token)
        // aviso: el dispositivo ya no la tiene; el refresh token sigue válido hasta que caduque, y solo quien opera
        // puede revocarlo.
        if (errReintento)
          escrituraSecundariaFallida('app: salir: el reintento de revocar tampoco', errReintento)
      })
    }
  })
  return contestar({ success: true, data: null })
}
