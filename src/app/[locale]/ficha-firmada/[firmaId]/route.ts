import { z } from 'zod'

import { createClient } from '@/lib/supabase/server'

import { componerFichaFirmada } from '@/features/alta/lib/ficha-pdf'
import { leerFichaFirmada } from '@/features/alta/lib/leer-ficha-firmada'
import { bajarFondoDeFirma } from '@/features/plantillas-fondo/lib/bajar-fondo-de-firma'
import { logger } from '@/shared/lib/logger'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * La copia firmada de la ficha del alta, en PDF (fase 10c). NADA DE URL PÚBLICA (el responsable,
 * 2026-11-19): el PDF no se guarda en ningún bucket ni se firma un enlace; se compone aquí, con la
 * sesión de quien lo pide, y se entrega en la respuesta sin caché. Quién puede, lo decide la base
 * (`leer_ficha_firmada`), que deja la lectura en `lecturas_ficha_medica`. Se compone con la
 * plantilla de la versión que guarda la firma.
 *
 * La plantilla 2 escribe sobre el fondo del centro con el que se firmó (punto 9): lo baja
 * `bajarFondoDeFirma`, el único que toca Storage, y si sus bytes no dan el sha256 de la firma no se
 * compone nada (decisión `2026-12-22-fondo-de-la-ficha-se-baja-en-un-modulo-aparte.md`).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; firmaId: string }> }
): Promise<Response> {
  const { firmaId } = await params
  if (!z.string().uuid().safeParse(firmaId).success)
    return new Response('Not found', { status: 404 })

  const lectura = await leerFichaFirmada(await createClient(), firmaId)
  if (!lectura.ok) {
    const status =
      lectura.motivo === 'no_encontrada' ? 404 : lectura.motivo === 'bloqueada' ? 403 : 500
    return new Response(status === 404 ? 'Not found' : 'Unavailable', {
      status,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  }

  let fondo: Uint8Array | null = null
  if (lectura.copia.fondo) {
    try {
      fondo = await bajarFondoDeFirma(lectura.copia.fondo)
    } catch (e) {
      // La lectura ya quedó apuntada: abrir y no ver es un fallo que se ve, no un hueco.
      logger.error('ficha firmada: el fondo de la firma no se pudo bajar', (e as Error).message)
      return new Response('Unavailable', {
        status: 500,
        headers: { 'Cache-Control': 'private, no-store' },
      })
    }
  }
  const bytes = await componerFichaFirmada(lectura.copia, fondo)
  const dia = lectura.copia.firmadoAt.slice(0, 10)
  return new Response(Buffer.from(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="ficha-firmada-${dia}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
