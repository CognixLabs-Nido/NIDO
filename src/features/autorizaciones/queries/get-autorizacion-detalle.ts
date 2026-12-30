import 'server-only'

import { aplicarMatriculaActiva } from '@/features/matriculas/lib/matricula-activa'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import {
  BUCKET_RECOGIDA_ADJUNTOS,
  firmarRutasBucket,
  rutaThumbDe,
} from '@/shared/lib/adjuntos/storage'

import { datosRecogida } from '../lib/datos-firma'
import { hashFirma } from '../lib/hash'
import {
  aplicarConsentimientoImagen,
  calcularEstadoNino,
  firmaConDatosVigente,
  firmasVigentesPorFirmante,
  type FirmaEfectiva,
  type FirmanteVinculo,
} from '../lib/estado-firma'
import { hoyMadridYmd } from '../lib/server-helpers'
import type {
  AdjuntoDniFirmado,
  AdjuntoFirma,
  AutorizacionDetalle,
  EstadoFirmaNino,
  MedicacionDatos,
  PersonaAutorizada,
  PoliticaFirmantes,
  RosterFirmaNino,
  TipoAutorizacion,
} from '../types'
import { conDatosDeFirmas } from '../lib/contenido-firmas'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { nombreCompleto } from '@/shared/lib/nombre-completo'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Detalle de una autorización + su **roster por niño** (estado de firma calculado
 * según `firmantes_requeridos`, con override por niño cuando
 * `ninos.requiere_ambos_firmantes`). Todo bajo RLS: el staff ve todos los niños
 * de la audiencia del evento; la familia ve solo a sus hijos. Devuelve `null` si
 * no existe o el usuario no es audiencia.
 */
