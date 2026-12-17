'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'

import {
  asignarRolDeInvitacion,
  errorDeLaCuenta,
  chocaConLaAdminViva,
  motivoQueImpideElRol,
  motivoQueNoVuelve,
  type MotivoQueNoVuelve,
} from '@/features/centros/contexto/escribir-roles'
import { tieneRolesVivos } from '@/features/centros/contexto/roles-de-otros'
import { getRequestContext } from '@/features/autorizaciones/lib/request-context'
import { parentescoEnum, permisosDefault } from '@/features/vinculos/schemas/vinculo'
import { createClient } from '@/lib/supabase/server'
import { CONSENT_OBLIGATORIOS, CONSENT_VERSIONS } from '@/shared/lib/consent-versions'
import { escrituraSecundariaFallida } from '@/shared/lib/tras-escritura'
import { oNoLeido } from '@/shared/lib/en-seccion'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { clasificarCuenta } from '../lib/clasificar-cuenta'
import { estaBloqueada, leerCuentasAMedias } from '../lib/cuenta-a-medias'
import { acusesQueFaltan } from '../lib/acuse-de-la-cuenta'
import { cuentaHaOperado } from '../lib/cuenta-ha-operado'
import { deshacerCuentaNueva } from '../lib/deshacer-cuenta-nueva'
import { crearVinculoProfeAula } from '../lib/vincular-profe-aula'
import { acceptInvitationSchema, type AcceptInvitationInput } from '../schemas/invitation'

import { fail, ok, type ActionResult } from './types'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

type ServiceClient = SupabaseClient<Database>

const ROLES_FAMILIA = ['tutor_legal', 'autorizado'] as const

function esRolFamilia(rol: string): boolean {
  return (ROLES_FAMILIA as readonly string[]).includes(rol)
}

/** Lo que ve quien acepta cuando su fila retirada no vuelve por una invitación. */
function errorDeMotivo(motivo: MotivoQueNoVuelve): string {
  return motivo === 'baja_temporal'
    ? 'auth.invitation.errors.acceso_en_pausa'
    : 'auth.invitation.errors.acceso_olvido'
}

// Subconjunto de `tipo_vinculo` que representa un vínculo familiar real. El ENUM ganó
// el valor 'admin' (F11 "Completa Dirección"), que solo se usa como `rol_firmante` en
// `firmas_autorizacion` (quién firmó) y NUNCA es un vínculo de `vinculos_familiares` ni
// de una invitación. Este helper estrecha el valor leído de la invitación a ese
// subconjunto antes de pasarlo al auto-vínculo (no cambia el comportamiento: una
// invitación jamás trae 'admin'; la rama es defensiva y cae al fallback por rol).
type TipoVinculoFamiliar = 'tutor_legal_principal' | 'tutor_legal_secundario' | 'autorizado'

function narrowTipoVinculoInvitacion(
  tipo: Database['public']['Enums']['tipo_vinculo'] | null
): TipoVinculoFamiliar | null {
  return tipo === 'admin' ? null : tipo
}

/**
 * Niños a los que queda vinculado quien acepta. Un tutor legal lo es de TODOS los hijos de
 * la familia (alta del 2.º hijo): si el hermano se dio de alta antes de que el 2.º tutor
 * aceptase, la RPC no pudo vincularlo (no tenía cuenta) y lo hace aquí. Un autorizado solo
 * queda vinculado al niño de su invitación.
 */
async function ninosAVincular(
  service: ServiceClient,
  ninoId: string,
  rolObjetivo: string
): Promise<{ ninoIds: string[]; error: string | null }> {
  if (rolObjetivo !== 'tutor_legal') return { ninoIds: [ninoId], error: null }

  const { data: nino, error: ninoErr } = await service
    .from('ninos')
    .select('familia_id')
    .eq('id', ninoId)
    .maybeSingle()
  if (ninoErr) {
    logger.warn('auto-vínculo: familia del niño no resuelta', ninoErr.message)
    return { ninoIds: [], error: 'auth.invitation.errors.vinculo_failed' }
  }
  if (!nino?.familia_id) return { ninoIds: [ninoId], error: null }

  const { data: hermanos, error: hermanosErr } = await service
    .from('ninos')
    .select('id')
    .eq('familia_id', nino.familia_id)
    .is('deleted_at', null)
  if (hermanosErr) {
    logger.warn('auto-vínculo: hijos de la familia no resueltos', hermanosErr.message)
    return { ninoIds: [], error: 'auth.invitation.errors.vinculo_failed' }
  }
  return {
    ninoIds: [ninoId, ...(hermanos ?? []).map((h) => h.id).filter((id) => id !== ninoId)],
    error: null,
  }
}

