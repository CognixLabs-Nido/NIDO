import { rolDeComunicaciones } from '@/features/centros/contexto/puertas-de-area'
import { getAdminFamiliaList } from '@/features/messaging/queries/get-admin-familia-list'
import { getAnunciosDelUsuario } from '@/features/messaging/queries/get-anuncios'
import { getNinosMensajeriaParaUsuario } from '@/features/messaging/queries/get-ninos-mensajeria'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'
import { oNoLeido } from '@/shared/lib/en-seccion'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Mensajes de la familia, en lectura: las tres listas que `/messages` lee para la familia (las conversaciones con la
 * profesora, una por hijo; las de Dirección; y los anuncios), con las mismas consultas, que ya cierran lo de la
 * profesora-madre con su perfil de familia. Como en la web, cada lista va por sección: la que no se puede leer llega
 * `null` («no se ha podido leer», en su pestaña) y las demás siguen; una lista vacía es «no hay».
 */
export async function GET(request: Request): Promise<Response> {
  return rutaDeFamilia(
    request,
    async (contexto) => {
      const rol = rolDeComunicaciones(contexto)
      if (!rol) return error('app.otra_area', 403)
      const { centroId } = contexto
      const [ninos, direccion, anuncios] = await Promise.all([
        oNoLeido(getNinosMensajeriaParaUsuario(centroId, rol), 'app mensajes: niños'),
        oNoLeido(getAdminFamiliaList(rol, centroId), 'app mensajes: dirección-familia'),
        oNoLeido(getAnunciosDelUsuario(centroId), 'app mensajes: anuncios'),
      ])
      return contestar({
        success: true,
        data: { ninos: ninos, direccion: direccion, anuncios: anuncios },
      })
    },
    { gateDelAlta: false }
  )
}
