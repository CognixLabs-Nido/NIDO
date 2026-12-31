import { informeDeFamilia } from '@/features/informes/lib/lectura-familia-informe'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Un informe publicado, como `/family/informes/[id]`: el mismo cierre (`informeDeFamilia`). Lo que la web no abre
 * (no es legible, borrador, otro centro, o un alumno con el perfil de familia del personal) es 404
 * `app.no_encontrado`. Va la estructura congelada con las respuestas y las observaciones: lo que pinta `InformeView`.
 * Marcarlo visto es otra petición (`…/visto`), como en la web, que lo marca al montar.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(request, async ({ centroId }) => {
    const informe = await informeDeFamilia(id, centroId)
    if (!informe) return error('app.no_encontrado', 404)
    return contestar({
      success: true,
      data: {
        id: informe.id,
        nino_nombre: informe.nino_nombre,
        periodo: informe.periodo,
        publicado_at: informe.publicado_at,
        estructura: informe.estructura_snapshot,
        respuestas: informe.respuestas,
        observaciones_generales: informe.observaciones_generales,
      },
    })
  })
}