/**
 * Crea el vínculo familiar tutor↔niño al aceptar la invitación (auto-vínculo), con cada
 * niño de `ninoIds` (ver `ninosAVincular`), por la RPC que aplica la tabla de motivos de la BD
 * (`dar_vinculos_de_invitacion`, todos o ninguno): un vínculo vivo se deja como está (si el admin
 * ya lo creó a mano, no falla); uno retirado se reactiva o se crea de nuevo según su motivo, o la
 * aceptación se para con su mensaje. Antes, el upsert con `ignoreDuplicates` dejaba a la persona
 * SIN vínculo y sin aviso si tenía uno retirado. Con `soloComprobar` no escribe: la aceptación lo
 * mira antes de tocar nada.
 * El `tipo_vinculo` viene de la invitación; fallback a principal si una invitación
 * tutor_legal antigua viniera con NULL. `permisos` reusa permisosDefault (mismos
 * que el camino admin → consistencia entre ambos caminos).
 */
async function crearVinculoAutomatico(
  service: ServiceClient,
  params: {
    ninoIds: string[]
    usuarioId: string
    rolObjetivo: string
    tipoVinculoInvitacion: TipoVinculoFamiliar | null
    parentesco: string
    descripcionParentesco: string | null
    soloComprobar?: boolean
  }
): Promise<{ error: string | null }> {
  const tipo =
    params.tipoVinculoInvitacion ??
    (params.rolObjetivo === 'autorizado' ? 'autorizado' : 'tutor_legal_principal')

  const { error } = await service.rpc('dar_vinculos_de_invitacion', {
    p_usuario_id: params.usuarioId,
    p_nino_ids: params.ninoIds,
    p_tipo: tipo,
    p_parentesco: params.parentesco as ReturnType<typeof parentescoEnum.parse>,
    p_descripcion_parentesco: params.descripcionParentesco as string,
    p_permisos: permisosDefault(tipo),
    p_solo_comprobar: params.soloComprobar ?? false,
  })
  if (error) {
    const motivo = motivoQueNoVuelve(error)
    if (motivo) return { error: errorDeMotivo(motivo) }
    logger.warn('auto-vínculo falló', error.message)
    return { error: 'auth.invitation.errors.vinculo_failed' }
  }
  return { error: null }
}

/**
 * Enlaza a una cuenta YA existente su perfil de `familia_tutores` en la familia del niño de la
 * invitación (B8). Ese perfil lo creó la RPC al dar el alta, con `usuario_id` NULL y el email de la
 * invitación; se casa por email en minúsculas, como en la aceptación de una cuenta nueva.
 *
 * Idempotente: si la cuenta ya tiene su perfil en esa familia (una aceptación anterior a medias),
 * no hay nada que hacer. Ningún fallo se traga: sin perfil que enlazar, o un UPDATE que no toca su
 * fila (otra sesión lo enlazó entre medias), devuelve error y la aceptación no sigue.
 */
async function enlazarPerfilFamiliar(
  service: ServiceClient,
  params: { ninoId: string; email: string; usuarioId: string }
): Promise<{ error: string | null }> {
  const { data: nino, error: ninoErr } = await service
    .from('ninos')
    .select('familia_id')
    .eq('id', params.ninoId)
    .maybeSingle()
  if (ninoErr || !nino?.familia_id) {
    logger.warn('acceptPending: familia del niño no resuelta', ninoErr?.message)
    return { error: 'auth.invitation.errors.vinculo_failed' }
  }

  const { data: perfiles, error: perfilesErr } = await service
    .from('familia_tutores')
    .select('id, email, usuario_id')
    .eq('familia_id', nino.familia_id)
    .is('deleted_at', null)
  if (perfilesErr) {
    logger.warn('acceptPending: perfiles de la familia no resueltos', perfilesErr.message)
    return { error: 'auth.invitation.errors.vinculo_failed' }
  }
  if (perfiles?.some((p) => p.usuario_id === params.usuarioId)) return { error: null }

  const email = params.email.trim().toLowerCase()
  const perfil = perfiles?.find(
    (p) => p.usuario_id === null && (p.email ?? '').trim().toLowerCase() === email
  )
  if (!perfil) {
    logger.warn('acceptPending: perfil pendiente no encontrado por email')
    return { error: 'auth.invitation.errors.vinculo_failed' }
  }

  // El nombre del perfil, el de la cuenta: al aceptar, la persona lo comparte con este centro.
  const { data: usuario, error: errUsuario } = await service
    .from('usuarios')
    .select('nombre_completo')
    .eq('id', params.usuarioId)
    .maybeSingle()
  // Va antes de cualquier escritura de la aceptación (su llamada, «antes de nada más»): sin el nombre, no se
  // enlaza con el de la ficha a medias; se para.
  if (errUsuario) return { error: 'common.lectura_fallida' }

  const { data: enlazado, error: updErr } = await service
    .from('familia_tutores')
    .update({
      usuario_id: params.usuarioId,
      ...(usuario?.nombre_completo ? { nombre_completo: usuario.nombre_completo } : {}),
    })
    .eq('id', perfil.id)
    .is('usuario_id', null)
    .select('id')
    .maybeSingle()
  if (updErr || !enlazado) {
    logger.warn('acceptPending: enlazar familia_tutores.usuario_id falló', updErr?.message)
    return { error: 'auth.invitation.errors.vinculo_failed' }
  }
  return { error: null }
}

