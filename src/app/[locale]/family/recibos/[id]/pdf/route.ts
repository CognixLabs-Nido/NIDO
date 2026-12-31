import { esLecturaFallida } from '@/shared/lib/lectura-fallida'
import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { getEstadoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { pdfReciboFamilia } from '@/features/recibos/lib/pdf-recibo-familia'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Descarga en PDF de un recibo FAMILIAR (B4). La autorización es la MISMA que la pantalla del portal, y la composición,
 * la misma que la de la app: `pdfReciboFamilia` lee con RLS (`es_tutor_de_familia`) y excluye borradores → un tutor
 * solo baja SUS recibos, y solo los del centro activo; si no → 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; id: string }> }
): Promise<Response> {
  const { locale, id } = await params

  const estado = await getEstadoCentro()
  if (estado.tipo !== 'activo') return new Response('Not found', { status: 404 })
  let pdf: Awaited<ReturnType<typeof pdfReciboFamilia>>
  try {
    pdf = await pdfReciboFamilia(await ambitoFamiliar(estado.contexto.centroId), id, locale)
  } catch (e) {
    // Censo C: un recibo sin sus líneas o sin el nombre del centro no se entrega.
    if (esLecturaFallida(e)) return new Response('No se pudo leer', { status: 500 })
    throw e
  }
  if (!pdf) return new Response('Not found', { status: 404 })

  return new Response(Buffer.from(pdf.bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${pdf.nombre}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
