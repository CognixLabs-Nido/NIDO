import { confirmarAsistencia } from '@/features/eventos/actions/confirmar-asistencia'
import { confirmarAsistenciaSchema } from '@/features/eventos/schemas/eventos'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, cuerpoObjeto, validarCuerpo } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Confirmar o rechazar la asistencia de un hijo a un evento, como el diálogo de la web: la misma acción
 * (`confirmarAsistencia`) con su schema; el evento sale de la ruta. Quién confirma lo dicen la acción y la RLS
 * (solo el tutor legal, «solo confirman los padres»), y la ventana, la acción.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  const cuerpo = await cuerpoObjeto(request)
  if (cuerpo instanceof Response) return cuerpo
  return rutaDeFamilia(request, async () => {
    const v = validarCuerpo(
      confirmarAsistenciaSchema,
      { ...cuerpo, evento_id: id },
      'eventos.errors.confirmacion_fallo'
    )
    if (!v.ok) return v.respuesta
    return contestarAccion(await confirmarAsistencia(v.data))
  })
}
