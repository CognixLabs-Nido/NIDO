import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { fichaMedicaBloqueadaDesde } from '@/features/ninos/lib/ficha-medica-bloqueada'
import type { HistoricoTramo } from '@/features/ninos/lib/historico-matriculas'
import { fueAlumno, type SenalMatricula } from '@/features/matriculas/lib/estado-alumno'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

export interface NinoListItem {
  id: string
  nombre: string
  // Nullable: un esqueleto de niño (alta tutor-driven) aún no tiene identidad —
  // la completa el tutor en el wizard. Solo aflora aquí (lista de gestión).
  apellidos: string | null
  fecha_nacimiento: string | null
  aula_actual: string | null
  /** estado de la matrícula vigente (fecha_baja IS NULL): 'pendiente' = esqueleto a
   *  medias; 'lista' = el tutor finalizó, pendiente de validación de la dirección. */
  estado_matricula: 'pendiente' | 'lista' | 'activa' | null
}

/**
 * Helper defensivo: Supabase puede devolver un embebido a-uno como objeto o como
 * array de un elemento (depende de cómo infiera la cardinalidad). Lo desanida a un
 * objeto plano para leer sus campos sin acoplarse a la forma concreta.
 */
function unwrap(raw: unknown): Record<string, unknown> | null {
  const obj = Array.isArray(raw) ? raw[0] : raw
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : null
}

/**
 * `matriculas.motivo_baja` no se puede leer con sesión (permiso por columna, migración
 * 20261009120000): solo Dirección lo lee, por la RPC `get_motivos_baja_matriculas`.
 * Devuelve matricula_id → motivo. Si la RPC falla, lanza (censo C): el mapa vacío pintaba «sin
 * motivo». Solo la llama la ficha de Dirección, que ya dio `notFound` a quien no es admin del centro.
 */
async function motivosBajaPorMatricula(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ninoIds: string[]
): Promise<Map<string, string>> {
  if (ninoIds.length === 0) return new Map()
  const { data, error } = await supabase.rpc('get_motivos_baja_matriculas', {
    p_nino_ids: ninoIds,
  })
  if (error) throw new LecturaFallida('motivos de baja', error)
  return new Map((data ?? []).map((r) => [r.matricula_id, r.motivo_baja]))
}

/**
 * Extrae `aulas.nombre` del embebido `aulas_curso` de una matrícula. Tras F11-H
 * (multicurso) la FK de `matriculas` es compuesta a `aulas_curso`, así que el aula
 * se anida: `aulas_curso.aulas.nombre` (cada nivel puede venir objeto o array).
 */
function extraerNombreAula(aulasCurso: unknown): string | null {
  const aula = unwrap(unwrap(aulasCurso)?.aulas)
  return aula && typeof aula.nombre === 'string' ? aula.nombre : null
}

/**
 * Como `extraerNombreAula` pero para `aulas_curso.cursos_academicos`
 * (nombre + fecha_inicio) — el curso también se anida bajo `aulas_curso`.
 */
function extraerCurso(aulasCurso: unknown): { nombre: string; fecha_inicio: string } | null {
  const curso = unwrap(unwrap(aulasCurso)?.cursos_academicos)
  if (curso && typeof curso.nombre === 'string' && typeof curso.fecha_inicio === 'string') {
    return { nombre: curso.nombre, fecha_inicio: curso.fecha_inicio }
  }
  return null
}

