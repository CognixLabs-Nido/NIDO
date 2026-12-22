import { tutorCompleto } from '@/features/alta/lib/datos-tutor'
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { leerFichaGestion } from '@/features/ninos/lib/ficha-gestion'
import { leerTarjetasSanitarias } from '@/features/ninos/lib/tarjeta-sanitaria'
import {
  filasServicios,
  ofreceServicios,
  sinContestar,
} from '@/features/peticion-servicios/lib/peticion'
import { leerPeticionServicios } from '@/features/peticion-servicios/queries/leer-peticion-servicios'
import { porContestar } from '@/features/gastos-gestion/lib/gastos'
import { leerGastosGestion } from '@/features/gastos-gestion/queries/leer-gastos-gestion'
import { logger } from '@/shared/lib/logger'

import type { Database } from '@/types/db'

import { avanceAlta, type LineaAvance, type SenalesAvance } from '../lib/avance-alta'

type Client = SupabaseClient<Database>

/**
 * Lo que lleva hecho cada alta (`avance-alta.ts`), leído con la **sesión de Dirección**. Cada fuente
 * la abre a Dirección del centro su RLS: `ninos`, `familia_tutores` y `mandatos_sepa` por `es_admin`
 * del centro; `consentimientos` si el tutor tiene rol en el centro (el que firma en el alta lo tiene
 * desde que acepta), también la respuesta a la imagen (fase 10: un «sí» o un «no» vigente de algún
 * tutor; antes, solo el «sí», por `existe_consentimiento_imagen`); los documentos del centro por
 * `documentos_firma_nino` (`es_admin` del centro del niño), las mismas señales que el gate de
 * `finalizarAlta`.
 *
 * NULL si alguna lectura falla: quien lo pinta dice que no se pudo leer, nunca «falta» por un error
 * (un «falta» falso manda a la directora a llamar por algo que la familia ya hizo).
 *
 * El médico es el acuse de **cualquier** tutor del niño; el gate pide el del tutor que finaliza.
 * Para enseñar si está hecho basta uno, y el gate sigue siendo quien decide al finalizar.
 */
