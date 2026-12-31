import { POST as subirFotoDeLaWeb } from '@/app/[locale]/ninos/[id]/foto/route'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Subir la foto de un hijo desde la app (spec app-movil-familia.md, comportamiento 5): el multipart (`file`) va
 * tal cual al manejador de la web (`/[locale]/ninos/[id]/foto`), con sus mismos límites de tipo y de tamaño, su
 * puerta del permiso de imagen y su RLS de Storage. Con la sesión de la app (`rutaDeFamilia`), el `createClient()`
 * del manejador va con el token. Lo que contesta se pasa a la forma de la API: `{ success, data: { url, urlMiniatura } }`.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  return rutaDeFamilia(request, async () => {
    const r = await subirFotoDeLaWeb(request, { params })
    const cuerpo: unknown = await r.json()
    if (r.ok && typeof cuerpo === 'object' && cuerpo !== null && 'foto' in cuerpo) {
      // La ruta en Storage no viaja a la app: solo los enlaces firmados, como en la lectura de la ficha.
      return contestar({ success: true, data: enlaces(cuerpo.foto) })
    }
    return contestar(cuerpo, r.status)
  })
}

/** Los dos enlaces firmados de lo que contesta la web, comprobados uno a uno (el cuerpo llega como `unknown`). */
function enlaces(foto: unknown): { url: string | null; urlMiniatura: string | null } {
  if (typeof foto !== 'object' || foto === null) return { url: null, urlMiniatura: null }
  return {
    url: 'url' in foto && typeof foto.url === 'string' ? foto.url : null,
    urlMiniatura:
      'urlMiniatura' in foto && typeof foto.urlMiniatura === 'string' ? foto.urlMiniatura : null,
  }
}
