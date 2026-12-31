import { crearAusencia } from '@/features/ausencias/actions/crear-ausencia'
import { ausenciaInputSchema } from '@/features/ausencias/schemas/ausencia'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, cuerpoObjeto, validarCuerpo } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Avisar de una ausencia de un hijo, como `AusenciasFamiliaSection`: la misma acción (`crearAusencia`) con su schema;
 * el niño sale de la ruta. Solo se crea: una ausencia no se edita desde aquí (`id` fuera).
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
      ausenciaInputSchema,
      { ...cuerpo, id: undefined, nino_id: id },
      'ausencia.errors.guardar_fallo'
    )
    if (!v.ok) return v.respuesta
    return contestarAccion(await crearAusencia(v.data))
  })
}
