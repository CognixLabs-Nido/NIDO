import { getAnuncioDetalle } from '@/features/messaging/queries/get-anuncio-detalle'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Un anuncio, en lectura: `getAnuncioDetalle`, la consulta de `/messages/anuncios/[id]`, que solo devuelve el del
 * centro activo. La lista de lectores es del autor, y la familia no publica anuncios: no se pide. Un anuncio es
 * título y texto, sin fotos.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(
    request,
    async ({ centroId }) => {
      const anuncio = await getAnuncioDetalle(id, centroId)
      if (!anuncio) return error('app.no_encontrado', 404)
      return contestar({ success: true, data: { anuncio } })
    },
    { gateDelAlta: false }
  )
}
