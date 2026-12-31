import { cancelarAusencia } from '@/features/ausencias/actions/cancelar-ausencia'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Cancelar una ausencia avisada, como `AusenciasFamiliaSection`: la misma acción; quién puede lo dice la RLS. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(request, async () => contestarAccion(await cancelarAusencia(id)))
}
