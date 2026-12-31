import { denegarImagenNino } from '@/features/ninos/actions/denegar-imagen-nino'
import { otorgarImagenNino } from '@/features/ninos/actions/otorgar-imagen-nino'
import { retirarNoImagenNino } from '@/features/ninos/actions/retirar-no-imagen-nino'
import { revocarImagenNino } from '@/features/ninos/actions/revocar-imagen-nino'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestarAccion, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * El permiso de imagen de un hijo, por quien mira (cada tutor responde por sí, decisión del 2026-11-17): los cuatro
 * botones de `ImagenAutorizacionTutor`, cada uno con su acción de la web y el niño de la ruta.
 */
const ACCIONES = {
  autorizar: (nino_id: string) => otorgarImagenNino({ nino_id }),
  denegar: (nino_id: string) => denegarImagenNino({ nino_id }),
  'retirar-no': (nino_id: string) => retirarNoImagenNino({ nino_id }),
  revocar: (nino_id: string) => revocarImagenNino({ nino_id }),
} as const

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; accion: string }> }
): Promise<Response> {
  const { id, accion } = await params
  if (!Object.hasOwn(ACCIONES, accion)) return error('app.no_encontrado', 404)
  const hacer = ACCIONES[accion as keyof typeof ACCIONES]
  return rutaDeFamilia(request, async () => contestarAccion(await hacer(id)))
}
