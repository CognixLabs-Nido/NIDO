import type { SupabaseClient } from '@supabase/supabase-js'

import { escrituraSecundariaFallida } from '@/shared/lib/tras-escritura'
import { clasificarCuenta } from '@/features/auth/lib/clasificar-cuenta'
import { tieneRolesVivos } from '@/features/centros/contexto/roles-de-otros'
import { logger } from '@/shared/lib/logger'
import { CONSENT_OBLIGATORIOS, CONSENT_VERSIONS } from '@/shared/lib/consent-versions'
import type { Database } from '@/types/db'

import { fail, ok, type ActionResult } from '../actions/types'
import { cuentaHaOperado } from './cuenta-ha-operado'
import { llamarGoTrue } from './llamar-gotrue'

type ServiceClient = SupabaseClient<Database>

export interface CrearTutorDirectoParams {
  /** Cuenta del tutor: la Dirección teclea email + contraseña provisional. */
  email: string
  password: string
  /** Nombre completo REAL del tutor (nombre + apellidos tecleados por la Dirección). */
  nombreCompleto: string
  /** Idioma de la cuenta (metadata → `usuarios.idioma_preferido` vía handle_new_user). */
  idiomaPreferido: 'es' | 'en' | 'va'
}

/**
 * Modo "Completa Dirección" (F-2b-2a) — **solo la cuenta GoTrue + consentimientos**.
 *
 * FRONTERA LIMPIA: desde F-2b-2a el niño, la matrícula, la familia, el perfil del tutor
 * (`familia_tutores`), el rol y el vínculo los crea la RPC transaccional
 * `crear_o_anadir_a_familia` (atómica). Aquí NO queda NINGUNA escritura de esas entidades:
 * lo único fuera de la RPC es la cuenta de Supabase Auth (no es SQL → no puede ir dentro
 * de la transacción) y sus acuses de consentimiento presencial (best-effort, por usuario).
 *
 * Idempotencia del reintento: `clasificarCuenta` distingue `nueva`/`stub`/`real`. Si la RPC
 * falló tras crear la cuenta, el reintento la ve como `stub` (cuenta sin roles) y la
 * REUTILIZA (no re-crea, no falla por "email exists"); una cuenta `real` (ya operativa) se
 * rechaza (la resolución cuenta-existente llega en una fase posterior). GoTrue va envuelto en
 * `llamarGoTrue` (PR-A): un fallo de infraestructura devuelve `servicio_no_disponible` sin
 * dejar estado a medias.
 *
 * Consentimientos (términos/privacidad) — la familia firmó en PAPEL: se registran a nombre
 * del tutor con `metodo_firma='presencial'`. Si uno no entra, se para ANTES de la RPC (decisión del
 * 2026-12-03): sin términos ni privacidad registrados no hay base para tratar los datos de la familia,
 * y el alta por invitación ya para igual. Lo que queda es una cuenta sin roles, el mismo estado que deja
 * un fallo de la RPC, y el reintento de la Dirección la reutiliza (`stub`) y vuelve a registrarlos.
 * NO crea niño/matrícula/rol/vínculo: eso es la RPC.
 */
