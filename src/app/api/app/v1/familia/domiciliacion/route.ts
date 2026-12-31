import { POST as domiciliarDeLaWeb } from '@/app/[locale]/family/domiciliacion/route'
import { rutaDeFamilia } from '@/lib/app-movil/familia'
import { contestar, error } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const IDIOMAS = ['es', 'en', 'va'] as const

/**
 * Registrar o sustituir la domiciliación SEPA de la familia con la firma con el dedo (`DomiciliacionTutorDialog` de
 * `/family/recibos`). El cuerpo es el mismo multipart que manda la web (`centro_id`, `iban`, `titular`,
 * `titular_documento`, `titular_direccion`, `nombre_tecleado` y `firma_imagen`, el PNG del trazo) y lo atiende el
 * MISMO handler (`/[locale]/family/domiciliacion`): valida el IBAN y los datos, compone y sella el PDF en el servidor
 * y decide registrar, sustituir o, con la familia ya validada, proponer a Dirección. Dentro de la sesión de la app, su
 * `createClient` lleva el token de la persona. `?idioma=es|en|va` es el idioma del documento, el de la página en la
 * web. El `centro_id` del formulario tiene que ser el de la cabecera (403 si no). Lo que cambia es la forma de la respuesta: la web contesta `{ success, pendiente, mandato }` y la API
 * `{ success, data: { pendiente, mandato } }`. Un error, con la clave y el código del handler.
 */
export async function POST(request: Request): Promise<Response> {
  const pedido = new URL(request.url).searchParams.get('idioma')
  const locale = IDIOMAS.find((i) => i === pedido) ?? 'es'
  return rutaDeFamilia(request, async ({ centroId }) => {
    // El centro del formulario tiene que ser el de la cabecera: las puertas de familia se han pasado en ESE centro, y
    // con otro se firmaría en uno donde quizá el perfil activo no es el de familia.
    let delFormulario: FormDataEntryValue | null
    try {
      delFormulario = (await request.clone().formData()).get('centro_id')
    } catch {
      return error('alta.sepa.errors.guardado', 400)
    }
    if (delFormulario !== centroId) return error('alta.errors.no_autorizado', 403)
    const r = await domiciliarDeLaWeb(request, { params: Promise.resolve({ locale }) })
    const cuerpo: unknown = await r.json()
    if (
      r.ok &&
      typeof cuerpo === 'object' &&
      cuerpo !== null &&
      'pendiente' in cuerpo &&
      'mandato' in cuerpo
    )
      return contestar({
        success: true,
        data: { pendiente: cuerpo.pendiente, mandato: cuerpo.mandato },
      })
    return contestar(cuerpo, r.status)
  })
}