export async function getAutorizacionDetalle(
  autorizacionId: string
): Promise<AutorizacionDetalle | null> {
  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'autorizaciones/queries/get-autorizacion-detalle')

  const { data: aut, error } = await supabase
    .from('autorizaciones')
    .select(
      'id, tipo, titulo, texto, texto_version, texto_definitivo, estado, firmantes_requeridos, evento_id, nino_id, aula_id, es_plantilla, ambito, plantilla_id, centro_id, vigencia_desde, vigencia_hasta, creado_por'
    )
    .eq('id', autorizacionId)
    .maybeSingle()
  if (error) {
    logger.warn('getAutorizacionDetalle: select', error.message)
    throw new LecturaFallida('getAutorizacionDetalle', error)
  }
  if (!aut) return null

  // Las plantillas del catálogo no se firman → sin roster. Las instancias
  // resuelven sus niños por evento (salida) o por ámbito (A) / niño (B2/legacy).
  const ninoIds = aut.es_plantilla ? [] : await resolverNinosEnAlcance(supabase, aut)

  const roster = ninoIds.length
    ? await construirRoster(supabase, aut.id, aut.tipo, aut.firmantes_requeridos, ninoIds)
    : []

  const hoy = hoyMadridYmd()
  const firmable =
    !aut.es_plantilla &&
    aut.estado === 'publicada' &&
    aut.texto_definitivo &&
    (!aut.vigencia_desde || hoy >= aut.vigencia_desde) &&
    (!aut.vigencia_hasta || hoy <= aut.vigencia_hasta)

  // Recogida/medicación: datos VIGENTES (lista de personas, ficha) para prefill +
  // display, y verificación de integridad del hash contra texto + datos. Vigente = la
  // firma más reciente de entre las que siguen `firmado` (última decisión de cada
  // firmante), y solo si el estado del niño no es revocado/rechazado. Una lista
  // revocada NO se enseña como vigente: la persona ya no puede recoger.
  let personas_vigentes: PersonaAutorizada[] | undefined
  let adjuntos_recogida: AdjuntoDniFirmado[] | undefined
  let medicacion_vigente: MedicacionDatos | null | undefined
  let integridad_ok: boolean | null | undefined
  let estado_firma_nino: EstadoFirmaNino | undefined
  let nino_recogida: AutorizacionDetalle['nino_recogida']
  if (!aut.es_plantilla && (aut.tipo === 'recogida' || aut.tipo === 'medicacion')) {
    estado_firma_nino = roster.find((r) => r.nino_id === aut.nino_id)?.estado
    // La profe de otra aula (2026-11-21) ve la recogida pero no los vínculos del niño, así que el
    // roster no la trae. Sin su estado, una recogida revocada saldría «sin firmar», y con dos firmas
    // exigidas se enseñaría como vigente la lista de un tutor que el otro revocó. Se calcula con el
    // servicio TRAS autorizar (la base ya le ha dejado ver la autorización; el patrón de la imagen),
    // y de ese cálculo solo se usa el estado: ni nombres de tutores ni vínculos llegan a la pantalla.
    if (estado_firma_nino === undefined && aut.tipo === 'recogida' && aut.nino_id) {
      const rosterServicio = await construirRoster(
        createServiceRoleClient(),
        aut.id,
        aut.tipo,
        aut.firmantes_requeridos,
        [aut.nino_id]
      )
      estado_firma_nino = rosterServicio.find((r) => r.nino_id === aut.nino_id)?.estado
      if (estado_firma_nino === undefined)
        throw new Error('getAutorizacionDetalle: estado de la recogida sin roster')
      const { data: nombres, error: errNombres } = await supabase.rpc('nombres_de_recogidas', {
        p_autorizacion_ids: [aut.id],
      })
      if (errNombres)
        throw new Error(`getAutorizacionDetalle: nombre (${errNombres.code ?? 'sin_codigo'})`)
      const n = (nombres ?? [])[0]
      nino_recogida = n ? { nombre: n.nombre, apellidos: n.apellidos } : null
    }
    // `datos` sale por `contenido_firmas` (`20270115120000`): a quien firmó, al tutor legal, a la profe
    // y a la Dirección. Al autorizado, de las firmas de otros no le llega, y no ve lo que firmó otro.
    // Si una de las dos lecturas falla, no hay detalle: una lista vacía diría «nadie puede recogerlo»
    // y una medicación vacía, «no hay tratamiento». Lo que no le toca a quien lee sí es ausencia: la
    // firma viene con `datos: null`.
    const { data: firmasTabla, error: errFirmas } = await supabase
      .from('firmas_autorizacion')
      .select('id, firmante_id, decision, firmado_at, texto_hash')
      .eq('autorizacion_id', aut.id)
    if (errFirmas)
      throw new Error(`getAutorizacionDetalle: firmas (${errFirmas.code ?? 'sin_codigo'})`)
    const firmas = await conDatosDeFirmas(supabase, firmasTabla ?? [])
    if (!firmas) throw new Error('getAutorizacionDetalle: contenido_firmas no se lee')
    const vigente = firmaConDatosVigente(firmas, estado_firma_nino)
    if (vigente) {
      const datos = vigente.datos as {
        personas?: PersonaAutorizada[]
        adjuntos?: AdjuntoFirma[]
        medicacion?: MedicacionDatos
      } | null
      if (aut.tipo === 'recogida') {
        const personas = datos?.personas ?? []
        const adjuntos = datos?.adjuntos ?? []
        personas_vigentes = personas
        // Integridad: recompone el MISMO payload firmado (texto + personas + adjuntos).
        const recomputado = hashFirma(
          aut.texto,
          personas.length > 0 ? datosRecogida(personas, adjuntos) : undefined
        )
        integridad_ok = recomputado === vigente.texto_hash
        // Firma las fotos de DNI para mostrarlas (la RLS de Storage ya autoriza al lector).
        if (adjuntos.length > 0) {
          const paths = adjuntos.flatMap((a) => [a.path, rutaThumbDe(a.path)])
          const firmadas = await firmarRutasBucket(supabase, BUCKET_RECOGIDA_ADJUNTOS, paths)
          adjuntos_recogida = adjuntos.map((a) => ({
            dni: a.metadata?.dni,
            url: firmadas.get(a.path) ?? null,
            urlMiniatura: firmadas.get(rutaThumbDe(a.path)) ?? null,
          }))
        }
      } else {
        const medicacion = datos?.medicacion ?? null
        medicacion_vigente = medicacion
        const recomputado = hashFirma(aut.texto, medicacion ? { medicacion } : undefined)
        integridad_ok = recomputado === vigente.texto_hash
      }
    } else {
      if (aut.tipo === 'recogida') personas_vigentes = []
      else medicacion_vigente = null
      integridad_ok = null
    }
  }

  return {
    id: aut.id,
    centro_id: aut.centro_id,
    tipo: aut.tipo,
    titulo: aut.titulo,
    texto: aut.texto,
    texto_version: aut.texto_version,
    texto_definitivo: aut.texto_definitivo,
    estado: aut.estado,
    firmantes_requeridos: aut.firmantes_requeridos,
    evento_id: aut.evento_id,
    nino_id: aut.nino_id,
    aula_id: aut.aula_id,
    es_plantilla: aut.es_plantilla,
    ambito: aut.ambito,
    plantilla_id: aut.plantilla_id,
    vigencia_desde: aut.vigencia_desde,
    vigencia_hasta: aut.vigencia_hasta,
    firmable,
    es_autor: !!user && aut.creado_por === user.id,
    roster,
    personas_vigentes,
    adjuntos_recogida,
    medicacion_vigente,
    integridad_ok,
    estado_firma_nino,
    ...(nino_recogida !== undefined ? { nino_recogida } : {}),
  }
}

