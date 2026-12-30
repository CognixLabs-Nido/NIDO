import { rolDeComunicaciones } from '@/features/centros/contexto/puertas-de-area'
import { getAdminFamiliaDetalle } from '@/features/messaging/queries/get-admin-familia-detalle'
import { getConversacionDetalle } from '@/features/messaging/queries/get-conversacion-detalle'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Una conversación, en lectura: lo que hace `/messages/conversacion/[id]`. Primero el tipo (con la RLS: quien no
 * participa no ve la fila), y después la consulta de detalle de ese tipo, que solo devuelve la del centro activo y,
 * con el perfil de familia de la profesora-madre, solo la de sus hijos. Lo que no llega es 404
 * `app.no_encontrado`, como el `notFound()` de la web.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(
    request,
    async (contexto) => {
      if (!rolDeComunicaciones(contexto)) return error('app.otra_area', 403)
      const supabase = await createClient()
      const { data: tipoRow, error: errorTipo } = await supabase
        .from('conversaciones')
        .select('tipo_conversacion')
        .eq('id', id)
        .maybeSingle()
      if (errorTipo) throw new LecturaFallida('app conversación: tipo', errorTipo)
      if (!tipoRow) return error('app.no_encontrado', 404)

      if (tipoRow.tipo_conversacion === 'admin_familia') {
        const detalle = await getAdminFamiliaDetalle(id, contexto.centroId)
        if (!detalle) return error('app.no_encontrado', 404)
        return contestar({
          success: true,
          data: { tipo: 'direccion', header: detalle.header, mensajes: detalle.mensajes },
        })
      }
      const detalle = await getConversacionDetalle(id, contexto.centroId)
      if (!detalle) return error('app.no_encontrado', 404)
      return contestar({
        success: true,
        data: { tipo: 'profe', header: detalle.header, mensajes: detalle.mensajes },
      })
    },
    { gateDelAlta: false }
  )
}
