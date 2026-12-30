import { estadoAltaFamilia } from '@/features/alta/lib/gate-familia'
import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { getPorFirmarFamilia } from '@/features/documentos-centro/queries/get-pendientes-firma'
import { getAvisosInicio } from '@/features/notificaciones/queries/get-avisos-inicio'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar } from '@/lib/app-movil/ruta'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * El Inicio de familia de la app: lo que lee `/family` en la web, con las mismas consultas. Los avisos
 * (`getAvisosInicio('tutor_legal')`, que ya cuenta solo sobre sus hijos con el perfil de familia de alguien del
 * personal), los documentos del centro por firmar y los hijos del centro activo, con el que tiene el alta en curso
 * marcado. Los avisos de fotos nuevas solo cuentan: no llevan ninguna foto.
 */
export async function GET(request: Request): Promise<Response> {
  return rutaDeFamilia(request, async ({ centroId }) => {
    const [{ ninosEnAlta }, { hijos }, avisos] = await Promise.all([
      estadoAltaFamilia(centroId),
      ambitoFamiliar(centroId),
      getAvisosInicio('tutor_legal', centroId),
    ])
    const documentosPorFirmar = await getPorFirmarFamilia(await createClient(), hijos, ninosEnAlta)
    return contestar({
      success: true,
      data: {
        avisos: {
          pendientesFirma: avisos.pendientesFirma,
          firmadas: avisos.firmadas,
          medicacionesActivas: avisos.medicacionesActivas,
          informesNuevos: avisos.informesNuevos,
          fotosNuevas: avisos.fotosNuevas,
          recibosNuevos: avisos.recibosNuevos,
        },
        documentosPorFirmar,
        hijos: hijos.map((h) => ({
          id: h.id,
          nombre: h.nombre,
          apellidos: h.apellidos,
          enAlta: ninosEnAlta.includes(h.id),
        })),
      },
    })
  })
}
