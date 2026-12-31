import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { getInformesPublicadosFamilia } from '@/features/informes/queries/get-informes-familia'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Los informes publicados de cada hijo, como `/family/informes`: la misma consulta (`getInformesPublicadosFamilia`,
 * con su cierre de la profesora-madre), agrupados por hijo, curso y período. Sin informes, `ninos: []`; si la
 * lectura cae, 503 (nunca «no hay»).
 */
export async function GET(request: Request): Promise<Response> {
  return rutaDeFamilia(request, async ({ centroId }) => {
    const ninos = await getInformesPublicadosFamilia(await ambitoFamiliar(centroId))
    return contestar({ success: true, data: { ninos } })
  })
}
