import { revocarFirma } from '@/features/autorizaciones/actions/firmar-autorizacion'
import { revocarFirmaSchema } from '@/features/autorizaciones/schemas/autorizaciones'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, cuerpoObjeto, validarCuerpo } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Revocar una firma: la acción solo lo deja en recogida, medicación e imágenes (fila nueva, append-only).
 *
 * Llama a la misma acción que la web (`revocarFirma`), con su schema zod, que la ruta aplica antes para pasarle el dato tipado; el id de la autorización sale
 * de la ruta, no del cuerpo. Contesta su `ActionResult`.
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
      revocarFirmaSchema,
      { ...cuerpo, autorizacion_id: id },
      'autorizaciones.errors.firma_fallo'
    )
    if (!v.ok) return v.respuesta
    return contestarAccion(await revocarFirma(v.data))
  })
}