// Acepta invitación para un email nuevo (flujo B2): crea usuario, login automático.
// En ÉXITO redirige server-side al panel (ver `acceptInvitation`): con `updateSession`
// en el proxy, el middleware refresca/propaga la cookie de sesión recién creada por
// `signInWithPassword`, así que el gate del destino (P3c en /family → /alta) ya ve al
// tutor. Sustituye al band-aid `window.location.assign` (4910fbc) y mata el flash
// "enlace inválido" (la ruta token ya no se re-renderiza tras la mutación).
//
// `acceptInvitationCore` hace todo MENOS el `redirect`: devuelve `{ rol, usuarioId }`
// para que el camino con avatar opcional (F11-C-3) pueda subir la foto tras crear la
// cuenta (ya hay sesión) y luego redirigir server-side con `redirigirAlPanel`. El
// camino SIN avatar usa el wrapper `acceptInvitation` (un solo round-trip, sin cambios).
export async function acceptInvitationCore(
  input: AcceptInvitationInput
): Promise<ActionResult<{ rol: string; usuarioId: string }>> {
  const parsed = acceptInvitationSchema.safeParse(input)
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message ?? 'auth.validation.invalid'
    return fail(first)
  }

  const service = createServiceRoleClient()
  // entre-centros: por token; la invitación es de un solo centro y se acepta antes de ser de él.
  const { data: invitation, error: invErr } = await service
    .from('invitaciones')
    .select(
      'id, email, rol_objetivo, centro_id, nino_id, aula_id, tipo_personal_aula, tipo_vinculo, expires_at, accepted_at, rejected_at'
    )
    .eq('token', parsed.data.token)
    .maybeSingle()

  // Censo C: sin leer la invitación no se sabe si es inválida; decirlo mandaría a pedir otra.
  if (invErr) return fail('common.lectura_fallida')
  if (!invitation) return fail('auth.invitation.errors.invalid')
  if (invitation.accepted_at || invitation.rejected_at) {
    return fail('auth.invitation.errors.invalid')
  }
  if (new Date(invitation.expires_at) < new Date()) {
    return fail('auth.invitation.errors.expired')
  }

  // Invitación de rol familiar con niño → exige parentesco para el auto-vínculo
  // (lo valida ANTES de crear el usuario, para no tener que hacer rollback).
  const creaVinculo = esRolFamilia(invitation.rol_objetivo) && !!invitation.nino_id
  if (creaVinculo && !parsed.data.parentesco) {
    return fail('vinculo.validation.parentesco_requerido')
  }

  // Clasifica la cuenta auth del email. `inviteUserByEmail` (enviado por
  // `sendInvitation`) PRE-CREA un STUB en auth.users sin roles → aquí hay que
  // COMPLETARLO, no crear de cero (createUser fallaría con "ya registrado"). Solo una
  // cuenta REAL (con roles) se rechaza: esa va por B8 (acceptPendingInvitation).
  // Detección EXACTA por email vía RPC (service_role), no `listUsers()` sin paginar (que
  // solo veía la 1.ª página de 50 → un invitado más allá de la página quedaba mal
  // clasificado con >50 usuarios, rompiendo su propia aceptación — FIX B).
  const { data: authUser, error: buscarErr } = await service
    .rpc('buscar_auth_user_por_email', { p_email: invitation.email })
    .maybeSingle()
  if (buscarErr) {
    logger.warn('accept: buscar_auth_user_por_email falló', buscarErr.message)
    return fail('auth.invitation.errors.create_failed')
  }

  // Un alta anterior de esta misma invitación que no terminó (`cuentas_a_medias`): desde aquí no se
  // completa ni se acepta; la arregla Dirección desde su lista de personal. Una cuenta bloqueada en
  // Auth tampoco se completa: seguiría sin poder entrar. Antes de clasificar y de tocar nada, y sin
  // leerlo no se sigue.
  if (authUser) {
    const aMedias = await leerCuentasAMedias(service, invitation.centro_id)
    if (!aMedias) return fail('common.lectura_fallida')
    if (aMedias.get(invitation.id)?.usuarioId === authUser.id) {
      return fail('auth.invitation.errors.cuenta_a_medias')
    }
    const { data: cuenta, error: cuentaErr } = await service.auth.admin.getUserById(authUser.id)
    if (cuentaErr || !cuenta.user) return fail('common.lectura_fallida')
    if (estaBloqueada(cuenta.user.banned_until)) {
      return fail('auth.invitation.errors.cuenta_bloqueada')
    }
  }

  let tieneRoles = false
  if (authUser) {
    // Un fallo de lectura cuenta como «sin roles», como antes.
    tieneRoles = (await tieneRolesVivos(service, authUser.id)) === true
  }
  const clase = clasificarCuenta(Boolean(authUser), tieneRoles)
  if (clase === 'real') return fail('auth.invitation.errors.email_already_registered')

  // Sin roles vivos no basta para ser un alta a medias: quien perdió su rol o el superusuario
  // (ADR-0061) también están así, y completar el «stub» les fijaría una contraseña nueva. Solo se
  // completa una cuenta que nunca operó. Si no se puede saber, no se sigue.
  if (clase === 'stub' && authUser) {
    const operada = await cuentaHaOperado(service, authUser.id)
    if (operada === null) return fail('auth.invitation.errors.create_failed')
    if (operada) return fail('auth.invitation.errors.email_already_registered')
  }

  let userId: string
  if (clase === 'stub' && authUser) {
    // Completa el stub de `inviteUserByEmail`: fija la password real (sobrescribe el
    // hash placeholder —bcrypt de secreto random, no usable—), confirma email y metadata.
    const { data: updated, error: updateErr } = await service.auth.admin.updateUserById(
      authUser.id,
      {
        password: parsed.data.password,
        email_confirm: true,
        user_metadata: {
          nombre_completo: parsed.data.nombreCompleto,
          idioma_preferido: parsed.data.idiomaPreferido,
        },
      }
    )
    if (updateErr || !updated.user) {
      logger.warn('updateUserById (completar stub) failed', updateErr?.message)
      return fail('auth.invitation.errors.create_failed')
    }
    userId = updated.user.id
    // `usuarios` se creó con el stub (handle_new_user), y el stub nace sin nombre: `handle_new_user`
    // le pone lo que va delante de la arroba del email. El nombre y el idioma que elige ahora la persona
    // van también aquí, que es la fuente de verdad de las pantallas (los correos leen los metadatos, que
    // ya lleva el updateUserById de arriba). Sin el nombre la cuenta saldría con el trozo del email en
    // todas las pantallas y no podría firmar con su nombre: si no se escribe, se deshace la cuenta y la
    // invitación sigue abierta para volver a aceptarla.
    const { data: conNombre, error: nombreErr } = await service
      .from('usuarios')
      .update({
        nombre_completo: parsed.data.nombreCompleto,
        idioma_preferido: parsed.data.idiomaPreferido,
      })
      .eq('id', userId)
      .select('id')
      .maybeSingle()
    if (nombreErr || !conNombre) {
      logger.warn('accept: nombre en usuarios', nombreErr?.message)
      await deshacerCuentaNueva(service, userId, 'accept: nombre en usuarios')
      return fail('auth.invitation.errors.create_failed')
    }
  } else {
    const { data: created, error: createErr } = await service.auth.admin.createUser({
      email: invitation.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: {
        nombre_completo: parsed.data.nombreCompleto,
        idioma_preferido: parsed.data.idiomaPreferido,
      },
    })
    if (createErr || !created.user) {
      logger.warn('createUser failed', createErr?.message)
      return fail('auth.invitation.errors.create_failed')
    }
    userId = created.user.id
  }

  // F-2b-2b: enlazar la cuenta recién activada al perfil `familia_tutores` que se creó al
  // INVITAR con `usuario_id` NULL. La RPC no pudo ponerlo entonces: crear el rol al invitar
  // habría marcado la cuenta como 'real' y roto el routing de la invitación. El id NO cambia
  // (el stub se completó in situ); esto solo rellena el hueco: `usuario_id` + `nombre_completo`
  // (que `lista_espera` no tenía al invitar). El UPDATE de `usuario_id` está EXENTO del
  // congelado de F-2a por ser `service_role` (el caso previsto). Solo altas por invitación de
  // rol familiar con niño.
  //
  // El perfil se identifica por el EMAIL de la invitación (único por tutor), NO por "el primer
  // NULL de la familia": con 2 tutores pendientes (F-2b-2c) cada accept debe enlazar el SUYO,
  // nunca el del otro. Ningún fallo se traga: familia/perfil no resueltos, o un UPDATE que no
  // toca su fila (0 filas por carrera), revierten la activación (deleteUser) y devuelven error
  // visible — mismo principio que el rollback de rol/consents más abajo (PR-A: sin éxito falso).
  if (creaVinculo && invitation.nino_id) {
    const emailInv = invitation.email.trim().toLowerCase()

    const { data: ninoFam, error: ninoFamErr } = await service
      .from('ninos')
      .select('familia_id')
      .eq('id', invitation.nino_id)
      .maybeSingle()
    if (ninoFamErr || !ninoFam?.familia_id) {
      logger.warn('backfill: familia del niño no resuelta', ninoFamErr?.message)
      await deshacerCuentaNueva(service, userId, 'backfill: familia del niño')
      return fail('auth.invitation.errors.create_failed')
    }

    // Candidatos pendientes de la familia; se casa por email en minúsculas (evita los
    // comodines `_`/`%` de `ilike` y las diferencias de mayúsculas). El email se escribió en
    // `familia_tutores` al invitar (RPC: `p_tutor_email`).
    const { data: perfiles, error: perfilesErr } = await service
      .from('familia_tutores')
      .select('id, email')
      .eq('familia_id', ninoFam.familia_id)
      .is('usuario_id', null)
    if (perfilesErr) {
      logger.warn('backfill: lookup de perfil falló', perfilesErr.message)
      await deshacerCuentaNueva(service, userId, 'backfill: lookup de perfil')
      return fail('auth.invitation.errors.create_failed')
    }
    const perfil = perfiles?.find((p) => (p.email ?? '').trim().toLowerCase() === emailInv)
    if (!perfil) {
      logger.warn('backfill: perfil pendiente no encontrado por email')
      await deshacerCuentaNueva(service, userId, 'backfill: perfil no encontrado')
      return fail('auth.invitation.errors.create_failed')
    }

    const { data: linked, error: backfillErr } = await service
      .from('familia_tutores')
      .update({ usuario_id: userId, nombre_completo: parsed.data.nombreCompleto })
      .eq('id', perfil.id)
      .is('usuario_id', null)
      .select('id')
      .maybeSingle()
    if (backfillErr || !linked) {
      // Error, o 0 filas (otra sesión lo enlazó entre el SELECT y el UPDATE): NO seguir mudo.
      logger.warn('backfill familia_tutores.usuario_id falló', backfillErr?.message)
      await deshacerCuentaNueva(service, userId, 'backfill: enlazar perfil')
      return fail('auth.invitation.errors.create_failed')
    }
  }

  // El acuse ANTES que el rol (2026-12-03): la base no da un rol a una cuenta sin él (`roles_usuario_con_acuse`).
  // Captura de consentimientos: la tabla `consentimientos` es la fuente de verdad
  // (fila append-only por tipo+versión), y la caché de usuarios se refresca en la
  // MISMA transacción dentro del RPC. Términos + privacidad son obligatorios en el
  // alta. (Imagen → firma F8; datos_medicos → su flujo, no el alta.)
  const { ip, userAgent } = await getRequestContext()
  for (const tipo of CONSENT_OBLIGATORIOS) {
    const { error: consentErr } = await service.rpc('registrar_consentimiento', {
      p_usuario_id: userId,
      p_tipo: tipo,
      p_version: CONSENT_VERSIONS[tipo],
      p_ip: ip ?? undefined,
      p_user_agent: userAgent ?? undefined,
    })
    if (consentErr) {
      // Rollback del usuario recién creado: sin consentimiento no se completa el alta.
      logger.warn('registrar_consentimiento falló', consentErr.message)
      await deshacerCuentaNueva(service, userId, 'accept: consentimiento')
      return fail('auth.invitation.errors.create_failed')
    }
  }

  const { error: roleErr } = await asignarRolDeInvitacion(service, {
    usuario_id: userId,
    centro_id: invitation.centro_id,
    rol: invitation.rol_objetivo,
  })
  if (roleErr) {
    logger.warn('accept: roles_usuario insert falló (rollback de la cuenta)', roleErr.message)
    await deshacerCuentaNueva(service, userId, 'accept: rol')
    return fail(
      chocaConLaAdminViva(roleErr)
        ? 'auth.invitation.errors.centro_ya_tiene_admin'
        : (errorDeLaCuenta(roleErr) ?? 'auth.invitation.errors.role_failed')
    )
  }

  // Auto-vínculo tutor↔niño (idempotente). Solo roles familiares con niño.
  if (creaVinculo && invitation.nino_id && parsed.data.parentesco) {
    const { ninoIds, error: ninosError } = await ninosAVincular(
      service,
      invitation.nino_id,
      invitation.rol_objetivo
    )
    const { error: vinculoError } = ninosError
      ? { error: ninosError }
      : await crearVinculoAutomatico(service, {
          ninoIds,
          usuarioId: userId,
          rolObjetivo: invitation.rol_objetivo,
          tipoVinculoInvitacion: narrowTipoVinculoInvitacion(invitation.tipo_vinculo),
          parentesco: parsed.data.parentesco,
          descripcionParentesco: parsed.data.descripcionParentesco ?? null,
        })
    if (vinculoError) {
      logger.warn('accept: auto-vínculo tutor↔niño falló (rollback de la cuenta)', vinculoError)
      await deshacerCuentaNueva(service, userId, 'accept: vínculo tutor↔niño')
      return fail(vinculoError)
    }
  }

  // Auto-vínculo profe → profes_aulas (rama F11-C-2; solo rol 'profe' con aula).
  if (invitation.rol_objetivo === 'profe' && invitation.aula_id) {
    const { error: profeError } = await crearVinculoProfeAula(service, {
      profeId: userId,
      aulaId: invitation.aula_id,
      tipoPersonalAula: invitation.tipo_personal_aula,
    })
    if (profeError) {
      // 23505 coordinadora (decisión E): conflicto recuperable — la cuenta queda
      // creada y el vínculo se completa desde gestión o vía B8 cuando se libere el
      // slot (no se marca `accepted_at`). Cualquier otro error es un fallo real de
      // inserción → rollback de la cuenta recién creada.
      logger.warn('accept: vínculo profe↔aula falló', profeError)
      if (profeError !== 'auth.invitation.errors.coordinadora_ocupada') {
        await deshacerCuentaNueva(service, userId, 'accept: vínculo profe↔aula')
      }
      return fail(profeError)
    }
  }

  const { error: acceptedErr } = await service
    .from('invitaciones')
    .update({ accepted_at: new Date().toISOString() })
    .eq('id', invitation.id)
  // aviso: la invitación sigue saliendo como pendiente en /admin/personal o /admin/direccion (Dirección la
  // revoca) y en /profile/invitations de la persona (la rechaza); la cuenta ya funciona.
  if (acceptedErr) {
    // La cuenta ya está creada y usable; solo el sello de aceptación falló (la invitación
    // quedaría reutilizable). No se revierte, pero NO se traga en silencio: a Sentry.
    escrituraSecundariaFallida('accept: marcar invitación accepted_at', acceptedErr)
  }

  // Login automático en el contexto del request actual.
  const supabase = await createClient()
  const { error: signInErr } = await supabase.auth.signInWithPassword({
    email: invitation.email,
    password: parsed.data.password,
  })
  // aviso: la cuenta ya está creada; sin el login automático la persona llega a /login y entra con la contraseña
  // que acaba de poner. El fallo va a Sentry (2026-12-17; antes, un `warn` que no lee nadie).
  if (signInErr)
    escrituraSecundariaFallida('accept: login automático tras crear la cuenta', signInErr)

  return ok({ rol: invitation.rol_objetivo, usuarioId: userId })
}

