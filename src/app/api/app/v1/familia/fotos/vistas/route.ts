import { z } from 'zod'

import { marcarFotosVistas } from '@/features/notificaciones/actions/marcar-fotos-vistas'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const CuerpoSchema = z.object({ ids: z.array(z.string().uuid()).max(100) })

/**
 * Marcar como vistas las publicaciones que la app acaba de enseñar: la misma acción que llama la web al abrir
 * `/family/fotos` (`marcarFotosVistas`). Baja el aviso de fotos nuevas del Inicio. Contesta su `ActionResult`.
 */
export async function POST(request: Request): Promise<Response> {
  let cuerpo: unknown
  try {
    cuerpo = await request.json()
  } catch {
    return error('app.peticion_invalida', 400)
  }
  const leido = CuerpoSchema.safeParse(cuerpo)
  if (!leido.success) return error('app.peticion_invalida', 400)
  return rutaDeFamilia(request, async () => {
    const r = await marcarFotosVistas(leido.data.ids)
    return contestar(r, r.success ? 200 : r.error === 'common.lectura_fallida' ? 503 : 422)
  })
}