export async function getNinosPorCentro(centroId: string): Promise<NinoListItem[]> {
  const supabase = await createClient()
  // Doble query: niños del centro + matrícula activa para cada uno con aula.nombre.
  // Hacerlo separado evita complejidad de embebido y permite RLS independiente.
  const { data: ninos, error: errorLectura } = await supabase
    .from('ninos')
    .select('id, nombre, apellidos, fecha_nacimiento')
    .eq('centro_id', centroId)
    .is('deleted_at', null)
    .order('apellidos', { ascending: true })
  if (errorLectura) throw new LecturaFallida('getNinosPorCentro', errorLectura)

  if (!ninos?.length) return []

  // TODAS las matrículas del niño, no solo la vigente: la vigente da aula y estado, pero
  // "¿fue alumno?" necesita también las cerradas (el sello de un ex-alumno vive en su
  // matrícula de baja).
  const { data: matriculas, error: errorMatriculas } = await supabase
    .from('matriculas')
    .select('nino_id, estado, activada_at, fecha_baja, aulas_curso(aulas(nombre))')
    .in(
      'nino_id',
      ninos.map((n) => n.id)
    )
    .is('deleted_at', null)
  // Un embed roto (p.ej. FK que cambió) hace fallar la query entera y devuelve `data=null`: todos los
  // niños saldrían con estado/aula null (regresión F11-H). Antes solo se logueaba; ahora lanza (censo C).
  if (errorMatriculas) throw new LecturaFallida('getNinosPorCentro: matrículas', errorMatriculas)

  const aulaPorNino = new Map<string, string>()
  const estadoPorNino = new Map<string, 'pendiente' | 'lista' | 'activa'>()
  const matriculasPorNino = new Map<string, SenalMatricula[]>()
  for (const m of matriculas ?? []) {
    const previas = matriculasPorNino.get(m.nino_id) ?? []
    previas.push({ estado: m.estado, activada_at: m.activada_at })
    matriculasPorNino.set(m.nino_id, previas)

    // Aula y badge salen SOLO de la matrícula vigente (la que no tiene baja).
    if (m.fecha_baja !== null) continue
    const nombre = extraerNombreAula(m.aulas_curso)
    if (nombre) aulaPorNino.set(m.nino_id, nombre)
    if (m.estado === 'pendiente' || m.estado === 'lista' || m.estado === 'activa')
      estadoPorNino.set(m.nino_id, m.estado)
  }

  return (
    ninos
      // Solo ALUMNOS de verdad. Un niño cuya alta nunca se completó (matrícula 'pendiente' o
      // 'lista', jamás activada) no es alumno ni ex-alumno: es un alta a medias, y su sitio es
      // Admisiones. Antes salía aquí porque la query no miraba las matrículas para nada.
      .filter((n) => fueAlumno(matriculasPorNino.get(n.id) ?? []))
      .map((n) => ({
        ...n,
        aula_actual: aulaPorNino.get(n.id) ?? null,
        estado_matricula: estadoPorNino.get(n.id) ?? null,
      }))
  )
}

export interface NinoArchivadoItem {
  id: string
  nombre: string
  apellidos: string | null
  /** fecha_baja de la última matrícula cerrada (la de fecha_baja más reciente). */
  fecha_baja: string | null
  motivo_baja: string | null
}

/**
 * F-3-E — niños ARCHIVADOS (dados de baja: `deleted_at IS NOT NULL`) del centro,
 * para la sección de archivo de Dirección. Deliberadamente NO reutiliza
 * `getNinosPorCentro` (ese solo lista activos). La RLS admin (`ninos_admin_all`)
 * no filtra `deleted_at`, así que basta invertir el filtro; no se toca RLS.
 *
 * Cada fila lleva `fecha_baja`/`motivo_baja` de su ÚLTIMA matrícula cerrada
 * (`estado='baja'`, la de `fecha_baja` más reciente). Las matrículas del archivado
 * siguen legibles (`archivar_nino` pone `estado='baja'`, no `matriculas.deleted_at`).
 */
