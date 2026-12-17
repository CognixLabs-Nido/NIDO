import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { esAdminDeCentroDeNino, esTutorLegalDe } from '@/features/alta/lib/authz-tutor'
import { altaValidada, registrarCambioPendiente } from '@/features/cambios-pendientes/lib/gate'
import {
  borrarObjetosBucket,
  BUCKET_LIBRO_FAMILIA,
  firmarRuta,
  rutaLibroFamilia,
} from '@/shared/lib/adjuntos/storage'
import { esLecturaFallida, LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Tope efectivo en app (el bucket también lo enforza a 10 MB). */
const MAX_PDF_BYTES = 10 * 1024 * 1024

interface RespuestaOk {
  success: true
  documento: { path: string; url: string | null }
  pendienteValidacion?: boolean
}
interface RespuestaError {
  success: false
  error: string
}

function err(error: string, status = 400): Response {
  return Response.json({ success: false, error } satisfies RespuestaError, { status })
}

/**
 * F11-G — subida del **libro de familia** (1 PDF/niño, bucket privado `libro-familia`).
 * El PDF lo construye el cliente (multi-imagen → `imagenesAPdf`). La subida va con el
 * cliente del USUARIO → la RLS de `storage.objects` (G-0: admin del centro o tutor legal
 * del niño) autoriza la escritura bajo `{centroId}/{ninoId}/...`. `ninos.libro_familia_path`
 * (admin-only por RLS) se fija con la RPC `fijar_libro_familia_nino` y el cliente de SESIÓN
 * (PR-D, D2): re-autoriza, exige que la ruta sea `{centro}/{niño}/<nombre>.pdf` del propio
 * niño y `auth.uid()` es el del JWT → `audit_log` registra al humano real. El service role
 * queda solo para Storage (borrar el libro anterior y firmar la URL).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ ninoId: string }> }
): Promise<Response> {
  const { ninoId } = await params

  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/alta/[ninoId]/libro-familia/route')
  if (!user) return err('alta.errors.no_autorizado', 401)

  // Ficha visible para el usuario (RLS de `ninos`) → centro_id para la ruta.
  const { data: nino, error: errorLectura } = await supabase
    .from('ninos')
    .select('id, centro_id')
    .eq('id', ninoId)
    .is('deleted_at', null)
    .maybeSingle()
  if (errorLectura) throw new LecturaFallida('POST', errorLectura)
  if (!nino) return err('alta.errors.no_autorizado', 403)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return err('alta.documentos.errors.subida')
  }
  const file = form.get('file')
  if (!(file instanceof Blob)) return err('alta.documentos.errors.subida')
  if (file.type !== 'application/pdf') return err('alta.documentos.errors.tipo_pdf')
  if (file.size > MAX_PDF_BYTES) return err('alta.documentos.errors.tamano')

  const path = rutaLibroFamilia(nino.centro_id, nino.id)

  // 1. Subida con el cliente del usuario → la RLS de storage autoriza (admin/tutor).
  const subida = await supabase.storage
    .from(BUCKET_LIBRO_FAMILIA)
    .upload(path, file, { contentType: 'application/pdf', upsert: false })
  if (subida.error) {
    const msg = subida.error.message
    if (/row-level security|unauthorized|403/i.test(msg))
      return err('alta.errors.no_autorizado', 403)
    logger.warn('libro-familia: upload', msg)
    return err('alta.documentos.errors.subida', 500)
  }

  // 2. Primera barrera en app: tutor legal del niño O admin del centro (modo Dirección, B2 —
  //    carga del libro en papel). La RPC vuelve a autorizar. Si no, limpia el objeto subido.
  //    Censo C: si no se puede leer quién es, el fichero ya subido se borra igual y se dice que no se pudo
  //    leer (antes era «no autorizado»).
  let autorizado: boolean
  try {
    autorizado =
      (await esTutorLegalDe(supabase, nino.id, user.id)) ||
      (await esAdminDeCentroDeNino(supabase, nino.id, user.id))
  } catch (e) {
    if (!esLecturaFallida(e)) throw e
    await borrarObjetosBucket(supabase, BUCKET_LIBRO_FAMILIA, [path]).catch(() => undefined)
    return err('common.lectura_fallida', 500)
  }
  if (!autorizado) {
    await borrarObjetosBucket(supabase, BUCKET_LIBRO_FAMILIA, [path]).catch(() => undefined)
    return err('alta.errors.no_autorizado', 403)
  }

  // Decisión J: con el alta YA validada, el documento NO se aplica directo → cola de
  // validación. El PDF queda staged en su ruta; al aprobar se fija `libro_familia_path`.
  if (await altaValidada(supabase, nino.id)) {
    const r = await registrarCambioPendiente(supabase, {
      ninoId: nino.id,
      usuarioId: user.id,
      entidad: 'ninos_libro_familia',
      payload: { path },
    })
    if (!r.ok) {
      await borrarObjetosBucket(supabase, BUCKET_LIBRO_FAMILIA, [path]).catch(() => undefined)
      return err(r.error, 403)
    }
    const urlStaged = await firmarRuta(supabase, BUCKET_LIBRO_FAMILIA, path)
    return Response.json({
      success: true,
      documento: { path, url: urlStaged },
      pendienteValidacion: true,
    } satisfies RespuestaOk)
  }

  const { data: anterior, error: updErr } = await supabase.rpc('fijar_libro_familia_nino', {
    p_nino_id: nino.id,
    p_path: path,
  })
  const service = createServiceRoleClient()
  if (updErr) {
    await borrarObjetosBucket(service, BUCKET_LIBRO_FAMILIA, [path]).catch(() => undefined)
    if (updErr.code === '42501') return err('alta.errors.no_autorizado', 403)
    logger.warn('libro-familia: rpc fijar path', updErr.message)
    return err('alta.documentos.errors.subida', 500)
  }

  // 3. Limpia el libro anterior (sustitución; best-effort, sin huérfanos).
  if (anterior && anterior !== path) {
    await borrarObjetosBucket(service, BUCKET_LIBRO_FAMILIA, [anterior]).catch(() => undefined)
  }

  const url = await firmarRuta(service, BUCKET_LIBRO_FAMILIA, path)
  return Response.json({ success: true, documento: { path, url } } satisfies RespuestaOk)
}
