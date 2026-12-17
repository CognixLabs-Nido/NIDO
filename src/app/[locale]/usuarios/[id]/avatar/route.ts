import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { FotoInvalidaError } from '@/features/fotos/lib/procesar-foto'
import { MAX_BYTES_ADJUNTO, procesarFotoAvatar } from '@/shared/lib/adjuntos/procesar-imagen'
import {
  borrarObjetosBucket,
  BUCKET_USUARIOS_FOTOS,
  firmarRutasBucket,
  rutasAvatar,
  rutaThumbDe,
} from '@/shared/lib/adjuntos/storage'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

interface RespuestaOk {
  success: true
  avatar: { path: string; url: string | null; urlMiniatura: string | null }
}
interface RespuestaError {
  success: false
  error: string
}

function err(error: string, status = 400): Response {
  return Response.json({ success: false, error } satisfies RespuestaError, { status })
}

/**
 * Subida + procesado server-side del **avatar de usuario** (F11-C-3, bucket privado
 * `usuarios-fotos`). Reusa el patrón F10-3 de la foto del niño.
 *
 * Ruta: `{usuarioId}/…`, el prefijo del dueño (una persona puede tener rol en varios
 * centros). Autorización: la **subida va con el cliente del usuario** → la **RLS de
 * `storage.objects`** (`[1]=usuarioId=auth.uid() OR es_admin_de_usuario([1])`) decide si
 * puede escribir. Para el avatar de OTRO usuario se pregunta antes a
 * `es_admin_de_usuario`, para no procesar la foto de quien no puede subirla. Solo el
 * `UPDATE` de `usuarios.foto_url` y la firma de las URLs se hacen con **service role TRAS**
 * ese gate (decisión B/D, ADR-0027): el upload exitoso ES la autorización. `sharp` quita
 * EXIF/GPS y normaliza a JPEG; HEIC se rechaza con mensaje claro (ADR-0046).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id: usuarioId } = await params
  if (!/^[0-9a-f-]{36}$/i.test(usuarioId)) return err('fotos.errors.subida_fallo')

  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/usuarios/[id]/avatar/route')
  if (!user) return err('fotos.errors.no_autorizado', 401)

  // Avatar de otro: admin de un centro donde el destino tiene rol. La RLS de Storage sigue
  // siendo el gate real al subir; esto solo evita procesar la foto de quien no puede.
  if (usuarioId !== user.id) {
    const { data: puede, error: authzErr } = await supabase.rpc('es_admin_de_usuario', {
      p_usuario_id: usuarioId,
    })
    if (authzErr) {
      logger.warn('usuarios/avatar: es_admin_de_usuario', authzErr.message)
      return err('fotos.errors.subida_fallo', 500)
    }
    if (!puede) return err('fotos.errors.no_autorizado', 403)
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return err('fotos.errors.subida_fallo')
  }
  const file = form.get('file')
  if (!(file instanceof Blob)) return err('fotos.errors.subida_fallo')
  if (file.size > MAX_BYTES_ADJUNTO) return err('fotos.validation.tamano_max')

  // 1. Procesado (sharp). Lanza FotoInvalidaError con clave i18n.
  let procesada
  try {
    procesada = await procesarFotoAvatar(Buffer.from(await file.arrayBuffer()))
  } catch (e) {
    if (e instanceof FotoInvalidaError) return err(e.clave)
    logger.warn('usuarios/avatar: procesar', e instanceof Error ? e.message : 'desconocido')
    return err('fotos.errors.procesado_fallo', 500)
  }

  const rutas = rutasAvatar(usuarioId)

  // La foto anterior se lee ANTES de subir (censo C, 2026-11-25): si la lectura falla, no se ha
  // escrito nada y la respuesta dice la verdad; leída después, dejaba la foto nueva huérfana en el
  // bucket. El UPDATE de `usuarios.foto_url` va por SERVICE-ROLE: la RLS de `usuarios` no deja al
  // usuario tocar la columna, y la subida de abajo autoriza (gate real).
  const service = createServiceRoleClient()
  const { data: anterior, error: errorLectura } = await service
    .from('usuarios')
    .select('foto_url')
    .eq('id', usuarioId)
    .maybeSingle()
  if (errorLectura) throw new LecturaFallida('POST', errorLectura)

  // 2. Subida con el cliente del usuario → la RLS de storage autoriza (self/admin).
  const subirOriginal = await supabase.storage
    .from(BUCKET_USUARIOS_FOTOS)
    .upload(rutas.original, procesada.original, { contentType: 'image/jpeg', upsert: false })
  const subirMini = subirOriginal.error
    ? null
    : await supabase.storage
        .from(BUCKET_USUARIOS_FOTOS)
        .upload(rutas.miniatura, procesada.miniatura, { contentType: 'image/jpeg', upsert: false })

  if (subirOriginal.error || subirMini?.error) {
    const msg = subirOriginal.error?.message ?? subirMini?.error?.message ?? ''
    if (/row-level security|unauthorized|403/i.test(msg)) {
      await borrarObjetosBucket(supabase, BUCKET_USUARIOS_FOTOS, [rutas.original]).catch(
        () => undefined
      )
      return err('fotos.errors.no_autorizado', 403)
    }
    logger.warn('usuarios/avatar: upload', msg)
    return err('fotos.errors.subida_fallo', 500)
  }

  // 3. El UPDATE de `usuarios.foto_url` (service-role, ver arriba).
  const { error: updErr } = await service
    .from('usuarios')
    .update({ foto_url: rutas.original })
    .eq('id', usuarioId)
  if (updErr) {
    await borrarObjetosBucket(service, BUCKET_USUARIOS_FOTOS, [
      rutas.original,
      rutas.miniatura,
    ]).catch(() => undefined)
    logger.warn('usuarios/avatar: update foto_url', updErr.message)
    return err('fotos.errors.subida_fallo', 500)
  }

  // Limpia el avatar anterior (best-effort) para no acumular huérfanos.
  if (anterior?.foto_url && anterior.foto_url !== rutas.original) {
    await borrarObjetosBucket(service, BUCKET_USUARIOS_FOTOS, [
      anterior.foto_url,
      rutaThumbDe(anterior.foto_url),
    ]).catch(() => undefined)
  }

  const firmadas = await firmarRutasBucket(service, BUCKET_USUARIOS_FOTOS, [
    rutas.original,
    rutas.miniatura,
  ])
  return Response.json({
    success: true,
    avatar: {
      path: rutas.original,
      url: firmadas.get(rutas.original) ?? null,
      urlMiniatura: firmadas.get(rutas.miniatura) ?? null,
    },
  } satisfies RespuestaOk)
}