export async function getAvanceAltas(
  supabase: Client,
  centroId: string,
  ninoIds: string[]
): Promise<Map<string, LineaAvance[]> | null> {
  const resultado = new Map<string, LineaAvance[]>()
  if (ninoIds.length === 0) return resultado

  const falla = (fuente: string, mensaje: string | undefined) => {
    logger.warn('avance del alta', fuente, mensaje ?? 'sin respuesta')
    return null
  }

  const [ninosR, gestion, tarjetas, medicoR, centroR] = await Promise.all([
    supabase.from('ninos').select('id, familia_id').eq('centro_id', centroId).in('id', ninoIds),
    // El libro de familia es de gestión (`20270115120000`): de la función, que a la Dirección le
    // contesta todos los de su centro.
    leerFichaGestion(supabase, ninoIds),
    // Fase 7: la tarjeta sanitaria, por `sip_de_ninos` (a la Dirección le contesta los de su centro).
    leerTarjetasSanitarias(supabase, ninoIds),
    supabase
      .from('consentimientos')
      .select('nino_id')
      .eq('tipo', 'datos_medicos')
      .is('revocado_en', null)
      .in('nino_id', ninoIds),
    supabase.from('centros').select('identificador_acreedor').eq('id', centroId).maybeSingle(),
  ])
  if (ninosR.error || !ninosR.data) return falla('ninos', ninosR.error?.message)
  if (!gestion) return falla('ninos', 'ficha_gestion_ninos no se lee')
  if (!tarjetas) return falla('ninos', 'sip_de_ninos no se lee')
  if (medicoR.error) return falla('consentimientos', medicoR.error.message)
  if (centroR.error || !centroR.data) return falla('centros', centroR.error?.message)

  const familias = [...new Set(ninosR.data.map((n) => n.familia_id))]
  const [tutoresR, mandatosR, imagenesR, documentos, peticiones, gastos] = await Promise.all([
    // Por `tutores_de_familia` (fase 6): los datos que exige el cierre no se leen con la sesión.
    Promise.all(
      familias.map(async (f) => ({
        f,
        r: await supabase.rpc('tutores_de_familia', { p_familia_id: f }),
      }))
    ),
    supabase
      .from('mandatos_sepa')
      .select('familia_id')
      .eq('centro_id', centroId)
      .eq('estado', 'activo')
      .is('deleted_at', null)
      .in('familia_id', familias),
    // La imagen (fase 10, 10a-2): contestada, sí o no, por algún tutor. Como el médico, basta uno
    // para enseñarlo hecho; al finalizar decide el gate, que pide la respuesta de quien cierra.
    supabase
      .from('consentimientos')
      .select('nino_id')
      .in('tipo', ['imagen', 'imagen_denegada'])
      .is('revocado_en', null)
      .in('nino_id', ninoIds),
    Promise.all(ninoIds.map((id) => supabase.rpc('documentos_firma_nino', { p_nino_id: id }))),
    // Fase 8b: lo que se ofrece y lo contestado, con la regla del gate.
    Promise.all(ninoIds.map((id) => leerPeticionServicios(supabase, id))),
    // Fase 9: los gastos de gestión del curso del alta, con la regla del gate.
    Promise.all(ninoIds.map((id) => leerGastosGestion(supabase, id))),
  ])
  const tutoresFallo = tutoresR.find(
    ({ r }) => r.error || (r.data ?? []).some((t) => !t.ve_personales)
  )
  if (tutoresFallo)
    return falla('tutores_de_familia', tutoresFallo.r.error?.message ?? 'sin permiso')
  const tutoresDe = new Map(tutoresR.map(({ f, r }) => [f, r.data ?? []]))
  if (mandatosR.error || !mandatosR.data) return falla('mandatos_sepa', mandatosR.error?.message)
  if (imagenesR.error || !imagenesR.data) return falla('consentimientos', imagenesR.error?.message)
  const contestadaImagen = new Set(imagenesR.data.map((c) => c.nino_id))
  const documentosFallo = documentos.find((r) => r.error || !r.data)
  if (documentosFallo) return falla('documentos_firma_nino', documentosFallo.error?.message)
  if (peticiones.some((p) => !p.ok)) return falla('peticion_servicio', 'no se lee')
  if (gastos.some((g) => !g.ok)) return falla('gastos_gestion', 'no se lee')

  const medico = new Set((medicoR.data ?? []).map((c) => c.nino_id))
  const conMandato = new Set(mandatosR.data.map((m) => m.familia_id))
  const centroConCid = Boolean(centroR.data.identificador_acreedor?.trim())

  for (const [i, ninoId] of ninoIds.entries()) {
    const nino = ninosR.data.find((n) => n.id === ninoId)
    if (!nino) return falla('ninos', 'un niño de la lista no se lee')
    const deFamilia = tutoresDe.get(nino.familia_id) ?? []
    const titular = deFamilia.find((t) => t.rol_familia === 'titular')
    const segundo = deFamilia.find((t) => t.rol_familia !== 'titular')
    const senales: SenalesAvance = {
      documentosCentro: documentos[i]?.data ?? [],
      libroFamilia: Boolean(gestion.get(nino.id)?.libro_familia_path),
      sip: Boolean(tarjetas.get(nino.id)?.sip),
      imagen: contestadaImagen.has(ninoId),
      tutor1: Boolean(titular && tutorCompleto(titular)),
      tutor2: !segundo ? 'no_hay' : tutorCompleto(segundo) ? 'completo' : 'incompleto',
      medico: medico.has(ninoId),
      mandato: conMandato.has(nino.familia_id),
      centroConCid,
      servicios: servicios(peticiones[i]),
      gastos: lineaGastos(gastos[i]),
    }
    resultado.set(ninoId, avanceAlta(senales))
  }
  return resultado
}

/** La línea de servicios de un niño: la misma regla que el gate de `finalizarAlta`. */
function servicios(p: Awaited<ReturnType<typeof leerPeticionServicios>> | undefined) {
  if (!p?.ok || !ofreceServicios(p.opciones)) return 'no_ofrece' as const
  return sinContestar(filasServicios(p.opciones), p.respuestas).length > 0
    ? ('sin_contestar' as const)
    : ('contestado' as const)
}

/** La línea de los gastos de un niño: la misma regla que el gate de `finalizarAlta`. */
function lineaGastos(g: Awaited<ReturnType<typeof leerGastosGestion>> | undefined) {
  if (!g?.ok || g.gastos.length === 0) return 'no_pide' as const
  return porContestar(g.gastos).length > 0 ? ('sin_contestar' as const) : ('contestado' as const)
}
