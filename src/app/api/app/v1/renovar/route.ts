import { z } from 'zod'

import { authNoContesta } from '@/features/auth/lib/auth-no-contesta'
import { createClient } from '@/lib/supabase/server'
import { contestar, error, rutaDeLaAppSinSesion } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const CuerpoSchema = z.object({ refresh_token: z.string().min(8).max(4096) })

/**
 * Renovar la sesión de la app (decisión del 2026-12-27: la app habla solo con la API de la web). La app manda su
 * refresh token y recibe la sesión nueva; Auth rota el refresh token, así que el viejo ya no vale. Si Auth dice que
 * no, la app vuelve a su login; si Auth no contesta, «no se ha podido conectar», y la sesión guardada se conserva
 * (puede seguir viva).
 */
export async function POST(request: Request): Promise<Response> {
  let cuerpo: unknown
  try {
    cuerpo = await request.json()
  } catch {
    return error('app.sin_sesion', 400)
  }
  const leido = CuerpoSchema.safeParse(cuerpo)
  if (!leido.success) return error('app.sin_sesion', 400)
  const refresh = leido.data.refresh_token

  return rutaDeLaAppSinSesion(async () => {
    const supabase = await createClient()
    const { data, error: e } = await supabase.auth.refreshSession({ refresh_token: refresh })
    if (authNoContesta(e)) return error('app.sin_red', 503)
    if (e || !data.session) return error('app.sin_sesion', 401)
    return contestar({
      success: true,
      data: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at ?? null,
      },
    })
  })
}
