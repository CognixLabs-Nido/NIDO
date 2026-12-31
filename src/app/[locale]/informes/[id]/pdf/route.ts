import { getEstadoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { informeDeFamilia } from '@/features/informes/lib/lectura-familia-informe'
import { pdfInformePublicado } from '@/features/informes/lib/pdf-informe-publicado'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Descarga del PDF de un informe de evolución PUBLICADO (F9-4, Q11: server-side). La enlazan la familia
 * (`/family/informes/[id]`) y el personal (`/teacher/informes/[id]`), y la **RLS de F9-0** decide qué filas se leen.
 *
 * Con el perfil activo de familia, además, el cierre de la familia (`informeDeFamilia`, el de `/family/informes/[id]` y
 * el de la app): la profesora-madre, entrando como familia, no baja por la URL el PDF de un alumno suyo (decisión del
 * 2026-12-31, «el PDF del informe en la web pasa por el cierre con el perfil de familia»). El perfil no autoriza
 * nada, solo restringe: con el de profesora lo baja como hoy. Sin centro activo (sin sesión, o sin elegir), 404: ninguna
 * página enlaza aquí en ese estado.
 *
 * Lo que no se abre, 404. Una lectura que falla lanza (`LecturaFallida`).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; id: string }> }
): Promise<Response> {
  const { id } = await params
  const estado = await getEstadoCentro()
  if (estado.tipo !== 'activo') return new Response('Not found', { status: 404 })
  const { centroId, rolActivo } = estado.contexto
  const comoFamilia = rolActivo === 'tutor_legal' || rolActivo === 'autorizado'
  if (comoFamilia && !(await informeDeFamilia(id, centroId))) {
    return new Response('Not found', { status: 404 })
  }
  const pdf = await pdfInformePublicado(id)
  if (!pdf) return new Response('Not found', { status: 404 })
  return new Response(Buffer.from(pdf.bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${pdf.nombre}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
