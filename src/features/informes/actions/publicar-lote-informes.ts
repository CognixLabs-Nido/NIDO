'use server'

import { revalidatePath } from 'next/cache'

import { createClient } from '@/lib/supabase/server'

import { aplicarMatriculaActiva } from '@/features/matriculas/lib/matricula-activa'

import { parseRespuestas } from '../lib/estructura'
import { resumenLote, type ResumenLote } from '../lib/lote'
import { publicarLoteSchema, type PublicarLoteInput } from '../schemas/informes'
import { fail, ok, type ActionResult } from '../types'

import { publicarInforme } from './gestionar-informe'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

const E = 'informes.campana.errors'

function revalidarLote(): void {
  revalidatePath('/[locale]/teacher/informes', 'page')
  revalidatePath('/[locale]/admin/informes/campanas', 'page')
}

/**
 * Publica en lote (F9-5-3) los informes en **borrador** de una campaña **abierta**:
 * una aula (profe o dirección) o todas las del curso de la campaña (dirección "por
 * centro", sin `aula_id`). **Best-effort (Q8/Q5)**: reusa `publicarInforme` por
 * informe — publica los **completos** (todos los ítems valorados) y deja los
 * incompletos en borrador; **no crea ni rellena nada**. Cada publicación sella su
 * `notificado_at` (avisa a la familia una sola vez). La RLS de `informes_evolucion`
 * acota qué puede publicar cada rol (redactora de su aula; dirección del centro;
 * técnico/apoyo no). Devuelve el resumen `{ total, publicados, incompletos }`.
 */
export async function publicarLoteInformes(
  input: PublicarLoteInput
): Promise<ActionResult<ResumenLote>> {
  try {
    const supabase = await createClient()
    const user = await usuarioOLanza(supabase, 'informes/actions/publicar-lote-informes')
    if (!user) return fail(`${E}.no_autorizado`)

    const parsed = publicarLoteSchema.safeParse(input)
    if (!parsed.success) return fail(`${E}.lote_fallo`)
    const { campana_id, aula_id } = parsed.data

    // Centro del registro: el de la campaña. Tiene que existir y estar ABIERTA (no se publica en
    // lote sobre una cerrada); la RLS de `campanas_informe` ya restringe al staff de su centro.
    // Las aulas indicadas tienen que ser de ese centro.
    const { data: campana, error: errCampana } = await supabase
      .from('campanas_informe')
      .select('curso_academico_id, periodo, estado, centro_id')
      .eq('id', campana_id)
      .maybeSingle()
    // Censo C: una lectura caída no es «no se pudo publicar el lote» ni «0 informes».
    if (errCampana) return fail('common.lectura_fallida')
    if (!campana || campana.estado !== 'abierta') {
      return fail(`${E}.lote_fallo`)
    }

    // Aulas objetivo: la indicada, o todas las del curso (dirección "por centro").
    let aulaIds: string[]
    if (aula_id) {
      const { data: aula, error: errAula } = await supabase
        .from('aulas')
        .select('id')
        .eq('id', aula_id)
        .eq('centro_id', campana.centro_id)
        .maybeSingle()
      if (errAula) return fail('common.lectura_fallida')
      if (!aula) return fail(`${E}.lote_fallo`)
      aulaIds = [aula_id]
    } else {
      const { data: aulas, error } = await supabase
        .from('aulas_curso')
        .select('aula_id, aula:aulas!inner(deleted_at)')
        .eq('curso_academico_id', campana.curso_academico_id)
      if (error) return fail('common.lectura_fallida')
      aulaIds = (aulas ?? [])
        .filter((r) => r.aula && r.aula.deleted_at === null)
        .map((r) => r.aula_id)
    }
    if (aulaIds.length === 0) return ok({ total: 0, publicados: 0, incompletos: 0, fallidos: 0 })

    // Niños con matrícula activa en esas aulas (Q3: bajas excluidas).
    const { data: mat, error: errMat } = await aplicarMatriculaActiva(
      supabase.from('matriculas').select('nino_id').in('aula_id', aulaIds)
    )
    // Va por un helper que devuelve el builder (la regla de lint no la ve): sin ella, «0 niños» y ok.
    if (errMat) return fail('common.lectura_fallida')
    const ninoIds = (mat ?? []).map((m) => m.nino_id)
    if (ninoIds.length === 0) return ok({ total: 0, publicados: 0, incompletos: 0, fallidos: 0 })

    // Informes en BORRADOR de la terna (curso, período) de esos niños. Los publicados
    // ya están; los "sin empezar" no existen como fila (no se crean — Q5).
    const { data: borradores, error: errorLectura } = await supabase
      .from('informes_evolucion')
      .select('id, respuestas, observaciones_generales')
      .eq('curso_academico_id', campana.curso_academico_id)
      .eq('periodo', campana.periodo)
      .eq('estado', 'borrador')
      .in('nino_id', ninoIds)
    if (errorLectura) return fail('common.lectura_fallida')
    const lista = borradores ?? []
    if (lista.length === 0) return ok({ total: 0, publicados: 0, incompletos: 0, fallidos: 0 })

    // Best-effort: `publicarInforme` valida "todos valorados" y publica; los
    // incompletos devuelven fail y se quedan en borrador. Secuencial (volumen pequeño).
    const resultados: ActionResult<{ informe_id: string }>[] = []
    for (const b of lista) {
      resultados.push(
        await publicarInforme({
          informe_id: b.id,
          respuestas: parseRespuestas(b.respuestas),
          observaciones_generales: b.observaciones_generales,
        })
      )
    }

    revalidarLote()
    return ok(resumenLote(resultados))
  } catch (e) {
    return falloDeLectura(e)
  }
}
