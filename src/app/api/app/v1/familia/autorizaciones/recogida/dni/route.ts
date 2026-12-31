import { POST as subirDniDeLaWeb } from '@/app/[locale]/recogida/dni/route'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Subir la foto del DNI de una persona autorizada a recoger, antes de firmar la recogida (`SubirDniControl` de la
 * web; spec app-movil-familia.md: la subida va por POST multipart a una ruta de la API que reutiliza el route handler
 * de la web). El cuerpo es el mismo que manda la web (`file` y `nino_id`), y lo atiende el MISMO handler
 * (`/[locale]/recogida/dni`): dentro de la sesión de la app, su `createClient` lleva el token de la persona, así que la
 * RLS de `storage.objects` autoriza la subida igual que con la cookie. Lo que cambia es solo la forma de la respuesta:
 * la web contesta `{ success, adjunto }` y la API, como todas sus rutas, `{ success, data }`. Un error se contesta con
 * la clave y el código del handler.
 */
export async function POST(request: Request): Promise<Response> {
  return rutaDeFamilia(request, async () => {
    const r = await subirDniDeLaWeb(request)
    const cuerpo: unknown = await r.json()
    if (r.ok && typeof cuerpo === 'object' && cuerpo !== null && 'adjunto' in cuerpo)
      return contestar({ success: true, data: cuerpo.adjunto })
    return contestar(cuerpo, r.status)
  })
}
