import { informeDeFamilia } from '@/features/informes/lib/lectura-familia-informe'
import { pdfInformePublicado } from '@/features/informes/lib/pdf-informe-publicado'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * El PDF de un informe, para la app (spec `app-movil-familia.md`, «Las subidas y los PDF»): con el token en la
 * cabecera, nunca en la URL. Primero el cierre de la familia (`informeDeFamilia`, el del detalle): por aquí se entra
 * como familia, y con ese perfil la profesora-madre no baja el informe de un alumno (la ruta de la web hace lo mismo
 * con el perfil de familia, decisión del 2026-12-31). Después, el mismo generador que la web (`pdfInformePublicado`). Lo que no se abre,
 * 404 `app.no_encontrado` en JSON, como el resto de la API.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(request, async ({ centroId }) => {
    if (!(await informeDeFamilia(id, centroId))) return error('app.no_encontrado', 404)
    const pdf = await pdfInformePublicado(id)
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
