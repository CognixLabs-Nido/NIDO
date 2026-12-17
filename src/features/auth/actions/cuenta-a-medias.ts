'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { asignarRolDeInvitacion, errorDeLaCuenta } from '@/features/centros/contexto/escribir-roles'
import { centrosDondeEsAdmin } from '@/features/centros/contexto/roles-del-usuario'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { cuentaYaUsada, leerCuentasAMedias, type CuentaAMedias } from '../lib/cuenta-a-medias'
import { crearVinculoProfeAula } from '../lib/vincular-profe-aula'

import { fail, ok, type ActionResult } from './types'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Lo que Dirección hace con un alta de profe que no terminó (decisiones del 2026-11-28 y del
 * 2026-11-30, `docs/specs/fallos-leidos-c/decisiones/`):
 *
 *   - terminarla, si su aceptación de términos y privacidad ya está guardada: el rol, el aula si le
 *     falta, el desbloqueo AL FINAL y la invitación aceptada solo después. Entra con la contraseña que
 *     ya puso. Ningún consentimiento se escribe aquí, por ninguna vía;
 *   - borrarla, para que acepte la invitación de cero (pone su contraseña y acepta ella misma). Solo si
 *     la cuenta no la ha usado nadie (`cuentaYaUsada`): ni ha entrado, ni es superusuario, ni tiene un
 *     rol que no venga de esta invitación, diga lo que diga la regla.
 *
 * Las dos vuelven a leer la regla (`cuentas_a_medias`) con la sesión de Dirección y exigen la fila de
 * ESA invitación con ESA cuenta: la defensa vive aquí, no en el botón de la pantalla. Una cuenta que
 * ya no está a medias (aceptada, con solicitud de olvido, con otro email, de otro centro) se rechaza
 * sin tocar nada.
 */

const entrada = z.object({ invitacionId: z.uuid(), usuarioId: z.uuid() })

type Service = SupabaseClient<Database>

interface Comprobada {
  service: Service
  invitacion: {
    id: string
    centro_id: string
    rol_objetivo: Database['public']['Enums']['user_role']
    aula_id: string | null
    tipo_personal_aula: Database['public']['Enums']['tipo_personal_aula'] | null
    expires_at: string
    created_at: string
  }
  cuenta: CuentaAMedias
}

const YA_NO_ESTA = 'admin.personal.a_medias.errors.ya_no_esta'

async function comprobar(
  invitacionId: string,
  usuarioId: string
): Promise<ActionResult<Comprobada>> {
  const parsed = entrada.safeParse({ invitacionId, usuarioId })
  if (!parsed.success) return fail(YA_NO_ESTA)

  const supabase = await createClient()
  const userRes = { user: await usuarioOLanza(supabase, 'auth/actions/cuenta-a-medias') }
  if (!userRes.user) return fail('auth.invitation.errors.unauthenticated')
  const centros = await centrosDondeEsAdmin(supabase, userRes.user.id)
  if (centros.length === 0) return fail('auth.invitation.errors.forbidden')

  const service = createServiceRoleClient()
  // Acotada a los centros donde quien llama es Dirección: una invitación ajena es inexistente.
  const { data: invitacion, error: errInv } = await service
    .from('invitaciones')
    .select('id, centro_id, rol_objetivo, aula_id, tipo_personal_aula, expires_at, created_at')
    .eq('id', parsed.data.invitacionId)
    .in('centro_id', centros)
    .maybeSingle()
  if (errInv) return fail('common.lectura_fallida')
  if (!invitacion) return fail(YA_NO_ESTA)

  // La regla, otra vez y con la sesión de Dirección (la función mira es_admin dentro).
  const aMedias = await leerCuentasAMedias(supabase, invitacion.centro_id)
  if (!aMedias) return fail('common.lectura_fallida')
  const cuenta = aMedias.get(invitacion.id)
  if (!cuenta || cuenta.usuarioId !== parsed.data.usuarioId) return fail(YA_NO_ESTA)

  return ok({ service, invitacion, cuenta })
}

