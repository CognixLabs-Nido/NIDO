import { z } from 'zod'

import { contextoEnCentro } from '@/features/centros/contexto/get-contexto-centro'
import { registrarEntradaEnCentro } from '@/features/centros/lib/entrada-en-centro'
import { areaDeLaApp } from '@/lib/app-movil/perfiles'
import { centroDeLaCabecera } from '@/lib/app-movil/sesion'
import { contestar, error, rutaDeLaApp } from '@/lib/app-movil/ruta'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const CuerpoSchema = z.object({ centroId: z.string() })

/**
 * Entrar en un centro desde la app (el cambio de perfil, decisión del 2026-12-27): lo que hace `elegirCentro` en la
 * web sin la cookie. Solo un centro donde la persona tiene rol; el superusuario, con su entrada en `audit_log` antes
 * (`registrarEntradaEnCentro`, la misma función que la web): si no se puede registrar, no entra.
 *
 * La app guarda el centro elegido; el del superusuario, solo en memoria, así que su entrada caduca al cerrar la app
 * (decisión del 2026-12-27 sobre Plataforma). Como la cookie en la web, el centro que la app manda después en
 * `X-Nido-Centro` no autoriza nada: lo que se puede leer o escribir lo decide la RLS.
 */
export async function POST(request: Request): Promise<Response> {
  let cuerpo: unknown
  try {
    cuerpo = await request.json()
  } catch {
    return error('centros.elegir.errors.invalido', 400)
  }
  const leido = CuerpoSchema.safeParse(cuerpo)
  const centroId = centroDeLaCabecera(leido.success ? leido.data.centroId : null)
  if (!centroId) return error('centros.elegir.errors.invalido', 400)

  return rutaDeLaApp(request, async () => {
    const contexto = await contextoEnCentro(centroId)
    const area = areaDeLaApp(contexto)
    if (!contexto || !area) return error('centros.elegir.errors.no_es_tuyo', 403)
    if ((await registrarEntradaEnCentro(contexto)) === 'no_registrada')
      return error('centros.elegir.errors.entrada_no_registrada', 503)
    return contestar({
      success: true,
      data: {
        centroId,
        area,
        rol: contexto.rol,
        esResponsable: contexto.esResponsable,
        esSuperusuario: contexto.esSuperusuario,
      },
    })
  })
}
