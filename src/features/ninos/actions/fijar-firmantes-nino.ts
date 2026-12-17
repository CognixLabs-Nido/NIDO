'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { esAdminDeCentroDeNino } from '@/features/alta/lib/authz-tutor'
import { fail, ok, type ActionResult } from '@/features/centros/types'
import { createClient } from '@/lib/supabase/server'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'
import { logger } from '@/shared/lib/logger'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

const inputSchema = z.object({
  ninoId: z.string().uuid(),
  ambos: z.boolean(),
})

/**
 * Decisión de Jose del 2026-12-03 (`docs/specs/fallos-leidos-c/decisiones/2026-12-03-firmar-los-dos-tutores-*`):
 * la directora lo marca en la ficha del niño; a priori firma un tutor, y si marca los dos, toda su
 * documentación los pide a los dos. Es por NIÑO, no una casilla por documento: las lecturas del estado de firma (`get-autorizacion-detalle`,
 * `estado-firma-instancias`) y la base (`medicacion_administrable_hoy`, `tiene_consentimiento_imagen`)
 * ya ponen `todos_los_principales` cuando el niño lo pide, por encima de lo que diga cada autorización.
 * Hasta hoy nadie podía marcarlo.
 *
 * UPDATE con la sesión: la RLS `ninos_admin_all` (`es_admin` del centro del niño) autoriza; la guarda
 * de servidor va antes para decir «no autorizado» en vez de «no encontrado».
 */
export async function fijarFirmantesNino(input: {
  ninoId: string
  ambos: boolean
}): Promise<ActionResult<void>> {
  try {
    const parsed = inputSchema.safeParse(input)
    if (!parsed.success) return fail('admin.ninos.firmantes.errors.invalido')
    const { ninoId, ambos } = parsed.data

    const supabase = await createClient()
    const userData = { user: await usuarioOLanza(supabase, 'ninos/actions/fijar-firmantes-nino') }
    if (!userData?.user) return fail('auth.invitation.errors.unauthenticated')
    if (!(await esAdminDeCentroDeNino(supabase, ninoId, userData.user.id)))
      return fail('admin.ninos.firmantes.errors.no_autorizado')

    const { data, error } = await supabase
      .from('ninos')
      .update({ requiere_ambos_firmantes: ambos })
      .eq('id', ninoId)
      .is('deleted_at', null)
      .select('id')
      .maybeSingle()
    if (error) {
      logger.warn('fijarFirmantesNino', error.code ?? 'sin_codigo')
      if (error.code === '42501') return fail('admin.ninos.firmantes.errors.no_autorizado')
      return fail('admin.ninos.firmantes.errors.guardado')
    }
    // RLS USING falso o niño dado de baja entre medias: 0 filas, sin error.
    if (!data) return fail('admin.ninos.firmantes.errors.no_encontrado')

    revalidatePath('/[locale]/admin/ninos/[id]', 'page')
    return ok(undefined)
  } catch (e) {
    return falloDeLectura(e)
  }
}
