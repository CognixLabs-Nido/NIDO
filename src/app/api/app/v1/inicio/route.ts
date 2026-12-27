import { contarInvitacionesPendientes } from '@/features/agenda/queries/contar-invitaciones-pendientes'
import { contarCambiosPendientes } from '@/features/cambios-pendientes/queries/get-cola'
import { getEstadoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { countNoLeidos } from '@/features/messaging/queries/count-no-leidos'
import { contarRecordatoriosPendientes } from '@/features/recordatorios/queries/contar-pendientes'
import { areaDeLaApp } from '@/lib/app-movil/perfiles'
import { contestar, error, rutaDeLaApp } from '@/lib/app-movil/ruta'
import { oNoLeido } from '@/shared/lib/en-seccion'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * El Inicio de la app en el centro activo (`X-Nido-Centro`): su área y los contadores que la web enseña en su menú
 * (los mismos `count…` de los layouts). Un contador que no se puede leer va a `null` («?» en la tarjeta), nunca a
 * 0, como en la web (`oNoLeido`). Pendientes solo para Dirección, como su menú.
 */
export async function GET(request: Request): Promise<Response> {
  return rutaDeLaApp(request, async () => {
    const estado = await getEstadoCentro()
    if (estado.tipo === 'sin_sesion') return error('app.sin_sesion', 401)
    if (estado.tipo !== 'activo') return error('app.elegir_centro', 409)
    const contexto = estado.contexto
    const area = areaDeLaApp(contexto)
    if (!area) return error('app.sin_area', 403)
    const centroId = contexto.centroId
    const [mensajes, recordatorios, citas, pendientes] = await Promise.all([
      oNoLeido(countNoLeidos(centroId), 'app inicio: no leídos'),
      oNoLeido(contarRecordatoriosPendientes(centroId), 'app inicio: recordatorios'),
      oNoLeido(contarInvitacionesPendientes(centroId), 'app inicio: citas'),
      area === 'direccion'
        ? oNoLeido(contarCambiosPendientes(centroId), 'app inicio: cambios pendientes')
        : Promise.resolve(undefined),
    ])
    return contestar({
      success: true,
      data: {
        centroId,
        area,
        contadores: {
          mensajes: mensajes?.total ?? null,
          recordatorios,
          citas,
          ...(pendientes === undefined ? {} : { pendientes }),
        },
      },
    })
  })
}
