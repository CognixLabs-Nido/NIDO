import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

import { assembleInformePdfData, loadInformeParaPdf } from '../queries/get-informe-pdf-data'

import { generarInformePdf } from './informe-pdf'

/**
 * El PDF de un informe de evolución PUBLICADO (F9-4, Q11: server-side), el de la web (`/[locale]/informes/[id]/pdf`)
 * y el de la app (`/api/app/v1/familia/informes/[id]/pdf`). `null` si con la sesión de quien lo pide no es legible o
 * no está publicado (la RLS de F9-0): quien llama contesta 404. Los metadatos (centro, curso, autor) se leen con el
 * servicio DESPUÉS de autorizar. Una lectura que falla lanza (`LecturaFallida`).
 */
export async function pdfInformePublicado(
  id: string
): Promise<{ bytes: Uint8Array; nombre: string } | null> {
  const row = await loadInformeParaPdf(await createClient(), id)
  if (!row) return null
  const data = await assembleInformePdfData(createServiceRoleClient(), row)
  return { bytes: await generarInformePdf(data), nombre: `informe-evolucion-${row.periodo}.pdf` }
}
