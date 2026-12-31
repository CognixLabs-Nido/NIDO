import { eventoDeFamilia } from '@/features/eventos/lib/lectura-familia-calendario'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Un evento del calendario de la familia, el diálogo de la web en su vista de familia: el mismo cierre
 * (`eventoDeFamilia`). Lo que el calendario de la familia no enseña (otro centro, no de su familia, o que la RLS no
 * deja ver) es 404 `app.no_encontrado`. Con el roster de los niños por los que confirma y si la ventana sigue abierta.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(request, async ({ centroId }) => {
    const detalle = await eventoDeFamilia(centroId, id)
    if (!detalle) return error('app.no_encontrado', 404)
    return contestar({
      success: true,
      data: {
        evento: detalle.evento,
        roster: detalle.roster,
        confirmacionesLeidas: detalle.confirmaciones_leidas,
        ventanaAbierta: detalle.ventanaAbierta,
      },
    })
  })
}