type AutMin = {
  id: string
  tipo: string
  evento_id: string | null
  nino_id: string | null
  aula_id: string | null
  ambito: string | null
  centro_id: string
}

/**
 * Resuelve el set de niños visibles de una INSTANCIA:
 *  - salida → la audiencia del evento (niño/aula/centro).
 *  - patrón A (ambito) → niño/aula(matrículas)/centro.
 *  - B2 (ambito='nino') o legacy (sin ambito) → el niño directo.
 */
async function resolverNinosEnAlcance(
  supabase: Awaited<ReturnType<typeof createClient>>,
  aut: AutMin
): Promise<string[]> {
  if (aut.tipo === 'salida') {
    if (!aut.evento_id) return []
    const { data: ev, error } = await supabase
      .from('eventos')
      .select('ambito, aula_id, nino_id, centro_id')
      .eq('id', aut.evento_id)
      .maybeSingle()
    if (error) throw new LecturaFallida('resolverNinosEnAlcance', error)
    if (!ev) return []
    if (ev.ambito === 'nino' && ev.nino_id) return [ev.nino_id]
    if (ev.ambito === 'aula' && ev.aula_id) return ninosDeAula(supabase, ev.aula_id)
    if (ev.ambito === 'centro') return ninosDeCentro(supabase, ev.centro_id)
    return []
  }

  // Instancia A enviada a aula/centro.
  if (aut.ambito === 'aula' && aut.aula_id) return ninosDeAula(supabase, aut.aula_id)
  if (aut.ambito === 'centro') return ninosDeCentro(supabase, aut.centro_id)

  // ambito='nino' (A/B2) o legacy (sin ambito): el niño directo.
  return aut.nino_id ? [aut.nino_id] : []
}

async function ninosDeAula(
  supabase: Awaited<ReturnType<typeof createClient>>,
  aulaId: string
): Promise<string[]> {
  const { data: mats, error } = await aplicarMatriculaActiva(
    supabase.from('matriculas').select('nino_id').eq('aula_id', aulaId)
  )
  // Sin los niños del aula, la autorización saldría con 0 destinatarios: no es «no hay».
  if (error) throw new LecturaFallida('ninosDeAula', error)
  return (mats ?? []).map((m) => m.nino_id)
}

async function ninosDeCentro(
  supabase: Awaited<ReturnType<typeof createClient>>,
  centroId: string
): Promise<string[]> {
  const { data: ns, error } = await supabase
    .from('ninos')
    .select('id')
    .eq('centro_id', centroId)
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('ninosDeCentro', error)
  return (ns ?? []).map((n) => n.id)
}

