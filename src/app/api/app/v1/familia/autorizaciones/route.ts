import { getAutorizacionesFamilia } from '@/features/autorizaciones/queries/get-autorizaciones-familia'
import { getMedicacionContextoFamilia } from '@/features/autorizaciones/queries/get-medicacion-familia'
import { getRecogidaContextoFamilia } from '@/features/autorizaciones/queries/get-recogida-familia'
import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Las autorizaciones de la familia en el centro activo: las tres consultas de `/family/autorizaciones` (la lista, y
 * lo que hace falta para crear una recogida o una medicación). Los cierres de la profesora-madre ya los aplican esas
 * consultas.
 */
export async function GET(request: Request): Promise<Response> {
  return rutaDeFamilia(request, async ({ centroId }) => {
    const ambito = await ambitoFamiliar(centroId)
    const [autorizaciones, recogida, medicacion] = await Promise.all([
      getAutorizacionesFamilia(ambito),
      getRecogidaContextoFamilia(ambito),
      getMedicacionContextoFamilia(ambito),
    ])
    return contestar({ success: true, data: { autorizaciones, recogida, medicacion } })
  })
}