/**
 * Wrapper B2 sin avatar (comportamiento histórico, un solo round-trip): crea la cuenta
 * y, en éxito, redirige server-side al panel (la cookie viaja al destino vía
 * updateSession). El camino con avatar usa `acceptInvitationCore` + `redirigirAlPanel`.
 */
export async function acceptInvitation(
  input: AcceptInvitationInput,
  locale: string = 'es'
): Promise<ActionResult<never>> {
  const r = await acceptInvitationCore(input)
  if (!r.success) return r
  redirect(dashboardPorRol(locale, r.data.rol))
}

/**
 * Redirige al panel tras un alta con `acceptInvitationCore` (avatar opcional ya
 * subido). Es un `redirect` server-side aislado para conservar el mismo no-flash /
 * propagación de cookie que el wrapper, sin re-ejecutar la mutación de alta.
 */
export async function redirigirAlPanel(locale: string, rol: string): Promise<never> {
  redirect(dashboardPorRol(locale, rol))
}

/** Panel inicial según el rol objetivo de la invitación. */
function dashboardPorRol(locale: string, rolObjetivo: string): string {
  if (rolObjetivo === 'admin' || rolObjetivo === 'directora') return `/${locale}/admin`
  if (rolObjetivo === 'profe') return `/${locale}/teacher`
  return `/${locale}/family`
}

