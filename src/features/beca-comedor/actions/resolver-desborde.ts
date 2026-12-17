'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'

import { usuarioAdminEn } from '@/features/centros/contexto/roles-del-usuario'
import { fail, ok, type ActionResult } from '@/features/centros/types'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { origenExceso } from '../lib/origen-exceso'
import { mesSiguiente, repartirExceso, type BecaNino } from '../lib/reparto-desborde'
import { resolverDesbordeSchema, type ResolverDesbordeInput } from '../schemas/beca-comedor'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'

const RUTA = '/[locale]/admin/cuotas'
const ERR = 'admin.cuotas.beca_comedor.desborde.errors'

// PR-1c: el HINT de cada RAISE de `resolver_sobrante_cheque`, a su clave.
/** Las respuestas de `resolver_desborde_beca` (20270226120000), por su HINT. */
const POR_HINT_BECA: Record<string, string> = {
  no_existe: `${ERR}.no_existe`,
  ya_resuelto: `${ERR}.ya_resuelto`,
  via_invalida: `${ERR}.invalid`,
  mes_siguiente_cerrado: `${ERR}.mes_siguiente_cerrado`,
  sin_hijos: `${ERR}.sin_hijos`,
  sin_becas: `${ERR}.sin_becas`,
  descuadre: `${ERR}.descuadre`,
}

const POR_HINT_CHEQUE: Record<string, string> = {
  no_existe: `${ERR}.no_existe`,
  ya_resuelto: `${ERR}.ya_resuelto`,
  via_invalida: `${ERR}.invalid`,
  sin_hijos: `${ERR}.sin_hijos_cheque`,
  recibo_siguiente_cerrado: `${ERR}.recibo_siguiente_cerrado`,
  mes_siguiente_cerrado: `${ERR}.mes_siguiente_cerrado`,
}

type Supa = SupabaseClient<Database>

/**
 * ¿El mes (año, mes) del centro está CERRADO? (fila en cierre_mensual). `null`: no se pudo leer (censo C):
 * antes era «abierto», y se difería a un mes cerrado.
 */
async function mesEstaCerrado(
  supabase: Supa,
  centroId: string,
  anio: number,
  mes: number
): Promise<boolean | null> {
  const { data, error } = await supabase
    .from('cierre_mensual')
    .select('id')
    .eq('centro_id', centroId)
    .eq('anio', anio)
    .eq('mes', mes)
    .maybeSingle()
  if (error) return null
  return data != null
}

/**
 * V2-4 — RESOLVER el desborde de un recibo por una de las DOS vías:
 *   · 'diferir'       → crea tramos `origen='resto'` (reparto por niño, resto mayor) con
 *                       aplicación en el MES SIGUIENTE. Regen-safe: el motor los reaplica y
 *                       re-capa (nunca deja el recibo en negativo). Se guarda via='reducir'.
 *   · 'transferencia' → crea/activa la fila beca_comedor_transferencia (por familia,
 *                       importe = exceso, estado 'pendiente'). El listado vive en Remesas.
 *
 * En ambas marca el desborde como RESUELTO (vía + resuelto_por/at). No toca el motor ni el
 * modelo. Claim atómico del desborde (pendiente→resuelto) antes del efecto; si el efecto
 * falla, revierte el claim. RLS admin del centro es la puerta.
 *
 * PR-1c: el sobrante de un cheque (`origen = 'cheque'`) lo resuelve entero la BD, en una
 * transacción (`resolver_sobrante_cheque`): diferir es una línea de saldo a favor en el recibo del
 * mes siguiente, y transferencia, la misma fila de transferencia con su origen.
 */
