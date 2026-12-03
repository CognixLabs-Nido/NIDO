import { z } from 'zod'

import { TIPO_PERSONAL_AULA } from '@/features/profes-aulas/types'
import { parentescoEnum } from '@/features/vinculos/schemas/vinculo'

import { passwordSchema } from './password'

// Sin `admin`: la admin es una por centro (`idx_roles_usuario_una_admin_viva`) y se cambia por
// traspaso (`traspasar_admin`). Desde un centro, la nueva admin se invita como directora y se le
// traspasa. Solo la plataforma invita a una admin, y solo a un centro sin admin viva
// (`platform_invitar_admin`, Fase 5); si el centro consigue una entre medias, la aceptación lo dice.
export const userRoleSchema = z.enum(['directora', 'profe', 'tutor_legal', 'autorizado'])

// El admin solo elige principal/secundario para tutor_legal; autorizado → 'autorizado'
// y directora/profe → NULL los fija la acción (no se piden en el input).
export const tutorTipoVinculoEnum = z.enum(['tutor_legal_principal', 'tutor_legal_secundario'])

// Idioma del correo de invitación (y de la página a la que lleva). Lo elige la Dirección al
// invitar; por defecto, castellano. Orden de presentación en el selector: es, va, en.
export const IDIOMAS_CORREO = ['es', 'va', 'en'] as const
export const idiomaCorreoEnum = z.enum(IDIOMAS_CORREO)
export type IdiomaCorreo = z.infer<typeof idiomaCorreoEnum>

export const sendInvitationSchema = z
  .object({
    email: z.string().email({ message: 'auth.validation.email_invalid' }),
    rolObjetivo: userRoleSchema,
    centroId: z.string().uuid(),
    ninoId: z.string().uuid().optional(),
    aulaId: z.string().uuid().optional(),
    tipoVinculo: tutorTipoVinculoEnum.optional(),
    // Sin idioma (reenvío de una invitación pendiente) → se conserva el de la cuenta provisional,
    // o castellano si no hay. Ver `prepararIdiomaInvitacion`.
    idioma: idiomaCorreoEnum.optional(),
  })
  .refine(
    (data) => (['tutor_legal', 'autorizado'].includes(data.rolObjetivo) ? !!data.ninoId : true),
    {
      message: 'auth.validation.nino_id_required',
      path: ['ninoId'],
    }
  )
  .refine((data) => (data.rolObjetivo === 'profe' ? !!data.aulaId : true), {
    message: 'auth.validation.aula_id_required',
    path: ['aulaId'],
  })
  .refine((data) => (data.tipoVinculo ? data.rolObjetivo === 'tutor_legal' : true), {
    // tipoVinculo solo aplica a tutor_legal (principal/secundario).
    message: 'auth.validation.tipo_vinculo_invalido',
    path: ['tipoVinculo'],
  })

// Onboarding de profesor (F11-C-1): la dirección invita a un profe fijando su
// nombre, email, un aula y su "rol" en el aula (tipo_personal_aula). El centro se
// deriva server-side del aula (no se pide). El user_role siempre es 'profe'.
export const invitarProfeSchema = z.object({
  nombreCompleto: z.string().min(2, 'auth.validation.nombre_invalido').max(120),
  email: z.string().email({ message: 'auth.validation.email_invalid' }),
  aulaId: z.string().uuid('auth.validation.aula_id_required'),
  // Sin valor de partida: la dirección elige el rol (2026-12-03, la forma (d)).
  tipoPersonalAula: z.enum(TIPO_PERSONAL_AULA, {
    message: 'auth.validation.tipo_personal_required',
  }),
  idioma: idiomaCorreoEnum.optional(),
})

export const acceptInvitationSchema = z
  .object({
    token: z.string().uuid(),
    nombreCompleto: z.string().min(2).max(120),
    password: passwordSchema,
    idiomaPreferido: z.enum(['es', 'en', 'va']),
    aceptaTerminos: z.literal(true, { message: 'auth.validation.terms_required' }),
    aceptaPrivacidad: z.literal(true, { message: 'auth.validation.privacy_required' }),
    // Parentesco del vínculo familiar (el tutor lo declara). Opcional en el schema:
    // la acción lo EXIGE cuando la invitación es de rol familiar (tutor_legal/autorizado).
    parentesco: parentescoEnum.optional(),
    descripcionParentesco: z.string().max(120).optional().nullable(),
  })
  .refine((d) => (d.parentesco === 'otro' ? !!d.descripcionParentesco : true), {
    message: 'vinculo.validation.descripcion_requerida',
    path: ['descripcionParentesco'],
  })

export type UserRole = z.infer<typeof userRoleSchema>
export type SendInvitationInput = z.infer<typeof sendInvitationSchema>
export type InvitarProfeInput = z.infer<typeof invitarProfeSchema>
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>
