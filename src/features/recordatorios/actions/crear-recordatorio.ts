'use server'

import { revalidatePath } from 'next/cache'

import type { SupabaseClient } from '@supabase/supabase-js'

import { rolesEnCentro } from '@/features/centros/contexto/roles-del-usuario'
import { getAutorPushInfo } from '@/features/push/lib/audiencia'
import { enviarPushPorIdioma } from '@/features/push/lib/enviar-por-idioma'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { expandirDestinatariosRecordatorio } from '../lib/audiencia'
import {
  crearRecordatorioSchema,
  type CrearRecordatorioInput,
  type CrearRecordatorioParsed,
} from '../schemas/recordatorios'
import { fail, ok, type ActionResult } from '../types'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Crea un recordatorio granular (F6-C). El `centro_id` se resuelve server-side
 * según el destino:
 *  - familia_individual → del niño (`ninos.centro_id`).
 *  - familias_aula      → del aula (`aulas.centro_id`).
 *  - familias_centro / profe_individual / profes_centro / personal → del centro
 *    del usuario autenticado (`roles_usuario`). En el piloto single-centro hay uno.
 *
 * Tras el INSERT, push **inmediato** best-effort a la audiencia del destino
 * (reusa el pipeline F5.5). `personal` no notifica. Si el push falla, el
 * recordatorio ya está persistido.
 */
export async function crearRecordatorio(
  input: CrearRecordatorioInput
): Promise<ActionResult<{ recordatorio_id: string }>> {
  try {
    const parsed = crearRecordatorioSchema.safeParse(input)
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message ?? 'recordatorios.errors.creacion_fallo')
    }

    const supabase = await createClient()
    const userData = {
      user: await usuarioOLanza(supabase, 'recordatorios/actions/crear-recordatorio'),
    }
    const userId = userData.user?.id
    if (!userId) return fail('recordatorios.errors.no_autorizado')

    const result = await crearRecordatorioCore(supabase, userId, parsed.data)
    if (result.success) {
      revalidatePath('/[locale]/reminders', 'layout')
    }
    return result
  } catch (e) {
    return falloDeLectura(e)
  }
}

/**
 * Núcleo testeable: recibe cliente Supabase + `userId` explícitos. Los tests
 * unitarios inyectan un fake; los de integración usan `clientFor(testUser)`.
 * No depende de `revalidatePath`. El push va al final, best-effort.
 */
export async function crearRecordatorioCore(
  supabase: SupabaseClient<Database>,
  userId: string,
  data: CrearRecordatorioInput
): Promise<ActionResult<{ recordatorio_id: string }>> {
  try {
    // Re-parseamos para garantizar defaults/cross-field aunque el caller invoque
    // el core directamente (los tests pasan datos ya válidos).
    const reparsed = crearRecordatorioSchema.safeParse(data)
    if (!reparsed.success) {
      return fail(reparsed.error.issues[0]?.message ?? 'recordatorios.errors.creacion_fallo')
    }
    const d = reparsed.data

    // 1. Resolver centro_id según destino.
    const centroResult = await resolverCentroId(supabase, userId, d)
    if (!centroResult.success) return centroResult
    const centroId = centroResult.data

    // 2. INSERT. RLS WITH CHECK autoriza según destino. `creado_por` y, en
    //    personal, `usuario_destinatario_id` se fijan al propio usuario.
    const { data: creado, error: insErr } = await supabase
      .from('recordatorios')
      .insert({
        centro_id: centroId,
        destinatario: d.destinatario,
        nino_id: d.destinatario === 'familia_individual' ? d.nino_id! : null,
        aula_id: d.destinatario === 'familias_aula' ? d.aula_id! : null,
        usuario_destinatario_id:
          d.destinatario === 'personal'
            ? userId
            : d.destinatario === 'profe_individual'
              ? d.usuario_destinatario_id!
              : null,
        creado_por: userId,
        titulo: d.titulo,
        descripcion: d.descripcion ?? null,
        vencimiento: d.vencimiento ?? null,
      })
      .select('id')
      .single()

    if (insErr || !creado) {
      logger.warn('crearRecordatorio: insert', insErr?.message)
      if (insErr?.code === '42501') return fail('recordatorios.errors.no_autorizado')
      return fail('recordatorios.errors.creacion_fallo')
    }

    // 3. Push inmediato best-effort (no `personal`). Esperamos la promesa para
    //    que la lambda de Vercel no termine antes de que `web-push` complete.
    try {
      const destinatarios = await expandirDestinatariosRecordatorio(
        {
          destinatario: d.destinatario,
          centro_id: centroId,
          nino_id: d.destinatario === 'familia_individual' ? d.nino_id! : null,
          aula_id: d.destinatario === 'familias_aula' ? d.aula_id! : null,
          usuario_destinatario_id:
            d.destinatario === 'profe_individual' ? d.usuario_destinatario_id! : null,
        },
        userId
      )
      if (destinatarios.length > 0) {
        const autor = await getAutorPushInfo(userId)
        const cuerpo = d.titulo.length > 100 ? d.titulo.slice(0, 99) + '…' : d.titulo
        // En el idioma de cada destinatario: el enlace abre su página en su idioma.
        await enviarPushPorIdioma(destinatarios, (idioma) => ({
          titulo: autor.nombre,
          cuerpo,
          url: `/${idioma}/reminders`,
          datos: { tipo: 'recordatorio', recordatorio_id: creado.id },
        }))
      }
    } catch (err) {
      console.error('[crearRecordatorio] push notifications falló:', err)
    }

    return ok({ recordatorio_id: creado.id })
  } catch (e) {
    return falloDeLectura(e)
  }
}

/**
 * Resuelve el `centro_id` server-side según el destino. Para familia_individual
 * lo deriva del niño; para familias_aula, del aula; para el resto, el centro
 * EXPLÍCITO de la página (multicentro · Fase 1), si el usuario tiene rol en él.
 */
async function resolverCentroId(
  supabase: SupabaseClient<Database>,
  userId: string,
  d: CrearRecordatorioParsed
): Promise<ActionResult<string>> {
  if (d.destinatario === 'familia_individual') {
    const { data: nino, error } = await supabase
      .from('ninos')
      .select('centro_id')
      .eq('id', d.nino_id!)
      .maybeSingle()
    if (error) {
      logger.warn('crearRecordatorio: ninos.select', error.message)
      return fail('recordatorios.errors.creacion_fallo')
    }
    if (!nino) return fail('recordatorios.errors.nino_no_encontrado')
    return ok(nino.centro_id)
  }

  if (d.destinatario === 'familias_aula') {
    const { data: aula, error } = await supabase
      .from('aulas')
      .select('centro_id')
      .eq('id', d.aula_id!)
      .maybeSingle()
    if (error) {
      logger.warn('crearRecordatorio: aulas.select', error.message)
      return fail('recordatorios.errors.creacion_fallo')
    }
    if (!aula) return fail('recordatorios.errors.aula_no_encontrada')
    return ok(aula.centro_id)
  }

  // familias_centro / profe_individual / profes_centro / personal → el centro de la página.
  // Nunca un centro del usuario al azar; la RLS de `recordatorios` sigue decidiendo.
  const centro = d.centro_id ?? null
  if (!centro || !(await rolesEnCentro(supabase, userId, centro))) {
    return fail('recordatorios.errors.sin_centro')
  }
  return ok(centro)
}
