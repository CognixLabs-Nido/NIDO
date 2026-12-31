import { editarInfoMedicaTutor } from '@/features/ninos/actions/editar-info-medica-tutor'
import { infoMedicaTutorSchema } from '@/features/ninos/schemas/nino'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, cuerpoObjeto, validarCuerpo } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Guardar la ficha médica de un hijo, como `EditarInfoMedica` en la ficha de la web: la misma acción
 * (`editarInfoMedicaTutor`) con su schema; el niño sale de la ruta, no del cuerpo. Lo tecleado sustituye y `''`
 * vacía, así que la app solo lo ofrece con la ficha leída (`medica.leida`), como la web.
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
      infoMedicaTutorSchema,
      { ...cuerpo, nino_id: id },
      'nino.validation.invalid'
    )
    if (!v.ok) return v.respuesta
    return contestarAccion(await editarInfoMedicaTutor(v.data))
  })
}
