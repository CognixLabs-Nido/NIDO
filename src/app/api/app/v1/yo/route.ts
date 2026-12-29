import { getCurrentUser } from '@/features/auth/queries/get-current-user'
import { getEstadoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { rolActivo } from '@/features/centros/contexto/perfil-activo'
import { getNombresCentros } from '@/features/centros/queries/get-nombres-centros'
import { areasDeLaApp } from '@/lib/app-movil/perfiles'
import { contestar, error, rutaDeLaApp } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Quién es y sus perfiles (decisión del 2026-12-27, el cambio de perfil): un perfil por cada área que la web le abre en
 * cada centro (`areasDeLaApp`). La profesora que es madre en su mismo centro tiene dos en él, `profesora` y `familia`
 * (decisión del 2026-12-28). El superusuario tiene todos los centros, como Dirección; entra en cada uno por `centro`,
 * que registra su entrada.
 */
export async function GET(request: Request): Promise<Response> {
  return rutaDeLaApp(request, async () => {
    const estado = await getEstadoCentro()
    if (estado.tipo === 'sin_sesion') return error('app.sin_sesion', 401)
    const centros =
      estado.tipo === 'sin_centro'
        ? []
        : estado.tipo === 'elegir'
          ? estado.centros
          : estado.contexto.centros
    const esSuperusuario =
      estado.tipo === 'elegir'
        ? estado.esSuperusuario
        : estado.tipo === 'activo'
          ? estado.contexto.esSuperusuario
          : false
    const [usuario, nombres] = await Promise.all([
      getCurrentUser(),
      getNombresCentros(centros.map((c) => c.centroId)),
    ])
    if (!usuario) return error('app.sin_sesion', 401)
    const perfiles = centros.flatMap((c) =>
      areasDeLaApp({ ...c, rolActivo: c.rol, esSuperusuario }).map((area) => ({
        centroId: c.centroId,
        centro: nombres.get(c.centroId) ?? null,
        area,
        // El rol con el que estaría en ese perfil: el de la familia en `familia`, aunque su más alto sea profe.
        rol: rolActivo(
          c.roles,
          area === 'familia' ? 'familia' : area === 'profesora' ? 'profesora' : null
        ),
        esResponsable: c.esResponsable,
      }))
    )
    return contestar({
      success: true,
      data: {
        usuario: { nombre: usuario.nombreCompleto, email: usuario.email },
        esSuperusuario,
        perfiles,
        centroActivo: estado.tipo === 'activo' ? estado.contexto.centroId : null,
      },
    })
  })
}
