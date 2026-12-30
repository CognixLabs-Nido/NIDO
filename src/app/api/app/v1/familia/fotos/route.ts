import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { getPublicacionesFamilia } from '@/features/fotos/queries/get-publicaciones-familia'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Las fotos del aula para la familia: `getPublicacionesFamilia`, la misma consulta de `/family/fotos`. Las URLs
 * (la foto y su miniatura) las firma esa consulta, y solo para las publicaciones que devuelve: ninguna publicación
 * con un niño sin permiso de imagen llega aquí (decisión del 2026-12-30). La app no firma nada por su cuenta.
 */
export async function GET(request: Request): Promise<Response> {
  return rutaDeFamilia(request, async ({ centroId }) => {
    const publicaciones = await getPublicacionesFamilia(await ambitoFamiliar(centroId))
    return contestar({ success: true, data: { publicaciones } })
  })
}