export async function crearTutorDirecto(
  service: ServiceClient,
  params: CrearTutorDirectoParams
): Promise<ActionResult<{ usuarioId: string }>> {
  // 1. Clasificar la cuenta del email (idempotencia del reintento). La detección va por la RPC
  //    `buscar_auth_user_por_email` (búsqueda EXACTA en auth.users por email, service_role):
  //    reemplaza a `listUsers()` sin paginar, que solo veía la 1.ª página (50) y fallaba con
  //    >50 usuarios (FIX B). La señal de "cuenta real" sigue siendo tener al menos un rol.
  const { data: authUser, error: buscarErr } = await service
    .rpc('buscar_auth_user_por_email', { p_email: params.email })
    .maybeSingle()
  if (buscarErr) {
    logger.warn('crearTutorDirecto buscar_auth_user_por_email', buscarErr.message)
    return fail('auth.invitation.errors.servicio_cuentas_no_disponible')
  }
  let tieneRoles = false
  if (authUser) {
    // Un fallo de lectura cuenta como «sin roles», como antes.
    tieneRoles = (await tieneRolesVivos(service, authUser.id)) === true
  }
  const clase = clasificarCuenta(Boolean(authUser), tieneRoles)
  // Cuenta operativa (con roles): no es un alta nueva. `completarEnDireccion` ya la manda a
  // invitar antes de llegar aquí; esto es la segunda capa.
  if (clase === 'real') return fail('auth.invitation.errors.email_already_registered')

  // Sin roles vivos no basta para ser un alta a medias: quien perdió su rol o el superusuario
  // también están así, y «reutilizar el stub» les fijaría una contraseña nueva (lo mismo que cerró
  // el PR 0a en la aceptación). Solo se reutiliza una cuenta que nunca operó.
  if (clase === 'stub' && authUser) {
    const operada = await cuentaHaOperado(service, authUser.id)
    if (operada === null) return fail('auth.invitation.errors.servicio_cuentas_no_disponible')
    if (operada) return fail('auth.invitation.errors.email_already_registered')
  }

  let usuarioId: string
  if (clase === 'stub' && authUser) {
    // Reintento: completa el stub (fija password real, confirma email y metadata) SIN re-crear.
    const {
      data: updated,
      error: updateErr,
      indisponible: updIndisponible,
    } = await llamarGoTrue('updateUserById', () =>
      service.auth.admin.updateUserById(authUser.id, {
        password: params.password,
        email_confirm: true,
        user_metadata: {
          nombre_completo: params.nombreCompleto,
          idioma_preferido: params.idiomaPreferido,
        },
      })
    )
    if (updIndisponible) return fail('auth.invitation.errors.servicio_cuentas_no_disponible')
    if (updateErr || !updated?.user) {
      logger.warn('crearTutorDirecto updateUserById', updateErr?.message)
      return fail('auth.invitation.errors.create_failed')
    }
    usuarioId = updated.user.id
    // El stub ya tenía su fila en `usuarios` (handle_new_user): el idioma se copia también ahí.
    const { error: idiomaErr } = await service
      .from('usuarios')
      .update({ idioma_preferido: params.idiomaPreferido })
      .eq('id', usuarioId)
    // basta-sentry: cosmético; la cuenta funciona y solo los push y correos le llegan en el idioma de la
    // invitación anterior.
    if (idiomaErr) escrituraSecundariaFallida('crearTutorDirecto idioma_preferido', idiomaErr)
  } else {
    // Cuenta nueva con credenciales de la Dirección. `email_confirm:true` la deja usable ya;
    // `handle_new_user` puebla `public.usuarios` con el nombre REAL de la metadata.
    const {
      data: created,
      error: createErr,
      indisponible: creaIndisponible,
    } = await llamarGoTrue('createUser', () =>
      service.auth.admin.createUser({
        email: params.email,
        password: params.password,
        email_confirm: true,
        user_metadata: {
          nombre_completo: params.nombreCompleto,
          idioma_preferido: params.idiomaPreferido,
        },
      })
    )
    if (creaIndisponible) return fail('auth.invitation.errors.servicio_cuentas_no_disponible')
    if (createErr || !created?.user) {
      logger.warn('crearTutorDirecto createUser', createErr?.message)
      const dup =
        createErr?.status === 422 ||
        (createErr?.message ?? '').toLowerCase().includes('already') ||
        (createErr?.message ?? '').toLowerCase().includes('registered')
      return fail(
        dup
          ? 'auth.invitation.errors.email_already_registered'
          : 'auth.invitation.errors.create_failed'
      )
    }
    usuarioId = created.user.id
  }

  // 2. Acuses obligatorios (términos + privacidad) A NOMBRE DEL TUTOR, marcados PRESENCIAL. Sin ellos
  //    no hay alta: se para aquí, antes de la RPC, y la Dirección lo reintenta (ver la cabecera).
  for (const tipo of CONSENT_OBLIGATORIOS) {
    const { error: consentErr } = await service.rpc('registrar_consentimiento', {
      p_usuario_id: usuarioId,
      p_tipo: tipo,
      p_version: CONSENT_VERSIONS[tipo],
      p_metodo: 'presencial',
    })
    if (consentErr) {
      logger.error('crearTutorDirecto consentimiento presencial', { tipo, code: consentErr.code })
      return fail('auth.invitation.errors.consentimiento_no_registrado')
    }
  }

  return ok({ usuarioId })
}