// Acepta una invitación pendiente para un usuario YA autenticado (flujo B8).
// `vinculo` recoge el parentesco que declara el usuario; obligatorio cuando la
// invitación es de rol familiar. El acuse de la cuenta lo mira el núcleo (no se supone).
export async function acceptPendingInvitation(
  invitationId: string,
  vinculo?: { parentesco?: string; descripcionParentesco?: string | null }
): Promise<ActionResult<{ rol: string }>> {
  try {
    const supabase = await createClient()
    const user = { user: await usuarioOLanza(supabase, 'auth/actions/accept-invitation') }
    if (!user.user?.email) return fail('auth.invitation.errors.unauthenticated')

    const service = createServiceRoleClient()
    return await acceptPendingInvitationCore(
      { serviceClient: service, user: { id: user.user.id, email: user.user.email } },
      invitationId,
      vinculo
    )
  } catch (e) {
    return falloDeLectura(e)
  }
}

interface AcceptPendingDeps {
  serviceClient: ServiceClient
  user: { id: string; email: string }
}

/**
 * Núcleo testeable de B8 (cliente service-role + usuario de sesión inyectables).
 * Inserta el rol objetivo (idempotente) y, según el rol, el auto-vínculo: familiar
 * (`vinculos_familiares`) o, en B8-profe (decisión F, F11-C-2), `profes_aulas`. Un
 * profe que ya tiene cuenta (p. ej. también es tutor) queda vinculado a su aula sin
 * crear otra cuenta. El 23505 de coordinadora se devuelve como mensaje amable.
 */
