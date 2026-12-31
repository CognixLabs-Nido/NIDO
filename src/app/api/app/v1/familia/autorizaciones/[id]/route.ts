import { lecturaFamiliaAutorizacion } from '@/features/autorizaciones/lib/lectura-familia-autorizacion'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Una autorización, como `/family/autorizaciones/[id]`: el mismo cierre (`lecturaFamiliaAutorizacion`). Lo que la
 * web no abre (sin acceso u otro centro) es 404 `app.no_encontrado`. Con el dato van el id y el nombre de quien pide:
 * el panel de firma marca su decisión y pide que el nombre tecleado coincida con el del perfil.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  return rutaDeFamilia(request, async ({ centroId }) => {
    const lectura = await lecturaFamiliaAutorizacion(id, centroId)
    if (lectura.tipo !== 'ok') return error('app.no_encontrado', 404)
    const supabase = await createClient()
    const user = await usuarioOLanza(supabase, 'app/familia/autorizaciones/[id]')
    if (!user) return error('app.sin_sesion', 401)
    const { data: perfil, error: errPerfil } = await supabase
      .from('usuarios')
      .select('nombre_completo')
      .eq('id', user.id)
      .maybeSingle()
    if (errPerfil) throw new LecturaFallida('app autorización: perfil', errPerfil)
    return contestar({
      success: true,
      data: {
        autorizacion: lectura.aut,
        administraciones: lectura.administraciones,
        usuarioId: user.id,
        nombre: perfil?.nombre_completo ?? '',
      },
    })
  })
}
