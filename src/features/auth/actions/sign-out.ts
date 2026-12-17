'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { after } from 'next/server'

import { COOKIE_CENTRO_ACTIVO } from '@/features/centros/contexto/cookie'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { escrituraSecundariaFallida } from '@/shared/lib/tras-escritura'

import { esCookieDeSesion } from '../lib/cookies-de-sesion'

/**
 * Cierra la sesión. Si GoTrue no contesta (2026-12-17, decisión de Jose, opción A), `auth-js` devuelve el error SIN
 * quitar la sesión (GoTrueClient `_signOut`, 2.105.4), y antes se redirigía al login igual: la persona veía el login,
 * creía haber salido, y en una tablet compartida quien la cogiera después entraba con su sesión. Ahora se borran las
 * cookies de sesión de este dispositivo y el fallo va a Sentry, sin texto nuevo: lo que se pide al pulsar «cerrar
 * sesión» es que en ese dispositivo no quede la sesión.
 *
 * Lo que queda vivo: el refresh token sigue siendo válido en el servidor hasta que caduque, aunque sin la cookie nadie
 * lo tiene. Se reintenta UNA vez revocarlo en el servidor después de responder (`after`), sin bloquear la salida;
 * si tampoco sale, va a Sentry.
 */
export async function signOut(locale: string = 'es'): Promise<never> {
  const supabase = await createClient()
  const almacen = await cookies()
  // El token para reintentar, leído ANTES de salir: después ya no hay cookie de donde leerlo.
  // Sin poder leerla (2026-12-17), no hay token para reintentar: se sale igual, como sin sesión.
  const { data: sesion, error: errSesion } = await supabase.auth.getSession()
  const token = errSesion ? null : (sesion.session?.access_token ?? null)

  const { error } = await supabase.auth.signOut()
  if (error) {
    for (const c of almacen.getAll()) if (esCookieDeSesion(c.name)) almacen.delete(c.name)
    // aviso: la sesión ya no está en este dispositivo; lo que queda vivo (el refresh token en el servidor, hasta
    // que caduque) solo lo puede revocar quien opera, y lo ve en Sentry.
    escrituraSecundariaFallida('cerrar sesión: GoTrue no revocó la sesión', error)
    if (token) {
      after(async () => {
        const { error: errReintento } = await createServiceRoleClient().auth.admin.signOut(token)
        // aviso: la cookie ya está borrada; el refresh token sigue válido en el servidor hasta que caduque, y solo
        // quien opera puede revocarlo.
        if (errReintento)
          escrituraSecundariaFallida('cerrar sesión: el reintento de revocar tampoco', errReintento)
      })
    }
  }
  // El centro activo es de esta sesión: el siguiente que entre en el navegador elige el suyo.
  almacen.delete(COOKIE_CENTRO_ACTIVO)
  redirect(`/${locale}/login`)
}
