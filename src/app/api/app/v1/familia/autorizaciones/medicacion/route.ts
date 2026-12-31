import { crearMedicacion } from '@/features/autorizaciones/actions/crear-medicacion'
import { crearMedicacionSchema } from '@/features/autorizaciones/schemas/autorizaciones'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, cuerpoObjeto, validarCuerpo } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Crear una medicación y firmarla en un paso (`CrearMedicacionDialog` de la web): el niño, los campos de la
 * medicación, el nombre y el trazo. Llama a la misma acción que la web (`crearMedicacion`), con su schema zod, que la
 * ruta aplica antes para pasarle el dato tipado. Contesta su `ActionResult`.
 */
export async function POST(request: Request): Promise<Response> {
  const cuerpo = await cuerpoObjeto(request)
  if (cuerpo instanceof Response) return cuerpo
  return rutaDeFamilia(request, async () => {
    const v = validarCuerpo(crearMedicacionSchema, cuerpo, 'autorizaciones.errors.creacion_fallo')
    if (!v.ok) return v.respuesta
    return contestarAccion(await crearMedicacion(v.data))
  })
}
