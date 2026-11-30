import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { CONSENT_VERSIONS } from '@/shared/lib/consent-versions'
import type { Database } from '@/types/db'

type Client = SupabaseClient<Database>

/**
 * Un alta de profe que no terminó (`public.cuentas_a_medias`): la invitación sigue pendiente y la cuenta
 * de Auth con su email existe, confirmada, creada a partir de la invitación, sin solicitud de olvido y
 * sin poder entrar. Se deriva al leer; nada se escribe en el momento del fallo.
 */
export interface CuentaAMedias {
  invitacionId: string
  usuarioId: string
  bloqueada: boolean
  /** Términos y privacidad vigentes, ya aceptados por ella. Sin eso, solo puede aceptar de cero. */
  aceptacionGuardada: boolean
}

/**
 * Las altas a medias del centro, por invitación. Con la sesión de Dirección (la función comprueba
 * `es_admin` dentro) o con el servicio. `null` si no se pudo leer: quien llama no puede tratarlo como
 * «no hay ninguna».
 */
export async function leerCuentasAMedias(
  client: Client,
  centroId: string
): Promise<Map<string, CuentaAMedias> | null> {
  const { data, error } = await client.rpc('cuentas_a_medias', { p_centro_id: centroId })
  if (error || !data) return null
  const porInvitacion = new Map<string, CuentaAMedias>()
  for (const f of data) {
    porInvitacion.set(f.invitacion_id, {
      invitacionId: f.invitacion_id,
      usuarioId: f.usuario_id,
      bloqueada: f.bloqueada,
      aceptacionGuardada:
        f.version_terminos === CONSENT_VERSIONS.terminos &&
        f.version_privacidad === CONSENT_VERSIONS.privacidad,
    })
  }
  return porInvitacion
}

/** ¿El bloqueo de Auth sigue vigente? (`banned_until` en el futuro). */
export function estaBloqueada(bannedUntil: string | null | undefined): boolean {
  return !!bannedUntil && new Date(bannedUntil).getTime() > Date.now()
}

/** Las cuentas con rol de profe en el centro que están bloqueadas en Auth. `null` si no se pudo leer. */
export async function leerPersonalBloqueado(
  client: Client,
  centroId: string
): Promise<Set<string> | null> {
  const { data, error } = await client.rpc('personal_bloqueado', { p_centro_id: centroId })
  if (error || !data) return null
  return new Set(data.map((f) => f.usuario_id))
}

/**
 * ¿La cuenta se ha usado alguna vez? Ha entrado (`last_sign_in_at`) o tiene alguna fila de rol, viva o
 * retirada, en cualquier centro. Es el cinturón de borrar (decisión del 2026-11-30): se lee aparte de
 * `cuentas_a_medias` y no depende de ella. Un alta que se deshace BORRA la fila de su rol
 * (`retirarRolesDeCuentaNueva`); una baja real la RETIRA (`deleted_at`), y la fila queda. Con el servicio:
 * Dirección no ve los roles de otros centros. `null` si no se pudo leer.
 */
export async function cuentaYaUsada(service: Client, usuarioId: string): Promise<boolean | null> {
  const { data, error } = await service.auth.admin.getUserById(usuarioId)
  if (error || !data.user) return null
  if (data.user.last_sign_in_at) return true
  const { count, error: errRoles } = await service
    .from('roles_usuario')
    .select('id', { count: 'exact', head: true })
    .eq('usuario_id', usuarioId)
  if (errRoles || count === null) return null
  return count > 0
}
