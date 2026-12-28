import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

import { CLAVE_SESION_APP, caducidadDelToken, sesionDeLaApp } from '@/lib/app-movil/sesion'
import type { Database } from '@/types/db'

export async function createClient() {
  // Una petición de la app móvil (`src/app/api/app/`): la persona viene por su token, no por cookies.
  const app = sesionDeLaApp()
  if (app) return clienteDeLaApp(app.token, app.memoria)

  const cookieStore = await cookies()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Server Component — cookies de solo lectura, ignorar
          }
        },
      },
    }
  )
}

/**
 * El cliente de una petición de la app (decisión del 2026-12-27): la sesión de la persona, sembrada desde su token
 * en el almacén de memoria de esta petición (`SesionDeLaApp.memoria`, el mismo para todos sus clientes). Con ella el cliente manda el token a la base (la RLS decide) y
 * `auth.getUser()` lo verifica contra Auth, igual que con las cookies. No refresca: el token lo renueva la app; uno
 * caducado o ilegible se queda sin sesión, y `leerUsuario` contesta «sin sesión».
 */
function clienteDeLaApp(token: string | null, memoria: Map<string, string>) {
  const exp = token ? caducidadDelToken(token) : null
  const clave = CLAVE_SESION_APP
  if (token && exp && exp * 1000 > Date.now() && !memoria.has(clave))
    memoria.set(
      clave,
      JSON.stringify({
        access_token: token,
        // Nunca se usa: sin `autoRefreshToken` y con el token vigente, el cliente no refresca.
        refresh_token: 'no-se-refresca-en-el-servidor',
        token_type: 'bearer',
        expires_at: exp,
        expires_in: Math.max(0, exp - Math.floor(Date.now() / 1000)),
        user: null,
      })
    )
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        storageKey: clave,
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storage: {
          getItem: (k) => memoria.get(k) ?? null,
          setItem: (k, v) => void memoria.set(k, v),
          removeItem: (k) => void memoria.delete(k),
        },
      },
    }
  )
}
