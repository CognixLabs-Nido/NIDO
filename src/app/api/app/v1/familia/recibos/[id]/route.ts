import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { getReciboFamiliaDetalle } from '@/features/recibos/queries/get-recibo-familia-detalle'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Un recibo, como `/family/recibos/[id]`: la misma consulta (`getReciboFamiliaDetalle`), con el desglose por hijo y
 * el bloque de la familia. Un borrador, uno de otro centro o uno que la RLS no deja leer: 404 `app.no_encontrado`,
 * como el `notFound()` de la página. Si la lectura cae, 503.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(request, async ({ centroId }) => {
    const recibo = await getReciboFamiliaDetalle(await ambitoFamiliar(centroId), id)
    if (!recibo) return error('app.no_encontrado', 404)
    return contestar({ success: true, data: recibo })
  })
}
