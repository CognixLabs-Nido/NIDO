import { accesoFamiliaNino } from '@/features/ninos/lib/lectura-familia-nino'
import { registroLecturasDescargable } from '@/features/ninos/lib/registro-lecturas-descarga'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const IDIOMAS = ['es', 'en', 'va'] as const

/**
 * El registro de quién ha leído la ficha médica de un hijo, el HTML imprimible que la web descarga desde la ficha
 * (`registroLecturasDescargable`, el mismo). `?idioma=es|en|va` (el de la app; otro, o ninguno, `es`): el HTML va
 * traducido. Primero el cierre de la ficha (`accesoFamiliaNino`): el botón vive en ella. Después la BD decide
 * (`lecturas_ficha_medica`: tutor legal con vínculo vivo). Lo que no se entrega es 404 `app.no_encontrado`, también
 * el registro bloqueado (el niño purgado, art. 32: la app no enseña el botón entonces); si la lectura cae, 503.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params
  const pedido = new URL(request.url).searchParams.get('idioma')
  const idioma = IDIOMAS.find((i) => i === pedido) ?? 'es'
  return rutaDeFamilia(request, async ({ centroId }) => {
    const acceso = await accesoFamiliaNino(id, centroId)
    if (acceso.tipo !== 'ok') return error('app.no_encontrado', 404)
    const r = await registroLecturasDescargable(id, idioma)
    if (r.tipo === 'error') return error('common.lectura_fallida', 503)
    if (r.tipo !== 'ok') return error('app.no_encontrado', 404)
    return new Response(r.html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-disposition': `attachment; filename="${r.nombreFichero}"`,
        'cache-control': 'private, no-store',
      },
    })
  })
}
