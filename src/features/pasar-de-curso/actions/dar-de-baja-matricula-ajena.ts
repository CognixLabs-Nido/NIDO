'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'

import { darDeBajaMatriculaAjenaCore } from '../lib/baja-matricula-ajena'
import { matriculaAjenaSchema, type MatriculaAjenaInput } from '../schemas/rollover'
import { fail, type ActionResult } from '../../centros/types'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

/**
 * La salida del cierre bloqueado por un niño que ya no es del centro: Dirección da de baja su matrícula
 * del curso que se cierra (decisión del 2026-11-30, `docs/specs/fallos-leidos-c/decisiones/
 * 2026-11-30-el-nino-que-cambia-de-centro-dos-defensas-y-salida.md`).
 */
export async function darDeBajaMatriculaAjena(
  input: MatriculaAjenaInput
): Promise<ActionResult<void>> {
  try {
    const parsed = matriculaAjenaSchema.safeParse(input)
    if (!parsed.success)
      return fail(parsed.error.issues[0]?.message ?? 'rollover.validation.invalid')

    const supabase = await createClient()
    const res = await darDeBajaMatriculaAjenaCore(supabase, parsed.data.matricula_id)
    if (!res.success) return res

    revalidatePath('/[locale]/admin/pasar-de-curso', 'page')
    return res
  } catch (e) {
    return falloDeLectura(e)
  }
}
