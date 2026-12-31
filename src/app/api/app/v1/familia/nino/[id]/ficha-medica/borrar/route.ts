import { borrarInfoMedicaTutor } from '@/features/ninos/actions/borrar-info-medica-tutor'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Retirar la ficha médica voluntaria de un hijo, como `BorrarInfoMedica`: la misma acción, con el niño de la ruta. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(request, async () => contestarAccion(await borrarInfoMedicaTutor(id)))
}