export async function getNinosArchivadosPorCentro(centroId: string): Promise<NinoArchivadoItem[]> {
  const supabase = await createClient()
  const { data: ninos, error } = await supabase
    .from('ninos')
    .select('id, nombre, apellidos')
    .eq('centro_id', centroId)
    .not('deleted_at', 'is', null)
    // D-5: el listado de archivo (reincorporación) muestra SOLO los archivados por baja
    // ('baja_nino'). Los soft-borrados por RGPD ('solicitud_olvido'/'purga_rgpd') NO son
    // reincorporables (desarchivar_nino hace RAISE) → se ocultan para no ofrecer un
    // "Reincorporar" sobre un registro en olvido/anonimizado ('[borrado]').
    .eq('deleted_reason', 'baja_nino')
    .order('apellidos', { ascending: true })
  if (error) throw new LecturaFallida('getNinosArchivadosPorCentro', error)

  if (!ninos?.length) return []

  // TODAS las matrículas (no solo las 'baja'): las cerradas dan fecha/motivo, y el conjunto
  // completo decide si este archivado llegó a ser alumno.
  const ninoIds = ninos.map((n) => n.id)
  const [{ data: matriculas, error: errorLectura }, motivos] = await Promise.all([
    supabase
      .from('matriculas')
      .select('id, nino_id, estado, activada_at, fecha_baja')
      .in('nino_id', ninoIds)
      .is('deleted_at', null),
    motivosBajaPorMatricula(supabase, ninoIds),
  ])
  if (errorLectura) throw new LecturaFallida('getNinosArchivadosPorCentro', errorLectura)

  // Última baja por niño (fecha_baja más reciente).
  const ultimaBaja = new Map<string, { fecha_baja: string | null; motivo_baja: string | null }>()
  const matriculasPorNino = new Map<string, SenalMatricula[]>()
  for (const m of matriculas ?? []) {
    const previas = matriculasPorNino.get(m.nino_id) ?? []
    previas.push({ estado: m.estado, activada_at: m.activada_at })
    matriculasPorNino.set(m.nino_id, previas)

    if (m.estado !== 'baja') continue
    const prev = ultimaBaja.get(m.nino_id)
    if (!prev || (m.fecha_baja ?? '') > (prev.fecha_baja ?? '')) {
      ultimaBaja.set(m.nino_id, {
        fecha_baja: m.fecha_baja,
        motivo_baja: motivos.get(m.id) ?? null,
      })
    }
  }

  return (
    ninos
      // Misma regla que la lista principal: el archivo es de EX-ALUMNOS. Un alta a medias que
      // dirección archivó nunca fue alumno y no ensucia aquí. Distinguirlo del ex-alumno real
      // es exactamente lo que `activada_at` hace posible: por `estado` ambos son 'baja'.
      .filter((n) => fueAlumno(matriculasPorNino.get(n.id) ?? []))
      .map((n) => ({
        id: n.id,
        nombre: n.nombre,
        apellidos: n.apellidos,
        fecha_baja: ultimaBaja.get(n.id)?.fecha_baja ?? null,
        motivo_baja: ultimaBaja.get(n.id)?.motivo_baja ?? null,
      }))
  )
}

export interface NinoDetalle {
  id: string
  centro_id: string
  nombre: string
  // Nullable en el esqueleto (alta tutor-driven): el tutor completa identidad en el wizard.
  // `apellidos` la deriva la base de los dos (5a): se lee, no se escribe.
  apellidos: string | null
  primer_apellido: string | null
  segundo_apellido: string | null
  fecha_nacimiento: string | null
  sexo: 'F' | 'M' | 'X' | null
  nacionalidad: string | null
  idioma_principal: string | null
  lugar_nacimiento: string | null
  puede_aparecer_en_fotos: boolean
  /** Toda su documentación pide la firma de los dos tutores principales (lo marca Dirección, 2026-12-03). */
  requiere_ambos_firmantes: boolean
  /** Ruta en Storage (bucket privado `ninos-fotos`); se firma para mostrar. F10-3. */
  foto_url: string | null
  /** F-3-E: NULL = activo; con valor = archivado (dado de baja). */
  deleted_at: string | null
}

/**
 * Ficha de un niño por id. Por defecto SOLO devuelve niños activos
 * (`deleted_at IS NULL`) — el comportamiento histórico del que dependen la vista
 * del tutor (`/family/nino/[id]`) y el alta (`/alta/[ninoId]`): un archivado da
 * `notFound()`.
 *
 * F-3-E — con `incluirArchivado: true` NO se aplica ese filtro, de modo que un
 * niño dado de baja se puede abrir en solo-lectura. Esta puerta la usa SOLO la
 * ficha de Dirección (`/admin/ninos/[id]`, ya gateada a admin por ruta + RLS);
 * no se relaja el filtro por defecto de los demás llamadores.
 *
 * Solo la identidad (`20270115130000`): las notas de Dirección y el resto de la gestión no se leen
 * de la tabla; salen por `leerFichaGestion` (Dirección y tutor legal).
 */
