import 'server-only'

import { getAutorizacionesFamilia } from '@/features/autorizaciones/queries/get-autorizaciones-familia'
import { hoyMadridYmd } from '@/features/autorizaciones/lib/server-helpers'
import { alcanceComoFamilia, esDeSusHijos } from '@/features/centros/contexto/alcance-como-familia'
import { ambitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { getPendientesCampanaProfe } from '@/features/informes/queries/get-pendientes-campana-profe'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import { contarNoVistas, familiasConDomiciliacionNueva } from '../lib/derivar'
import {
  cutoffNovedades,
  esStaff,
  getDomiciliacionesVistas,
  getFirmasVistas,
  getFotosVistas,
  getInformesVistos,
  getRecibosVistos,
  type RolNotif,
} from '../lib/helpers'
import type { AvisosInicio } from '../types'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

const VACIO: AvisosInicio = {
  pendientesConfirmar: 0,
  pendientesFirma: 0,
  confirmadas: 0,
  firmadas: 0,
  medicacionesActivas: 0,
  nuevasFirmas: 0,
  revocaciones: 0,
  medicacionesPorArchivar: 0,
  informesNuevos: 0,
  fotosNuevas: 0,
  recibosNuevos: 0,
  campanaPendientes: null,
  altasPendientesValidar: 0,
  altasSinTerminar: 0,
  familiasDomiciliacionNueva: [],
}

/**
 * Familias del centro que han firmado o cambiado su domiciliación por su cuenta y cuya ficha
 * Dirección no ha abierto desde entonces. Firma digital de otro usuario (el presencial lo
 * registra la propia Dirección) en los últimos N días; la regla «ya dada de alta» y el «visto»
 * los aplica `familiasConDomiciliacionNueva`. La RLS (`mandatos_sepa_select`, `matriculas_admin_all`)
 * deja leer a Dirección; cada consulta se acota además a `centroId`.
 */
async function getFamiliasDomiciliacionNueva(
  supabase: Awaited<ReturnType<typeof createClient>>,
  centroId: string,
  userId: string
): Promise<string[]> {
  const { data: mandatos, error: errMandatos } = await supabase
    .from('mandatos_sepa')
    .select('familia_id, created_at')
    .eq('centro_id', centroId)
    .eq('metodo_firma', 'digital')
    // 2026-11-20: solo los activos. Una propuesta del tutor con la familia validada espera en la cola
    // de Dirección, que ya la avisa; si se aprueba, pasa a activo y sale aquí.
    .eq('estado', 'activo')
    .neq('usuario_id', userId)
    .is('deleted_at', null)
    .gte('created_at', cutoffNovedades())
  if (errMandatos) throw new LecturaFallida('avisos: domiciliaciones', errMandatos)
  // Un mandato es de la familia desde F-2c-1; el tipo admite NULL por las filas de antes.
  const filas = (mandatos ?? []).filter(
    (m): m is { familia_id: string; created_at: string } => m.familia_id !== null
  )
  if (filas.length === 0) return []

  const [ninos, vistas] = await Promise.all([
    supabase
      .from('ninos')
      .select('familia_id, matriculas(activada_at)')
      .eq('centro_id', centroId)
      .in('familia_id', [...new Set(filas.map((m) => m.familia_id))]),
    getDomiciliacionesVistas(),
  ])
  if (ninos.error) throw new LecturaFallida('avisos: domiciliaciones (niños)', ninos.error)
  const activadas: Record<string, string[]> = {}
  for (const n of ninos.data ?? []) {
    if (!n.familia_id) continue
    for (const m of n.matriculas ?? []) {
      if (m.activada_at) (activadas[n.familia_id] ??= []).push(m.activada_at)
    }
  }
  return familiasConDomiciliacionNueva(filas, activadas, vistas)
}

/**
 * Contadores del aviso de inicio (punto 2), según rol — **resumen de estado**, no
 * solo lo pendiente (punto 3: muestra también las firmadas/confirmadas). La RLS
 * filtra el ámbito del rol, y cada consulta se acota además a `centroId` (la RLS deja ver lo
 * de todos los centros del usuario):
 *  - Staff: administraciones **pendientes de TU confirmación** (lo principal, B) +
 *    **confirmadas** (resumen) + medicaciones activas hoy.
 *  - Familia: autorizaciones **pendientes de tu firma** + **firmadas** (resumen) +
 *    medicaciones activas de tus hijos.
 *
 * "Medicación activa hoy" se aproxima por la ventana de vigencia de la instancia
 * (publicada, no caducada: hoy ≤ vigencia_hasta). Es un recordatorio de administrar
 * según pauta; el gate exacto (firmada + vigente) sigue gobernando el botón Registrar.
 */
export async function getAvisosInicio(rol: RolNotif, centroId: string): Promise<AvisosInicio> {
  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'notificaciones/queries/get-avisos-inicio')
  if (!user) return VACIO

  const hoy = hoyMadridYmd()

  // Con el perfil de familia de alguien del personal, la RLS le da también lo de sus alumnos: los avisos de familia se
  // cuentan solo sobre sus hijos (decisión del 2026-12-28). Para todos los demás, `null`, y se cuenta como siempre.
  const alcance = esStaff(rol) ? null : await alcanceComoFamilia(centroId)

  const meds = await supabase
    .from('autorizaciones')
    .select('id, nino_id', { count: 'exact', head: !alcance })
    .eq('centro_id', centroId)
    .eq('tipo', 'medicacion')
    .eq('es_plantilla', false)
    .eq('estado', 'publicada')
    .gte('vigencia_hasta', hoy)
  // Censo C: antes, cada contador caído era un 0 («nada pendiente»). La página de inicio ya lanza con sus
  // otras lecturas (regla general): lo pinta su `error.tsx`.
  if (meds.error) throw new LecturaFallida('avisos: medicaciones activas', meds.error)
  const medicacionesActivas = alcance
    ? (meds.data ?? []).filter((m) => esDeSusHijos(alcance, m.nino_id)).length
    : (meds.count ?? 0)

  if (esStaff(rol)) {
    const [pc, conf, nf, rev, archivar, vistas, campanaPendientes, domiciliaciones] =
      await Promise.all([
        supabase
          .from('administraciones_medicacion')
          .select('id', { count: 'exact', head: true })
          .eq('centro_id', centroId)
          .is('confirmado_por', null)
          .neq('administrado_por', user.id),
        supabase
          .from('administraciones_medicacion')
          .select('id', { count: 'exact', head: true })
          .eq('centro_id', centroId)
          .not('confirmado_por', 'is', null),
        // "Ha llegado una firma nueva": recogidas/medicaciones que una familia firmó
        // recientemente en tu ámbito (RLS), excluyendo tus propias firmas. Se traen las
        // filas (no count) para descontar las ya VISTAS (autorización abierta después
        // de la firma).
        supabase
          .from('firmas_autorizacion')
          .select('autorizacion_id, created_at, autorizaciones!inner(tipo, es_plantilla)')
          .eq('decision', 'firmado')
          .neq('firmante_id', user.id)
          .gte('created_at', cutoffNovedades())
          .eq('autorizaciones.centro_id', centroId)
          .eq('autorizaciones.es_plantilla', false)
          .in('autorizaciones.tipo', ['recogida', 'medicacion']),
        // Revocaciones (alerta de seguridad): cambió quién recoge / se paró una medicina.
        supabase
          .from('firmas_autorizacion')
          .select('autorizacion_id, created_at, autorizaciones!inner(tipo, es_plantilla)')
          .eq('decision', 'revocado')
          .neq('firmante_id', user.id)
          .gte('created_at', cutoffNovedades())
          .eq('autorizaciones.centro_id', centroId)
          .eq('autorizaciones.es_plantilla', false)
          .in('autorizaciones.tipo', ['recogida', 'medicacion']),
        // Medicaciones TERMINADAS (hoy > fecha_fin) aún sin archivar → recordatorio de archivar.
        supabase
          .from('autorizaciones')
          .select('id', { count: 'exact', head: true })
          .eq('centro_id', centroId)
          .eq('tipo', 'medicacion')
          .eq('es_plantilla', false)
          .is('archivada_at', null)
          .lt('vigencia_hasta', hoy),
        getFirmasVistas(),
        // Informes pendientes de campaña para la profe redactora (F9-5-2). Devuelve
        // null para admin (sin aulas de redacción) y si no queda nada pendiente.
        getPendientesCampanaProfe(centroId),
        // Domiciliaciones firmadas o cambiadas por la familia: solo Dirección.
        rol === 'admin' ? getFamiliasDomiciliacionNueva(supabase, centroId, user.id) : [],
      ])
    for (const [donde, r] of [
      ['pendientes de confirmar', pc],
      ['confirmadas', conf],
      ['firmas nuevas', nf],
      ['revocaciones', rev],
      ['medicaciones por archivar', archivar],
    ] as const)
      if (r.error) throw new LecturaFallida(`avisos: ${donde}`, r.error)

    // Una firma/revocación cuenta como "nueva" si su autorización no se ha abierto
    // después (mapa de vistas por-autorización, comparado por instante).
    const noVista = (autorizacionId: string, createdAt: string) => {
      const visto = vistas[autorizacionId]
      return !visto || new Date(createdAt).getTime() > new Date(visto).getTime()
    }
    const nuevasFirmas = (nf.data ?? []).filter((r) =>
      noVista(r.autorizacion_id, r.created_at)
    ).length
    const revocaciones = (rev.data ?? []).filter((r) =>
      noVista(r.autorizacion_id, r.created_at)
    ).length

    return {
      pendientesConfirmar: pc.count ?? 0,
      pendientesFirma: 0,
      confirmadas: conf.count ?? 0,
      firmadas: 0,
      medicacionesActivas,
      nuevasFirmas,
      revocaciones,
      medicacionesPorArchivar: archivar.count ?? 0,
      informesNuevos: 0,
      fotosNuevas: 0,
      recibosNuevos: 0,
      campanaPendientes,
      // El count real lo inyecta el dashboard admin (acotado a su centro); aquí 0.
      altasPendientesValidar: 0,
      altasSinTerminar: 0,
      familiasDomiciliacionNueva: domiciliaciones,
    }
  }

  // Familia: todo acotado al centro activo (multicentro · Fase 2). La RLS deja ver lo de
  // todos sus hijos, y con una familia por centro serían de varios centros.
  const ambito = await ambitoFamiliar(centroId)

  // Instancias firmables con su firma aún pendiente + las ya firmadas
  // (reusa la query de familia, que resuelve estado_firma propio por instancia).
  const lista = await getAutorizacionesFamilia(ambito)
  const pendientesFirma = lista.filter(
    (a) =>
      a.estado_firma === 'pendiente' &&
      a.texto_definitivo &&
      (!a.vigencia_desde || hoy >= a.vigencia_desde) &&
      (!a.vigencia_hasta || hoy <= a.vigencia_hasta)
  ).length
  const firmadas = lista.filter((a) => a.estado_firma === 'firmado').length

  // Informes de evolución PUBLICADOS de sus hijos que aún no ha abierto (F9-3). La
  // RLS de `informes_evolucion` ya filtra a publicados legibles por esta familia;
  // descontamos los que están en el marcador `informes_vistos` (presencia).
  const [pub, vistos] = await Promise.all([
    supabase
      .from('informes_evolucion')
      .select('id, nino_id')
      .eq('centro_id', ambito.centroId)
      .eq('estado', 'publicado'),
    getInformesVistos(),
  ])
  if (pub.error) throw new LecturaFallida('avisos: informes', pub.error)
  const informesNuevos = contarNoVistas(
    (pub.data ?? []).filter((i) => esDeSusHijos(alcance, i.nino_id)),
    vistos
  )

  // Publicaciones del blog visibles para esta familia (RLS → P2 aula actual +
  // P-histórico etiquetado, solo con `puede_ver_fotos`) que aún no ha abierto (F10-2).
  // Con alcance, solo las que pasan la rama de familia, con el consentimiento de imagen (`publicaciones_de_la_familia`):
  // la RLS le daría también las de su aula.
  const [fotos, fotosVistas] = await Promise.all([
    alcance
      ? supabase
          .rpc('publicaciones_de_la_familia', { p_centro_id: ambito.centroId, p_limite: 200 })
          .then((r) => ({ data: (r.data ?? []).map((id) => ({ id })), error: r.error }))
      : supabase.from('publicaciones').select('id').eq('centro_id', ambito.centroId),
    getFotosVistas(),
  ])
  if (fotos.error) throw new LecturaFallida('avisos: fotos', fotos.error)
  const fotosNuevas = contarNoVistas(fotos.data ?? [], fotosVistas)

  // Recibos de sus hijos que aún no ha visto (F12-B-7). La RLS de `recibos` ya filtra a
  // los de sus hijos (es_tutor_legal_de); descontamos los del marcador `recibos_vistos`
  // (presencia). Cubre el cierre mensual: los recibos recién generados afloran aquí en la
  // siguiente navegación de la familia — sin push ni email (patrón derivado de informes/fotos).
  const [recibos, recibosVistos] = await Promise.all([
    supabase.from('recibos').select('id').eq('centro_id', ambito.centroId).is('deleted_at', null),
    getRecibosVistos(),
  ])
  if (recibos.error) throw new LecturaFallida('avisos: recibos', recibos.error)
  const recibosNuevos = contarNoVistas(recibos.data ?? [], recibosVistos)

  return {
    pendientesConfirmar: 0,
    pendientesFirma,
    confirmadas: 0,
    firmadas,
    medicacionesActivas,
    nuevasFirmas: 0,
    revocaciones: 0,
    medicacionesPorArchivar: 0,
    informesNuevos,
    fotosNuevas,
    recibosNuevos,
    campanaPendientes: null,
    altasPendientesValidar: 0,
    altasSinTerminar: 0,
    familiasDomiciliacionNueva: [],
  }
}