/** Construye el roster por niño con la política efectiva (override per-niño). */
export async function construirRoster(
  supabase: Awaited<ReturnType<typeof createClient>>,
  autorizacionId: string,
  tipo: TipoAutorizacion,
  politicaAut: PoliticaFirmantes,
  ninoIds: string[]
): Promise<RosterFirmaNino[]> {
  const [
    { data: ninos, error: errNinos },
    { data: vinculos, error: errVinculos },
    { data: firmas, error: errFirmas },
  ] = await Promise.all([
    supabase
      .from('ninos')
      .select('id, nombre, apellidos, requiere_ambos_firmantes')
      .in('id', ninoIds)
      .is('deleted_at', null),
    supabase
      .from('vinculos_familiares')
      .select('nino_id, usuario_id, tipo_vinculo')
      .in('nino_id', ninoIds)
      .is('deleted_at', null),
    supabase
      .from('firmas_autorizacion')
      .select('nino_id, firmante_id, decision, firmado_at')
      .eq('autorizacion_id', autorizacionId)
      .in('nino_id', ninoIds),
  ])
  const errRoster = errNinos ?? errVinculos ?? errFirmas
  if (errRoster) throw new LecturaFallida('construirRoster', errRoster)

  // Nombres de los firmantes (puede no resolverse por RLS → fallback en UI).
  const firmanteIds = Array.from(new Set((vinculos ?? []).map((v) => v.usuario_id)))
  const nombrePorUsuario = new Map<string, string>()
  if (firmanteIds.length) {
    const { data: us, error: errUs } = await supabase
      .from('usuarios')
      .select('id, nombre_completo')
      .in('id', firmanteIds)
    if (errUs) throw new LecturaFallida('construirRoster: nombres', errUs)
    for (const u of us ?? []) nombrePorUsuario.set(u.id, u.nombre_completo)
  }

  const vinculosPorNino = new Map<string, FirmanteVinculo[]>()
  for (const v of vinculos ?? []) {
    const arr = vinculosPorNino.get(v.nino_id) ?? []
    arr.push({
      firmante_id: v.usuario_id,
      firmante_nombre: nombrePorUsuario.get(v.usuario_id) ?? '',
      rol_firmante: v.tipo_vinculo,
      es_principal: v.tipo_vinculo === 'tutor_legal_principal',
    })
    vinculosPorNino.set(v.nino_id, arr)
  }

  // Imagen (3b): quién tiene consentimiento vigente por niño. La RLS de `consentimientos`
  // solo deja ver los propios, y el panel necesita los de todos los firmantes del niño;
  // se lee con service role TRAS autorizar (los niños del roster ya son visibles para quien
  // pide el detalle) y solo (nino_id, usuario_id) de los consentimientos vigentes.
  const consentidoresPorNino = new Map<string, Set<string>>()
  if (tipo === 'autorizacion_imagenes') {
    const { data: consents, error: errConsents } = await createServiceRoleClient()
      .from('consentimientos')
      .select('nino_id, usuario_id')
      .eq('tipo', 'imagen')
      .is('revocado_en', null)
      .in('nino_id', ninoIds)
    // Sin leerlos, el panel diría que nadie ha consentido.
    if (errConsents)
      throw new LecturaFallida('construirRoster: consentimientos imagen', errConsents)
    for (const c of consents ?? []) {
      if (!c.nino_id) continue
      const set = consentidoresPorNino.get(c.nino_id) ?? new Set<string>()
      set.add(c.usuario_id)
      consentidoresPorNino.set(c.nino_id, set)
    }
  }

  const firmasPorNino = new Map<string, FirmaEfectiva[]>()
  for (const f of firmas ?? []) {
    const arr = firmasPorNino.get(f.nino_id) ?? []
    arr.push({ firmante_id: f.firmante_id, decision: f.decision, firmado_at: f.firmado_at })
    firmasPorNino.set(f.nino_id, arr)
  }

  return (ninos ?? [])
    .map((n) => {
      // Override per-niño: si el niño exige ambos firmantes, prevalece sobre la
      // política de la autorización (minimización: el requisito vive en el niño).
      const politica: PoliticaFirmantes = n.requiere_ambos_firmantes
        ? 'todos_los_principales'
        : politicaAut
      const vinculosNino = vinculosPorNino.get(n.id) ?? []
      const vigentesFirma = firmasVigentesPorFirmante(firmasPorNino.get(n.id) ?? [])
      const vigentes =
        tipo === 'autorizacion_imagenes'
          ? aplicarConsentimientoImagen(
              vigentesFirma,
              consentidoresPorNino.get(n.id) ?? new Set<string>()
            )
          : vigentesFirma
      const { estado, firmantes } = calcularEstadoNino(politica, vinculosNino, vigentes)
      return {
        nino_id: n.id,
        nino_nombre: nombreCompleto(n),
        estado,
        firmantes,
      } satisfies RosterFirmaNino
    })
    .sort((a, b) => a.nino_nombre.localeCompare(b.nino_nombre))
}
