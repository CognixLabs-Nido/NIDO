import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { pdfReciboFamilia } from '@/features/recibos/lib/pdf-recibo-familia'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const IDIOMAS = ['es', 'en', 'va'] as const

/**
 * El PDF de un recibo, para la app (spec `app-movil-familia.md`, «Las subidas y los PDF»): con el token en la
 * cabecera, nunca en la URL, y el mismo generador que la web (`pdfReciboFamilia`, que autoriza como la pantalla).
 * `?idioma=es|en|va` (el de la app; otro, o ninguno, `es`): los textos del PDF van en ese idioma, como la web en el de
 * su página. Lo que no se entrega, 404 `app.no_encontrado` en JSON; si una lectura cae, 503.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  const pedido = new URL(request.url).searchParams.get('idioma')
  const idioma = IDIOMAS.find((i) => i === pedido) ?? 'es'
  return rutaDeFamilia(request, async ({ centroId }) => {
    const pdf = await pdfReciboFamilia(await ambitoFamiliar(centroId), id, idioma)
    if (!pdf) return error('app.no_encontrado', 404)
    return new Response(Buffer.from(pdf.bytes), {
      status: 200,
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${pdf.nombre}"`,
        'cache-control': 'private, no-store',
      },
    })
  })
}