/** Termina el alta: rol, aula si le falta, desbloqueo y, después, la invitación aceptada. */
export async function terminarCuentaAMedias(
  invitacionId: string,
  usuarioId: string
): Promise<ActionResult<void>> {
  try {
    const c = await comprobar(invitacionId, usuarioId)
    if (!c.success) return c
    const { service, invitacion, cuenta } = c.data

    // Sin su aceptación guardada no se termina nada: solo ella puede darla, aceptando de cero.
    if (!cuenta.aceptacionGuardada) return fail('admin.personal.a_medias.errors.falta_aceptacion')

    // Un intento anterior pudo dejar el aula puesta: no se pone dos veces. Se lee antes de escribir
    // nada, para que una lectura caída no diga «no se pudo» con el rol ya dado.
    let faltaAula = false
    if (invitacion.aula_id) {
      const { count, error: errAula } = await service
        .from('profes_aulas')
        .select('id', { count: 'exact', head: true })
        .eq('profe_id', cuenta.usuarioId)
        .eq('aula_id', invitacion.aula_id)
        .is('fecha_fin', null)
        .is('deleted_at', null)
      if (errAula || count === null) return fail('common.lectura_fallida')
      faltaAula = count === 0
    }

    const { error: errRol } = await asignarRolDeInvitacion(service, {
      usuario_id: cuenta.usuarioId,
      centro_id: invitacion.centro_id,
      rol: invitacion.rol_objetivo,
    })
    if (errRol) {
      logger.warn('cuenta a medias: dar el rol falló', errRol.code ?? 'sin_codigo')
      return fail(errorDeLaCuenta(errRol) ?? 'admin.personal.a_medias.errors.no_terminada')
    }

    if (invitacion.aula_id) {
      if (faltaAula) {
        const { error: errVinculo } = await crearVinculoProfeAula(service, {
          profeId: cuenta.usuarioId,
          aulaId: invitacion.aula_id,
          tipoPersonalAula: invitacion.tipo_personal_aula,
        })
        if (errVinculo) {
          logger.warn('cuenta a medias: el aula falló', errVinculo)
          return fail('admin.personal.a_medias.errors.no_terminada')
        }
      }
    }

    // El desbloqueo, lo último: desbloquear sin el rol bien puesto es lo que el bloqueo tapaba.
    const { error: errDesbloqueo } = await service.auth.admin.updateUserById(cuenta.usuarioId, {
      ban_duration: 'none',
    })
    if (errDesbloqueo) {
      logger.warn('cuenta a medias: el desbloqueo falló', errDesbloqueo.status ?? 'sin_estado')
      return fail('admin.personal.a_medias.errors.no_terminada')
    }

    const { data: aceptada, error: errAceptada } = await service
      .from('invitaciones')
      .update({ accepted_at: new Date().toISOString() })
      .eq('id', invitacion.id)
      .is('accepted_at', null)
      .select('id')
      .maybeSingle()
    if (errAceptada || !aceptada) return fail('admin.personal.a_medias.errors.no_marcada')

    revalidatePath('/[locale]/admin/personal', 'page')
    return ok(undefined)
  } catch (e) {
    return falloDeLectura(e)
  }
}

/** Borra la cuenta a medias; la invitación sigue pendiente para que ella la acepte de cero. */
export async function borrarCuentaAMedias(
  invitacionId: string,
  usuarioId: string
): Promise<ActionResult<{ caducada: boolean }>> {
  try {
    const c = await comprobar(invitacionId, usuarioId)
    if (!c.success) return c
    const { service, invitacion, cuenta } = c.data

    // El cinturón, independiente de la regla: nunca se borra una cuenta que ha usado una persona.
    const usada = await cuentaYaUsada(service, cuenta.usuarioId, {
      centroId: invitacion.centro_id,
      rol: invitacion.rol_objetivo,
      creadaEn: invitacion.created_at,
    })
    if (usada === null) return fail('common.lectura_fallida')
    if (usada) return fail('admin.personal.a_medias.errors.cuenta_usada')

    const { error } = await service.auth.admin.deleteUser(cuenta.usuarioId)
    if (error) {
      logger.warn('cuenta a medias: borrar la cuenta falló', error.status ?? 'sin_estado')
      return fail('admin.personal.a_medias.errors.no_borrada')
    }

    revalidatePath('/[locale]/admin/personal', 'page')
    return ok({ caducada: new Date(invitacion.expires_at).getTime() < Date.now() })
  } catch (e) {
    return falloDeLectura(e)
  }
}
