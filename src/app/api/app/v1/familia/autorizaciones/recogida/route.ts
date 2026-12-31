import { crearRecogida } from '@/features/autorizaciones/actions/crear-recogida'
import { crearRecogidaSchema } from '@/features/autorizaciones/schemas/autorizaciones'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, cuerpoObjeto, validarCuerpo } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Crear una recogida y firmarla en un paso (`CrearRecogidaDialog` de la web): el niño, la modalidad (habitual o
 * puntual), la lista de personas, el nombre y el trazo; y, si las hay, las fotos del DNI ya subidas. Llama a la misma
 * acción que la web (`crearRecogida`), con su schema zod, que la ruta aplica antes para pasarle el dato tipado.
 * Contesta su `ActionResult`.
 */
export async function POST(request: Request): Promise<Response> {
  const cuerpo = await cuerpoObjeto(request)
  if (cuerpo instanceof Response) return cuerpo
  return rutaDeFamilia(request, async () => {
    const v = validarCuerpo(crearRecogidaSchema, cuerpo, 'autorizaciones.errors.creacion_fallo')
    if (!v.ok) return v.respuesta
    return contestarAccion(await crearRecogida(v.data))
  })
}
