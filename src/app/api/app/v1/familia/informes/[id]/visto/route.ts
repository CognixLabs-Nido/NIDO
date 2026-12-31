import { z } from 'zod'

import { marcarInformeVisto } from '@/features/notificaciones/actions/marcar-informe-visto'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Id = z.string().uuid()

/**
 * Marcar visto un informe que la app acaba de abrir: la misma acción que llama la web al montar el detalle
 * (`marcarInformeVisto`). Baja el aviso de informes nuevos del Inicio. Solo escribe en las preferencias de quien
 * llama. Contesta su `ActionResult`.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  if (!Id.safeParse(id).success) return error('app.peticion_invalida', 400)
  return rutaDeFamilia(request, async () => contestarAccion(await marcarInformeVisto(id)))
}