export async function getNinoById(
  ninoId: string,
  opts?: { incluirArchivado?: boolean }
): Promise<NinoDetalle | null> {
  const supabase = await createClient()
  let query = supabase
    .from('ninos')
    .select(
      'id, centro_id, nombre, apellidos, primer_apellido, segundo_apellido, fecha_nacimiento, sexo, nacionalidad, idioma_principal, lugar_nacimiento, puede_aparecer_en_fotos, requiere_ambos_firmantes, foto_url, deleted_at'
    )
    .eq('id', ninoId)
  if (!opts?.incluirArchivado) query = query.is('deleted_at', null)
  const { data, error } = await query.maybeSingle()
  // Un fallo no es «no existe»: sin esto la ficha daba 404 (`notFound()`) en vez de error.
  if (error) throw new LecturaFallida('getNinoById', error)
  return (data as NinoDetalle | null) ?? null
}

export interface InfoMedica {
  alergias_graves: string | null
  notas_emergencia: string | null
  medicacion_habitual: string | null
  alergias_leves: string | null
  medico_familia: string | null
  telefono_emergencia: string | null
}

/** Desde dónde se lee la ficha médica: queda en el registro de lecturas (20261128120000). */
export type OrigenLecturaFicha = 'ficha' | 'alta' | 'export'

/** La ficha médica bloqueada al terminar el curso de la baja (20261204120000): desde cuándo. */
export interface InfoMedicaBloqueada {
  bloqueadaDesde: string
}

/** La ficha médica no se pudo leer (2026-12-03): no es «sin datos médicos», que escondería unas alergias. */
export interface InfoMedicaNoLeida {
  noLeida: true
}

/**
 * Descifra la ficha médica. Cada llamada autorizada queda registrada: no la llames para nada más.
 * Si está bloqueada lo dice, con la fecha: no es lo mismo que no tener datos. Si no se pudo leer, también
 * lo dice (`noLeida`): antes era `null`, y la pestaña pintaba «sin ficha médica» (2026-12-03, censo C). `null`
 * es solo «no tiene datos».
 */
export async function getInfoMedica(
  ninoId: string,
  origen: OrigenLecturaFicha
): Promise<InfoMedica | InfoMedicaBloqueada | InfoMedicaNoLeida | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_info_medica_emergencia', {
    p_nino_id: ninoId,
    p_origen: origen,
  })
  const bloqueadaDesde = fichaMedicaBloqueadaDesde(error)
  if (bloqueadaDesde) return { bloqueadaDesde }
  if (error) return { noLeida: true }
  if (!data || data.length === 0) return null
  const row = data[0]
  return {
    alergias_graves: row.alergias_graves ?? null,
    notas_emergencia: row.notas_emergencia ?? null,
    medicacion_habitual: row.medicacion_habitual ?? null,
    alergias_leves: row.alergias_leves ?? null,
    medico_familia: row.medico_familia ?? null,
    telefono_emergencia: row.telefono_emergencia ?? null,
  }
}

/**
 * Para un formulario que va a ESCRIBIR la ficha médica (el alta y la ficha del niño de la familia,
 * 2026-11-12). `getInfoMedica` da `null`
 * tanto si no hay ficha como si la lectura falla, se le niega (sin `puede_ver_info_medica`) o está
 * bloqueada; para enseñar basta, para escribir no: el guardado sustituye lo que se teclea y vacía lo
 * que se borra, así que sobre una ficha que no se leyó se pisa lo que nadie vio (medido). Aquí la
 * ausencia legítima llega como 0 filas sin error, y cualquier error es «no se leyó».
 */
export type FichaMedicaParaEditar =
  | { leida: true; ficha: InfoMedica | null }
  // Bloqueada (20261204120000): tampoco se leyó, pero se dice desde cuándo, no «no se pudo leer».
  | { leida: false; bloqueadaDesde: string | null }

