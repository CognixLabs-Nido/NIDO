import { z } from 'zod'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

import { MAX_FONDO_BYTES, subirFondo } from '@/features/plantillas-fondo/lib/subir'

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
 * Sube el fondo de la ficha o del mandato (punto 9, `20270305120000`): la admin del centro. El servidor
 * comprueba el PDF (páginas y medidas) y calcula el hash con los bytes que llegan (`subirFondo`); la base vuelve
 * a mirar quién sube y el fichero al registrar.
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

  const r = await subirFondo(await createClient(), createServiceRoleClient(), {
    centroId: campos.data.centro_id,
    tipo: campos.data.tipo,
    bytes: new Uint8Array(await file.arrayBuffer()),
  })
  if (!r.ok) return err(r.error, r.error.endsWith('.no_autorizado') ? 403 : 400, r.params)
  return Response.json({ success: true, data: r.data })
}