export async function acceptPendingInvitationCore(
  deps: AcceptPendingDeps,
  invitationId: string,
  vinculo?: { parentesco?: string; descripcionParentesco?: string | null }
): Promise<ActionResult<{ rol: string }>> {
  const { serviceClient: service, user } = deps
  const { data: invitation, error: invErr } = await service
    .from('invitaciones')
    .select(
      'id, email, rol_objetivo, centro_id, nino_id, aula_id, tipo_personal_aula, tipo_vinculo, expires_at, accepted_at, rejected_at'
    )
    .eq('id', invitationId)
    .maybeSingle()

  // Censo C: una lectura caída no es «invitación inválida».
  if (invErr) return fail('common.lectura_fallida')
  if (!invitation) return fail('auth.invitation.errors.invalid')
  if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
    return fail('auth.invitation.errors.email_mismatch')
  }
  if (invitation.accepted_at || invitation.rejected_at)
    return fail('auth.invitation.errors.invalid')
  if (new Date(invitation.expires_at) < new Date()) return fail('auth.invitation.errors.expired')

  // El acuse de la cuenta, ANTES de tocar nada (decisión de Jose del 2026-12-03, opción B). Antes se suponía
  // («ya los dio al registrarse»), y una cuenta hecha a mano, sin acuse, recibía aquí un rol de personal. Si le
  // falta, no se le da el rol y se le dice; la salida es la puerta del acuse al entrar (`/aceptar-terminos`).
  const faltan = await oNoLeido(acusesQueFaltan(service, user.id), 'acceptPending: el acuse')
  if (faltan === null) return fail('common.lectura_fallida')
  if (faltan.length > 0) return fail('auth.invitation.errors.falta_acuse')

  // Valida parentesco para rol familiar ANTES de tocar nada.
  const creaVinculo = esRolFamilia(invitation.rol_objetivo) && !!invitation.nino_id
  if (creaVinculo) {
    const parsedParentesco = parentescoEnum.safeParse(vinculo?.parentesco)
    if (!parsedParentesco.success) return fail('vinculo.validation.parentesco_requerido')
    if (parsedParentesco.data === 'otro' && !vinculo?.descripcionParentesco) {
      return fail('vinculo.validation.descripcion_requerida')
    }
  }

  // Una fila retirada que no vuelve por una invitación (la baja temporal, el olvido): se para
  // aquí, antes de tocar nada, con un mensaje claro y sin marcar la invitación. Lo deciden la
  // tabla de motivos de la BD y la misma RPC que luego da el rol y los vínculos, sin escribir.
  const impide = await motivoQueImpideElRol(service, {
    usuario_id: user.id,
    centro_id: invitation.centro_id,
    rol: invitation.rol_objetivo,
  })
  if (impide.error) return fail('auth.invitation.errors.role_failed')
  if (impide.motivo) return fail(errorDeMotivo(impide.motivo))

  const vinculoAuto =
    creaVinculo && invitation.nino_id && vinculo?.parentesco
      ? await ninosAVincular(service, invitation.nino_id, invitation.rol_objetivo)
      : null
  if (vinculoAuto?.error) return fail(vinculoAuto.error)
  const paramsVinculo = vinculoAuto
    ? {
        ninoIds: vinculoAuto.ninoIds,
        usuarioId: user.id,
        rolObjetivo: invitation.rol_objetivo,
        tipoVinculoInvitacion: narrowTipoVinculoInvitacion(invitation.tipo_vinculo),
        parentesco: vinculo?.parentesco ?? '',
        descripcionParentesco: vinculo?.descripcionParentesco ?? null,
      }
    : null
  if (paramsVinculo) {
    const { error } = await crearVinculoAutomatico(service, {
      ...paramsVinculo,
      soloComprobar: true,
    })
    if (error) return fail(error)
  }

  // PR 1 (Fase 4): la invitación de tutor legal a una cuenta que YA existe (de otro centro, o
  // del personal) se acepta aquí, y aquí se enlaza su perfil de la familia: el que creó la RPC al
  // dar el alta, con `usuario_id` NULL y el email de la invitación. Antes de nada más, para que un
  // fallo no deje rol ni vínculo sueltos.
  if (creaVinculo && invitation.rol_objetivo === 'tutor_legal' && invitation.nino_id) {
    const { error: perfilError } = await enlazarPerfilFamiliar(service, {
      ninoId: invitation.nino_id,
      email: invitation.email,
      usuarioId: user.id,
    })
    if (perfilError) return fail(perfilError)
  }

  const { error: roleErr } = await asignarRolDeInvitacion(service, {
    usuario_id: user.id,
    centro_id: invitation.centro_id,
    rol: invitation.rol_objetivo,
  })
  if (roleErr) {
    // Una persona SIN rol no entra (antes lo hacía, sin aviso). El motivo que no vuelve ya se miró
    // arriba; si llega aquí (cambió entre medias), lleva su mensaje.
    logger.warn('acceptPending: dar el rol falló', roleErr.message)
    if (chocaConLaAdminViva(roleErr)) return fail('auth.invitation.errors.centro_ya_tiene_admin')
    const deLaCuenta = errorDeLaCuenta(roleErr)
    if (deLaCuenta) return fail(deLaCuenta)
    const motivo = motivoQueNoVuelve(roleErr)
    return fail(motivo ? errorDeMotivo(motivo) : 'auth.invitation.errors.role_failed')
  }

  // Auto-vínculo (mismo que el flujo de nuevo usuario), con los niños ya resueltos arriba.
  if (paramsVinculo) {
    const { error: vinculoError } = await crearVinculoAutomatico(service, paramsVinculo)
    if (vinculoError) {
      logger.warn('acceptPending: auto-vínculo tutor↔niño falló', vinculoError)
      return fail(vinculoError)
    }
  }

  // B8-profe (decisión F): inserta `profes_aulas`. El rol 'profe' ya se insertó
  // arriba (idempotente); si el vínculo de aula falla con 23505 no marcamos
  // `accepted_at` → un reintento (cuando se libere el slot de coordinadora)
  // encuentra el rol ya vivo (se da por bueno) y completa el vínculo.
  if (invitation.rol_objetivo === 'profe' && invitation.aula_id) {
    const { error: profeError } = await crearVinculoProfeAula(service, {
      profeId: user.id,
      aulaId: invitation.aula_id,
      tipoPersonalAula: invitation.tipo_personal_aula,
    })
    if (profeError) {
      logger.warn('acceptPending: vínculo profe↔aula falló', profeError)
      return fail(profeError)
    }
  }

  const { error: acceptedErr } = await service
    .from('invitaciones')
    .update({ accepted_at: new Date().toISOString() })
    .eq('id', invitation.id)
  // aviso: la invitación sigue en /profile/invitations de quien acaba de aceptarla (puede rechazarla) y como
  // pendiente en /admin/personal o /admin/direccion; el rol y los vínculos ya están.
  if (acceptedErr) {
    // El vínculo ya está hecho: lo mismo que arriba.
    escrituraSecundariaFallida('acceptPending: marcar invitación accepted_at', acceptedErr)
  }

  return ok({ rol: invitation.rol_objetivo })
}