export async function resolverDesborde(
  input: ResolverDesbordeInput
): Promise<ActionResult<{ via: 'diferir' | 'transferencia'; n: number }>> {
  try {
    const parsed = resolverDesbordeSchema.safeParse(input)
    if (!parsed.success) return fail(`${ERR}.invalid`)
    const { recibo_id, via, origen } = parsed.data

    const supabase = await createClient()

    // Desborde de este recibo y de ese origen (RLS ya restringe a admin del centro): un recibo puede
    // tener el de su beca y el sobrante de su cheque (PR-1c). `*` para leer el origen también antes
    // de que exista la columna. Su centro es el de la acción (multicentro · Fase 1), no el centro
    // activo, y se exige ser admin en él.
    const { data: desbordes, error: errDesbordes } = await supabase
      .from('beca_comedor_desborde')
      .select('*')
      .eq('recibo_id', recibo_id)
    // Censo C: una lectura caída no es «no hay un desborde pendiente».
    if (errDesbordes) return fail('common.lectura_fallida')
    const desborde = (desbordes ?? []).find((d) => origenExceso(d) === origen)
    if (!desborde) return fail(`${ERR}.no_existe`)
    const centroId = desborde.centro_id
    if (!(await usuarioAdminEn(supabase, centroId))) return fail(`${ERR}.no_autorizado`)
    if (desborde.estado !== 'pendiente') return fail(`${ERR}.ya_resuelto`)

    // Dos caminos, cada uno en su función, y el de la beca escrito PRIMERO: el del cheque escribe (la BD
    // lo resuelve entero) y las lecturas de la beca no pueden quedar «detrás» de esa escritura en el texto.
    // `nido/parada-tras-escritura` y el escáner de cadena leen en orden, no por caminos (run 45906436408).
    if (origen !== 'cheque') return await resolverDesbordeBeca(supabase, desborde, centroId, via)
    return await resolverSobranteCheque(supabase, recibo_id, via)
  } catch (e) {
    return falloDeLectura(e)
  }
}

