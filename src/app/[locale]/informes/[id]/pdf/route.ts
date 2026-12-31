import { pdfInformePublicado } from '@/features/informes/lib/pdf-informe-publicado'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Descarga del PDF de un informe de evolución PUBLICADO (F9-4, Q11: server-side).
 * Ruta neutra de rol: la **RLS de F9-0** decide el acceso (un tutor solo baja el PDF
 * del informe de su hijo y solo publicado; staff del aula también). Si no es
 * accesible o no está publicado → 404. La familia es el caso principal, pero
 * profe/admin enlazan a la misma ruta reusando el generador (`pdfInformePublicado`, el mismo de la app).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; id: string }> }
): Promise<Response> {
  const { id } = await params
  const pdf = await pdfInformePublicado(id)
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
