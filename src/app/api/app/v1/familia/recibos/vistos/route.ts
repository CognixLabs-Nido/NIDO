import { z } from 'zod'

import { marcarRecibosVistos } from '@/features/notificaciones/actions/marcar-recibos-vistos'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, cuerpoObjeto, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Cuerpo = z.object({ ids: z.array(z.string().uuid()).min(1).max(1000) })

/**
 * Marcar vistos los recibos que la app acaba de enseñar en la lista: la misma acción que llama la web al montarla
 * (`marcarRecibosVistos`, con los ids que pintó). Baja el aviso de recibos nuevos del Inicio. Solo escribe en las
 * preferencias de quien llama. Cuerpo `{ ids }`; otra cosa, 400. Contesta su `ActionResult`.
 */
export async function POST(request: Request): Promise<Response> {
  const cuerpo = await cuerpoObjeto(request)
  if (cuerpo instanceof Response) return cuerpo
  const leido = Cuerpo.safeParse(cuerpo)
  if (!leido.success) return error('app.peticion_invalida', 400)
  return rutaDeFamilia(request, async () =>
    contestarAccion(await marcarRecibosVistos(leido.data.ids))
  )
}