/** El desborde de una beca: preparar el efecto, reclamarlo (pendiente → resuelto) y aplicarlo. */
async function resolverDesbordeBeca(
  supabase: Supa,
  desborde: Database['public']['Tables']['beca_comedor_desborde']['Row'],
  centroId: string,
  via: 'diferir' | 'transferencia'
): Promise<ActionResult<{ via: 'diferir' | 'transferencia'; n: number }>> {
  // ── Preparar el efecto ANTES del claim (para validar sin dejar el desborde a medias) ──
  let restoRows: Database['public']['Tables']['beca_comedor_tramo']['Insert'][] = []
  let sig: { anio: number; mes: number } | null = null

  if (via === 'diferir') {
    sig = mesSiguiente(desborde.anio, desborde.mes)
    const cerrado = await mesEstaCerrado(supabase, centroId, sig.anio, sig.mes)
    if (cerrado === null) return fail('common.lectura_fallida')
    if (cerrado) return fail(`${ERR}.mes_siguiente_cerrado`)

    // Hijos ACTIVOS de la familia.
    const { data: ninos, error: errNinos } = await supabase
      .from('ninos')
      .select('id, matriculas!inner(estado, fecha_baja, deleted_at)')
      .eq('familia_id', desborde.familia_id)
      .eq('matriculas.estado', 'activa')
      .is('matriculas.fecha_baja', null)
      .is('matriculas.deleted_at', null)
      .is('deleted_at', null)
    // Censo C: sin leerlos no es «la familia no tiene hijos activos».
    if (errNinos) return fail('common.lectura_fallida')
    const ninoIds = [...new Set((ninos ?? []).map((n) => n.id))]
    if (ninoIds.length === 0) return fail(`${ERR}.sin_hijos`)

    // Beca de cada hijo en el desborde = los tramos que descuenta ESTE recibo: los de sus
    // líneas de beca (PR-5, `lineas_recibo.beca_tramo_id`), que es lo que sumó el motor. No
    // «los pendientes del mes»: un tramo pasa a `aplicada` al validarse su recibo, y una carga
    // creada después de generar el borrador está pendiente pero no está en él.
    const { data: lineasBeca, error: errLineas } = await supabase
      .from('lineas_recibo')
      .select('beca_tramo_id')
      .eq('centro_id', centroId)
      .eq('recibo_id', desborde.recibo_id)
      .not('beca_tramo_id', 'is', null)
    // Censo C: sin las líneas no es «no hay becas que repartir».
    if (errLineas) return fail('common.lectura_fallida')
    const tramoIds = [
      ...new Set((lineasBeca ?? []).flatMap((l) => (l.beca_tramo_id ? [l.beca_tramo_id] : []))),
    ]
    const { data: tramos, error: errTramos } =
      tramoIds.length === 0
        ? { data: [], error: null }
        : await supabase
            .from('beca_comedor_tramo')
            .select('nino_id, importe_centimos, curso_academico_id')
            .eq('centro_id', centroId)
            .in('id', tramoIds)
            .in('nino_id', ninoIds)
    // Censo C: sin los tramos, el reparto dejaba fuera a quien no se leyó (o decía «sin becas»).
    if (errTramos) return fail('common.lectura_fallida')

    const becaPorNino = new Map<string, number>()
    const cursoPorNino = new Map<string, string>()
    for (const t of tramos ?? []) {
      becaPorNino.set(t.nino_id, (becaPorNino.get(t.nino_id) ?? 0) + t.importe_centimos)
      cursoPorNino.set(t.nino_id, t.curso_academico_id)
    }
    const becas: BecaNino[] = [...becaPorNino].map(([ninoId, becaCentimos]) => ({
      ninoId,
      becaCentimos,
    }))

    const reparto = repartirExceso(desborde.exceso_centimos, becas)
    if (reparto.length === 0) return fail(`${ERR}.sin_becas`)
    // Invariante del reparto (resto mayor): suma EXACTA. Nunca debería fallar; si falla,
    // NO dejamos descuadrar el recibo — abortamos.
    const sumado = reparto.reduce((acc, r) => acc + r.restoCentimos, 0)
    if (sumado !== desborde.exceso_centimos) {
      logger.error('resolverDesborde descuadre reparto', {
        exceso: desborde.exceso_centimos,
        sumado,
      })
      return fail(`${ERR}.descuadre`)
    }

    restoRows = reparto.map((r) => ({
      centro_id: centroId,
      nino_id: r.ninoId,
      curso_academico_id: cursoPorNino.get(r.ninoId)!,
      anio_correspondiente: desborde.anio,
      mes_correspondiente: desborde.mes,
      anio_aplicacion: sig!.anio,
      mes_aplicacion: sig!.mes,
      importe_centimos: r.restoCentimos,
      origen: 'resto' as const,
      estado: 'pendiente' as const,
    }))
  }

  // ── Reclamar y aplicar, en UNA transacción (resolver_desborde_beca, 20270226120000) ──
  // Antes la app lo marcaba resuelto y aplicaba después: si el efecto fallaba y la vuelta atrás también, quedaba
  // «resuelto» sin aplicar y nadie podía reintentarlo. Ahora o se hacen las dos cosas o ninguna.
  const { data: n, error } = await supabase.rpc('resolver_desborde_beca', {
    p_desborde_id: desborde.id,
    p_via: via,
    p_restos: restoRows.map((r) => ({
      nino_id: r.nino_id,
      curso_academico_id: r.curso_academico_id,
      importe_centimos: r.importe_centimos,
    })),
  })
  if (error) {
    logger.warn('resolverDesborde beca', error.message)
    if (error.code === '42501') return fail(`${ERR}.no_autorizado`)
    const clave = error.hint ? POR_HINT_BECA[error.hint] : undefined
    return fail(clave ?? `${ERR}.save_failed`)
  }

  revalidatePath(RUTA, 'page')
  return ok({ via, n: typeof n === 'number' ? n : 0 })
}

/** PR-1c: el sobrante de un cheque, entero en la BD (`resolver_sobrante_cheque`), en una transacción. */
async function resolverSobranteCheque(
  supabase: Supa,
  reciboId: string,
  via: 'diferir' | 'transferencia'
): Promise<ActionResult<{ via: 'diferir' | 'transferencia'; n: number }>> {
  const { error } = await supabase.rpc('resolver_sobrante_cheque', {
    p_recibo_id: reciboId,
    p_via: via,
  })
  if (error) {
    logger.warn('resolverDesborde cheque', error.message)
    if (error.code === '42501') return fail(`${ERR}.no_autorizado`)
    const clave = error.hint ? POR_HINT_CHEQUE[error.hint] : undefined
    return fail(clave ?? `${ERR}.save_failed`)
  }
  revalidatePath(RUTA, 'page')
  return ok({ via, n: 1 })
}
