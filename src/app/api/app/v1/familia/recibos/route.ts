import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { domiciliacionDeLaFamilia } from '@/features/recibos/lib/domiciliacion-familia'
import { getRecibosFamilia } from '@/features/recibos/queries/get-recibos-familia'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Los recibos de la familia, como `/family/recibos`: la misma consulta (`getRecibosFamilia`: sin borradores, del
 * centro activo) y la misma domiciliación (`domiciliacionDeLaFamilia`: el mandato enmascarado, los últimos cuatro,
 * nunca el IBAN; y lo que hace falta para firmar otro). Sin recibos, `recibos: []`; sin familia en el centro,
 * `domiciliacion: null`. Si una lectura cae, 503 (nunca «no hay», ni «el centro no domicilia»).
 */
export async function GET(request: Request): Promise<Response> {
  return rutaDeFamilia(request, async ({ centroId }) => {
    const [recibos, domiciliacion] = await Promise.all([
      getRecibosFamilia(await ambitoFamiliar(centroId)),
      domiciliacionDeLaFamilia(centroId),
    ])
    return contestar({ success: true, data: { recibos, domiciliacion } })
  })
}