export async function rejectPendingInvitation(invitationId: string): Promise<ActionResult<void>> {
  try {
    const supabase = await createClient()
    const user = { user: await usuarioOLanza(supabase, 'auth/actions/accept-invitation') }
    if (!user.user?.email) return fail('auth.invitation.errors.unauthenticated')

    const service = createServiceRoleClient()
    const { data: invitation, error } = await service
      .from('invitaciones')
      .select('id, email, accepted_at, rejected_at')
      .eq('id', invitationId)
      .maybeSingle()
    if (error) return fail('common.lectura_fallida')

    if (!invitation) return fail('auth.invitation.errors.invalid')
    if (invitation.email.toLowerCase() !== user.user.email.toLowerCase()) {
      return fail('auth.invitation.errors.email_mismatch')
    }
    if (invitation.accepted_at || invitation.rejected_at)
      return fail('auth.invitation.errors.invalid')

    // Censo C: si no se marca, no está rechazada (antes contestaba ok igual).
    const { error: rechazoErr } = await service
      .from('invitaciones')
      .update({ rejected_at: new Date().toISOString() })
      .eq('id', invitation.id)
    if (rechazoErr) return fail('auth.invitation.errors.update_failed')

    return ok(undefined)
  } catch (e) {
    return falloDeLectura(e)
  }
}