export async function leerInfoMedicaParaEditar(
  ninoId: string,
  origen: OrigenLecturaFicha
): Promise<FichaMedicaParaEditar> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_info_medica_emergencia', {
    p_nino_id: ninoId,
    p_origen: origen,
  })
  if (error || !data) return { leida: false, bloqueadaDesde: fichaMedicaBloqueadaDesde(error) }
  const row = data[0]
  if (!row) return { leida: true, ficha: null }
  return {
    leida: true,
    ficha: {
      alergias_graves: row.alergias_graves ?? null,
      notas_emergencia: row.notas_emergencia ?? null,
      medicacion_habitual: row.medicacion_habitual ?? null,
      alergias_leves: row.alergias_leves ?? null,
      medico_familia: row.medico_familia ?? null,
      telefono_emergencia: row.telefono_emergencia ?? null,
    },
  }
}

export interface MatriculaItem {
  id: string
  aula_id: string
  aula_nombre: string
  fecha_alta: string
  fecha_baja: string | null
  motivo_baja: string | null
  estado: 'pendiente' | 'lista' | 'activa' | 'baja'
}

export async function getMatriculasPorNino(ninoId: string): Promise<MatriculaItem[]> {
  const supabase = await createClient()
  const [{ data, error }, motivos] = await Promise.all([
    supabase
      .from('matriculas')
      .select('id, aula_id, fecha_alta, fecha_baja, estado, aulas_curso(aulas(nombre))')
      .eq('nino_id', ninoId)
      .is('deleted_at', null)
      .order('fecha_alta', { ascending: false }),
    motivosBajaPorMatricula(supabase, [ninoId]),
  ])
  if (error) throw new LecturaFallida('getMatriculasPorNino', error)

  return (data ?? []).map((m) => ({
    id: m.id,
    aula_id: m.aula_id,
    aula_nombre: extraerNombreAula(m.aulas_curso) ?? '—',
    fecha_alta: m.fecha_alta,
    fecha_baja: m.fecha_baja,
    motivo_baja: motivos.get(m.id) ?? null,
    estado: m.estado,
  }))
}

/**
 * F-8 — Histórico del niño (recorrido por aulas/cursos). Hermana de
 * `getMatriculasPorNino`: además del aula trae el CURSO académico (nombre + fecha_inicio)
 * para poder agrupar por año. Devuelve TODOS los tramos (incl. pendiente/lista/baja) — la
 * RLS admin ya permite ver todo el histórico, incluidos niños archivados. El motivo de baja
 * llega aparte, por la RPC de Dirección (`motivosBajaPorMatricula`). El agrupado y el
 * orden final los hace `agruparHistoricoPorCurso` (lib pura); aquí solo se filtra el
 * soft-delete y se ordena por `fecha_alta` como base estable.
 */
export async function getHistoricoMatriculas(ninoId: string): Promise<HistoricoTramo[]> {
  const supabase = await createClient()
  const [{ data, error }, motivos] = await Promise.all([
    supabase
      .from('matriculas')
      .select(
        'id, aula_id, curso_academico_id, fecha_alta, fecha_baja, estado, aulas_curso(aulas(nombre), cursos_academicos(nombre, fecha_inicio))'
      )
      .eq('nino_id', ninoId)
      .is('deleted_at', null)
      .order('fecha_alta', { ascending: true }),
    motivosBajaPorMatricula(supabase, [ninoId]),
  ])
  if (error) throw new LecturaFallida('getHistoricoMatriculas', error)

  return (data ?? []).map((m) => {
    const curso = extraerCurso(m.aulas_curso)
    return {
      id: m.id,
      aula_id: m.aula_id,
      aula_nombre: extraerNombreAula(m.aulas_curso) ?? '—',
      curso_id: m.curso_academico_id,
      curso_nombre: curso?.nombre ?? '—',
      curso_fecha_inicio: curso?.fecha_inicio ?? '',
      fecha_alta: m.fecha_alta,
      fecha_baja: m.fecha_baja,
      motivo_baja: motivos.get(m.id) ?? null,
      estado: m.estado,
    }
  })
}
