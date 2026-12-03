import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { logger } from '@/shared/lib/logger'
import { borrarObjetosBucket } from '@/shared/lib/adjuntos/storage'

import type { Database } from '@/types/db'

import { enviarAvisos, prepararAvisoFamilia } from '../lib/avisar'
import { recolectarAdjuntosDe } from '../lib/fuentes-adjuntos'
import { ok, fail, type ActionResult } from '../types'

type Service = SupabaseClient<Database>
type Pendiente = Database['public']['Functions']['olvido_pendientes']['Returns'][number]

export interface ResultadoPurga {
  total: number
  purgados: number
  fallidos: number
}

/**
 * Barrido de purga del derecho al olvido (D: RPC manual ahora; cron pg_cron en A6).
 * Solo backend (`server-only`, NO server action, D1): lo importa como módulo la ruta del
 * cron (`api/cron/retencion`, tras `CRON_SECRET`). Con `'use server'` cualquiera podía
 * dispararlo por POST.
 * Para cada solicitud cuya gracia ha vencido, ejecuta la purga del sujeto y la
 * marca como `purgado_en`. Idempotente y REINTENTABLE: Storage, la única parte no-transaccional, va
 * ANTES del commit SQL, que es el punto único que fija `purgado_en`. Las invitaciones y la cuenta de
 * Auth van DENTRO de ese commit (`purgar_sujeto_db`, 20270223120000; se revoca la Decisión B para la
 * cuenta, 2026-12-02). Si algo falla, su solicitud sigue pendiente y se reintenta en la siguiente
 * pasada sin dañar a las demás.
 *
 * NO simula nunca, a propósito: no recibe `dryRun` y borra de verdad aunque el resto del cron esté
 * en simulación (`RETENCION_DRY_RUN`). Lo pidió la familia (o la titular en su nombre), la titular
 * lo confirmó y ya pasaron los días de gracia: no hay nada que verificar antes. La simulación es
 * para los plazos que el centro aplica solo. Decisión del responsable (ADR-0064).
 */
export async function purgarVencidos(): Promise<ActionResult<ResultadoPurga>> {
  const service = createServiceRoleClient()
  const { data: pendientes, error } = await service.rpc('olvido_pendientes')
  if (error) {
    logger.error('olvido: olvido_pendientes falló', error.message)
    return fail('No se pudieron listar las solicitudes vencidas')
  }

  let purgados = 0
  let fallidos = 0
  for (const p of pendientes ?? []) {
    try {
      await purgarYAvisar(service, p)
      purgados++
    } catch (e) {
      fallidos++
      logger.error(
        'olvido: purga de sujeto falló (se reintentará)',
        p.solicitud_id,
        e instanceof Error ? e.message : String(e)
      )
    }
  }

  return ok({ total: (pendientes ?? []).length, purgados, fallidos })
}

/**
 * Purga un sujeto y avisa a la familia de que sus datos se han borrado (spec, «Avisos»). El correo
 * se redacta ANTES, mientras aún se conoce la dirección (la purga anonimiza la cuenta), y sale
 * DESPUÉS, solo si la purga terminó: si falla y se reintenta mañana, no se repite. Si no se pudo redactar
 * (no se sabe a quién avisar), NO se purga en esta pasada: después de purgar ya no habría dirección, y la
 * familia no sabría nunca que se borró. Nada se ha escrito todavía, así que parar es reintentar en la
 * siguiente pasada (2026-12-03). Exportada para su test, con la purga inyectable.
 */
export async function purgarYAvisar(
  service: Service,
  p: Pendiente,
  purgar: (service: Service, p: Pendiente) => Promise<void> = purgarUno
): Promise<void> {
  const correos = await prepararAvisoFamilia(service, p.solicitud_id, 'borrada')
  if (correos === null)
    throw new Error(
      'el aviso de «borrada» no se pudo redactar: no se purga hasta la próxima pasada'
    )
  await purgar(service, p)
  await enviarAvisos(correos)
}

/**
 * Purga un único sujeto en el orden reintentable:
 *  0. ¿es su último centro? (multicentro, Fase 2) — solo usuario; un niño es de un centro;
 *  1. recolecta rutas de Storage vía el manifiesto (antes de anularlas en BD);
 *  2. borra los objetos de Storage (idempotente);
 *  3. punto de commit, UNA transacción: `purgar_sujeto_db` anonimiza el schema public, tacha y cierra
 *     las invitaciones de la persona, anonimiza su cuenta de Auth (en su último centro) y fija
 *     purgado_en. Si algo de eso falla, no queda nada a medias y la solicitud sigue en la cola.
 *
 * Si no es el último centro, todo va acotado al de la solicitud: su DNI de ese centro aquí, y en la
 * base sus invitaciones de ese centro; ni el avatar ni la cuenta de Auth, que son de la cuenta y se
 * van con el último. La respuesta sale de `olvido_es_ultimo_centro`, la misma función que usa
 * `purgar_sujeto_db`, así que la app y la BD deciden lo mismo. Exportada para su test.
 */
export async function purgarUno(service: Service, p: Pendiente): Promise<void> {
  // 0. ¿Último centro?
  let esUltimo = true
  if (p.sujeto_tipo === 'usuario') {
    const { data, error: uErr } = await service.rpc('olvido_es_ultimo_centro', {
      p_solicitud_id: p.solicitud_id,
    })
    if (uErr || data === null) {
      throw new Error(`olvido_es_ultimo_centro falló: ${uErr?.message ?? 'sin respuesta'}`)
    }
    esUltimo = data
  }

  // 1. Recolectar rutas de Storage mientras siguen siendo resolubles.
  const porBucket = await recolectarAdjuntosDe(service, p, esUltimo)

  // 2. Borrar objetos de Storage. Si Storage falla, `borrarObjetosBucket` lanza y la purga de este
  //    sujeto para ANTES de la base: las rutas siguen ahí y la pasada siguiente lo reintenta (censo C).
  //    Idempotente: una ruta que ya no existe no es un error.
  for (const [bucket, paths] of porBucket) {
    await borrarObjetosBucket(service, bucket, paths)
  }

  // 3. Commit: la base, las invitaciones y la cuenta de Auth, y la marca de purga, en una transacción.
  const { error } = await service.rpc('purgar_sujeto_db', { p_solicitud_id: p.solicitud_id })
  if (error) throw new Error(`purgar_sujeto_db falló: ${error.message}`)
}
