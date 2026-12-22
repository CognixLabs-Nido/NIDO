import { z } from 'zod'

import { createClient } from '@/lib/supabase/server'

import { MAX_FONDO_BYTES } from '@/features/plantillas-fondo/lib/subir'
import { componerVistaPrevia } from '@/features/plantillas-fondo/lib/vista-previa'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const camposSchema = z.object({
  centro_id: z.string().uuid(),
  tipo: z.enum(['ficha', 'mandato']),
})

function err(error: string, status = 400, params?: Record<string, number>): Response {
  return Response.json({ success: false, error, ...(params ? { params } : {}) }, { status })
}

/**
 * La vista previa de un fondo antes de guardarlo (punto 9): la admin del centro. Devuelve el PDF de la ficha o del
 * mandato compuesto sobre el fichero con datos inventados (`componerVistaPrevia`); no guarda nada. Guardar es la
 * ruta `subir`, con el mismo fichero, cuando la admin lo ha visto.
 */
export async function POST(request: Request): Promise<Response> {
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return err('plantillas_fondo.errors.subida')
  }
  const campos = camposSchema.safeParse({
    centro_id: form.get('centro_id'),
    tipo: form.get('tipo'),
  })
  if (!campos.success) return err('plantillas_fondo.errors.invalido')
  const file = form.get('file')
  if (!(file instanceof Blob)) return err('plantillas_fondo.errors.subida')
  if (file.size > MAX_FONDO_BYTES) return err('plantillas_fondo.errors.tamano')

  const r = await componerVistaPrevia(await createClient(), {
    centroId: campos.data.centro_id,
    tipo: campos.data.tipo,
    bytes: new Uint8Array(await file.arrayBuffer()),
  })
  if (!r.ok) return err(r.error, r.error.endsWith('.no_autorizado') ? 403 : 400, r.params)
  return new Response(Buffer.from(r.pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="vista-previa.pdf"',
      'Cache-Control': 'no-store',
    },
  })
}
