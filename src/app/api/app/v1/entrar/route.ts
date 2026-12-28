import { z } from 'zod'

import { signIn } from '@/features/auth/actions/sign-in'
import { CLAVE_SESION_APP } from '@/lib/app-movil/sesion'
import { contestar, error, rutaDeLaAppSinSesion } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const CuerpoSchema = z.object({ email: z.string(), password: z.string() })
const SesionGuardadaSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_at: z.number().optional(),
})

/**
 * Entrar desde la app móvil (decisión del 2026-12-27): el MISMO `signIn` de la web, con su freno contra la fuerza
 * bruta y su registro de intentos. La web deja la sesión en sus cookies; aquí `signIn` la deja en el almacén de la
 * petición (`SesionDeLaApp.memoria`), y la ruta se la da a la app, que no tiene cookies. La app la guarda cifrada en
 * el dispositivo y la renueva ella.
 */
export async function POST(request: Request): Promise<Response> {
  let cuerpo: unknown
  try {
    cuerpo = await request.json()
  } catch {
    return error('auth.validation.invalid', 400)
  }
  const leido = CuerpoSchema.safeParse(cuerpo)
  if (!leido.success) return error('auth.validation.invalid', 400)
  const { email, password } = leido.data

  return rutaDeLaAppSinSesion(async (sesion) => {
    const r = await signIn({ email, password })
    if (!r.success) return error(r.error, r.error === 'common.lectura_fallida' ? 503 : 401)
    const guardada = sesion.memoria.get(CLAVE_SESION_APP)
    const leida = guardada ? SesionGuardadaSchema.safeParse(JSON.parse(guardada)) : null
    // Ha entrado, pero sin la sesión la app no puede seguir: se dice, y la app no cree que ha entrado.
    if (!leida?.success) return error('app.entrar.sin_sesion', 500)
    const s = leida.data
    return contestar({
      success: true,
      data: {
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_at: s.expires_at ?? null,
        esSuperusuario: r.data.esSuperusuario,
      },
    })
  })
}
