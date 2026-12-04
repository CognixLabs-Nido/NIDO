import 'server-only'

import { origenExceso } from '@/features/beca-comedor/lib/origen-exceso'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/db'

import {
  construirPanelFamilia,
  type DesbordePanelInput,
  type FamiliaPanelInput,
  type LineaPanelInput,
  type PanelRecibosMes,
  type ReciboPanelInput,
} from '../lib/panel-familia'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

type EstadoRecibo = Database['public']['Enums']['estado_recibo']
type MetodoPago = Database['public']['Enums']['metodo_pago']

export interface PanelMesData extends PanelRecibosMes {
  cerrado: boolean
  cerradoAt: string | null
  esporadicos: EsporadicoResumen[]
  /** Excepción del mes por familia (metodo_pago_familia); refleja el selector aun sin recibo. */
  metodoPreferencia: Record<string, MetodoPago>
  /** PR-7: el método de la ficha de cada familia, el que coge el recibo si no hay excepción. */
  metodoFicha: Record<string, MetodoPago>
  /** Familias con mandato SEPA activo (para avisar de la que paga por banco sin él). */
  familiasConMandato: string[]
  /**
   * Lo que la última tanda del mes no pudo facturar (decisión del 2026-12-01): un niño por fila, con su nombre y
   * apellidos y el motivo. La tanda emite lo demás; esto es lo que la Dirección tiene que ver.
   */
  noGenerados: NoGenerado[]
}

export interface NoGenerado {
  id: string
  ninoNombre: string
  codigo: string
  motivo: string
}

/** Recibos esporádicos / re-giros del mes (nacen confirmados; read-only en el panel). */
export interface EsporadicoResumen {
  id: string
  familiaId: string | null
  familiaEtiqueta: string
  concepto: string | null
  estado: EstadoRecibo
  metodo: MetodoPago | null
  totalCentimos: number
  esRegiro: boolean
}

const VACIO: PanelMesData = {
  filas: [],
  indicadores: {
    numRecibos: 0,
    confirmados: 0,
    pendientes: 0,
    totalCentimos: 0,
    familiasSinRecibo: 0,
    desbordesPendientes: 0,
  },
  cerrado: false,
  cerradoAt: null,
  esporadicos: [],
  metodoPreferencia: {},
  metodoFicha: {},
  familiasConMandato: [],
  noGenerados: [],
}

/**
 * Datos del PANEL DEL MES (F-4-4) a grano FAMILIA: por cada familia con hijos activos,
 * su recibo regular del mes (borrador/confirmado) y el desglose de líneas; más las
 * familias SIN recibo (para cazar olvidos) y los esporádicos/re-giros del mes. RLS:
 * solo admin del centro ve recibos/líneas. Las tablas B-0 se tiparon a mano sin
 * `Relationships` (los embeds no tipan) → se traen por separado y se une en memoria.
 */
export async function getRecibosMesPanel(
  centroId: string,
  anio: number,
  mes: number
): Promise<PanelMesData> {
  const supabase = await createClient()

  // Familias con al menos un niño activo del centro + sus hijos.
  const { data: ninosRows, error: ninosErr } = await supabase
    .from('ninos')
    .select('id, nombre, apellidos, familia_id, matriculas!inner(estado, fecha_baja, deleted_at)')
    .eq('centro_id', centroId)
    .eq('matriculas.estado', 'activa')
    .is('matriculas.fecha_baja', null)
    .is('matriculas.deleted_at', null)
    .is('deleted_at', null)

  // Censo C: una lectura caída no es «sin familias» (el panel diría que no hay nada que cobrar).
  if (ninosErr) throw new LecturaFallida('getRecibosMesPanel: niños', ninosErr)
  const ninos = ninosRows ?? []

  // Los recibos del mes, antes que las familias: una familia con recibo regular del mes sale en el panel aunque hoy no
  // le quede ningún hijo activo (el niño dado de baja a mitad de mes paga el mes entero, y el que se fue a otro centro
  // también, a la familia que dejó aquí; decisiones del 2026-11-30 y del 2026-12-01). Sin esto, ese recibo se
  // generaba y la Dirección no lo veía para confirmarlo.
  const { data: recibosRows, error: recibosErr } = await supabase
    .from('recibos')
    .select(
      'id, familia_id, nino_id, estado, metodo, total_centimos, es_esporadico, concepto_esporadico, devuelto_de_recibo_id'
    )
    .eq('centro_id', centroId)
    .eq('anio', anio)
    .eq('mes', mes)
    .is('deleted_at', null)
  if (recibosErr) throw new LecturaFallida('getRecibosMesPanel: recibos', recibosErr)
  const recibos = recibosRows ?? []
  const regulares = recibos.filter((r) => !r.es_esporadico && r.devuelto_de_recibo_id == null)

  // Lo que la tanda no pudo facturar, antes de la salida temprana: si fallaron todas las familias, no queda ningún
  // recibo, y el panel tiene que decirlo igual (nunca un cero callado).
  const { data: noGenRows, error: noGenErr } = await supabase
    .from('recibos_no_generados')
    .select('id, nino_nombre, codigo, motivo')
    .eq('centro_id', centroId)
    .eq('anio', anio)
    .eq('mes', mes)
    .order('nino_nombre', { ascending: true })
  if (noGenErr) throw new LecturaFallida('getRecibosMesPanel: no generados', noGenErr)
  const noGenerados: NoGenerado[] = (noGenRows ?? []).map((r) => ({
    id: r.id,
    ninoNombre: r.nino_nombre,
    codigo: r.codigo,
    motivo: r.motivo,
  }))

  if (ninos.length === 0 && regulares.length === 0) {
    return { ...VACIO, noGenerados, ...(await soloCierre(supabase, centroId, anio, mes)) }
  }

  const familiaIds = [
    ...new Set(
      [...ninos.map((n) => n.familia_id), ...regulares.map((r) => r.familia_id)].filter(
        (x): x is string => x != null
      )
    ),
  ]

  const [familiasRes, tutoresRes, cierreRes, metodosRes, mandatosRes] = await Promise.all([
    supabase.from('familias').select('id, etiqueta, metodo_pago').in('id', familiaIds),
    supabase
      .from('familia_tutores')
      .select('familia_id, rol_familia, nombre_completo, usuario:usuarios(nombre_completo)')
      .in('familia_id', familiaIds)
      .is('deleted_at', null),
    supabase
      .from('cierre_mensual')
      .select('cerrado_at')
      .eq('centro_id', centroId)
      .eq('anio', anio)
      .eq('mes', mes)
      .maybeSingle(),
    supabase
      .from('metodo_pago_familia')
      .select('familia_id, metodo')
      .eq('centro_id', centroId)
      .eq('anio', anio)
      .eq('mes', mes)
      .is('deleted_at', null),
    supabase
      .from('mandatos_sepa')
      .select('familia_id')
      .in('familia_id', familiaIds)
      .eq('estado', 'activo')
      .is('deleted_at', null),
  ])
  // Sin cualquiera de ellas el panel mentiría: sin recibos, «sin recibo»; sin el cierre, el mes abierto;
  // sin los mandatos, «sin mandato»; sin los métodos, el de la ficha.
  const errPanel =
    familiasRes.error ??
    tutoresRes.error ??
    cierreRes.error ??
    metodosRes.error ??
    mandatosRes.error
  if (errPanel) throw new LecturaFallida('getRecibosMesPanel', errPanel)

  const metodoPreferencia: Record<string, MetodoPago> = {}
  for (const m of metodosRes.data ?? []) metodoPreferencia[m.familia_id] = m.metodo

  const metodoFicha: Record<string, MetodoPago> = {}
  // Sin elegir (NULL, 2026-12-03) no entra: la fila lo lee como «sin método de ficha».
  for (const f of familiasRes.data ?? []) if (f.metodo_pago) metodoFicha[f.id] = f.metodo_pago
  const familiasConMandato = [
    ...new Set(
      (mandatosRes.data ?? []).map((m) => m.familia_id).filter((x): x is string => x != null)
    ),
  ]

  const etiquetaPorFamilia = new Map((familiasRes.data ?? []).map((f) => [f.id, f.etiqueta]))
  const tutoresPorFamilia = new Map<string, string[]>()
  for (const tRow of tutoresRes.data ?? []) {
    const nombre = tRow.nombre_completo ?? tRow.usuario?.nombre_completo ?? ''
    if (!nombre) continue
    const actual = tutoresPorFamilia.get(tRow.familia_id) ?? []
    // Titular primero (orden estable para render).
    if (tRow.rol_familia === 'titular') actual.unshift(nombre)
    else actual.push(nombre)
    tutoresPorFamilia.set(tRow.familia_id, actual)
  }

  const hijosPorFamilia = new Map<string, Array<{ ninoId: string; nombre: string }>>()
  for (const n of ninos) {
    if (!n.familia_id) continue
    const actual = hijosPorFamilia.get(n.familia_id) ?? []
    actual.push({ ninoId: n.id, nombre: [n.nombre, n.apellidos].filter(Boolean).join(' ') })
    hijosPorFamilia.set(n.familia_id, actual)
  }

  const familias: FamiliaPanelInput[] = familiaIds.map((id) => ({
    familiaId: id,
    etiqueta: etiquetaPorFamilia.get(id) ?? '',
    tutores: tutoresPorFamilia.get(id) ?? [],
    hijos: hijosPorFamilia.get(id) ?? [],
  }))

  const esporadicosRaw = recibos.filter((r) => r.es_esporadico || r.devuelto_de_recibo_id != null)

  const regularesConFamilia = regulares.filter(
    (r): r is typeof r & { familia_id: string } => r.familia_id != null
  )

  // R-5: qué recibos están ya en una remesa CREADA (y no borrada). Es la salvaguarda de
  // "Modificar": con el enlace puesto, el recibo ha podido viajar al banco y no se toca.
  const remesadosIds = await getReciboIdsRemesados(
    supabase,
    regularesConFamilia.map((r) => r.id)
  )

  const recibosInput: ReciboPanelInput[] = regularesConFamilia.map((r) => ({
    id: r.id,
    familiaId: r.familia_id,
    estado: r.estado,
    metodo: r.metodo,
    totalCentimos: r.total_centimos,
    enRemesa: remesadosIds.has(r.id),
  }))

  const reciboRegularIds = recibosInput.map((r) => r.id)
  const { data: lineasRows, error: errLineas } =
    reciboRegularIds.length > 0
      ? await supabase
          .from('lineas_recibo')
          // `*` y no la lista de columnas: `arrastre_de_recibo_id` (PR-14) llega con la migración
          // 20261117120000, y una columna nombrada que aún no existe tumba la consulta entera
          // entre el despliegue y la migración. Con `*`, sin la columna no hay arrastres.
          .select('*')
          .in('recibo_id', reciboRegularIds)
      : { data: [], error: null }
  if (errLineas) throw new LecturaFallida('getRecibosMesPanel: líneas', errLineas)

  // El nombre de cada línea: el congelado si el niño se fue a otro centro (su ficha ya no es de aquí); el de la ficha
  // para los que no están entre los hijos activos (el de baja a mitad de mes); los activos salen de `hijos`.
  const activos = new Set(ninos.map((n) => n.id))
  const sinNombre = [
    ...new Set(
      (lineasRows ?? [])
        .filter((l) => l.nino_id != null && l.nino_nombre == null && !activos.has(l.nino_id))
        .map((l) => l.nino_id as string)
    ),
  ]
  const nombreDeFicha = new Map<string, string>()
  if (sinNombre.length > 0) {
    const { data: fichas, error: errFichas } = await supabase
      .from('ninos')
      .select('id, nombre, apellidos')
      .eq('centro_id', centroId)
      .in('id', sinNombre)
    if (errFichas) throw new LecturaFallida('getRecibosMesPanel: nombres', errFichas)
    for (const n of fichas ?? []) {
      nombreDeFicha.set(n.id, [n.nombre, n.apellidos].filter(Boolean).join(' '))
    }
  }

  const lineasInput: LineaPanelInput[] = (lineasRows ?? []).map((l) => ({
    id: l.id,
    reciboId: l.recibo_id,
    ninoId: l.nino_id,
    ninoNombre: l.nino_nombre ?? (l.nino_id ? (nombreDeFicha.get(l.nino_id) ?? null) : null),
    conceptoId: l.concepto_id,
    descripcion: l.descripcion,
    cantidad: l.cantidad,
    precioUnitarioCentimos: l.precio_unitario_centimos,
    importeCentimos: l.importe_centimos,
    // La columna es `text` con CHECK de dos valores (R-2); se estrecha aquí al union.
    origen: l.origen === 'manual' ? 'manual' : 'automatico',
    esArrastre: l.arrastre_de_recibo_id != null,
    // PR-1c: antes de aplicar 20261119120000 la columna no viene, y ninguna línea lo es.
    esSobrante: l.sobrante_de_desborde_id != null,
  }))

  // V2-4: desbordes de beca comedor PENDIENTES del mes (para el aviso + el diálogo de
  // resolución en la fila). RLS admin del centro. Se cuelgan de la fila por familia/recibo. Solo
  // los de beca: el sobrante de un cheque (PR-1c) cuelga de un recibo ya cobrado y se resuelve en
  // la gestión de cobros. `*` para leer el origen también antes de que exista la columna.
  const { data: desbordesRows, error: errDesbordes } = await supabase
    .from('beca_comedor_desborde')
    .select('*')
    .eq('centro_id', centroId)
    .eq('anio', anio)
    .eq('mes', mes)
    .eq('estado', 'pendiente')
  if (errDesbordes) throw new LecturaFallida('getRecibosMesPanel: desbordes', errDesbordes)

  const desbordesInput: DesbordePanelInput[] = (desbordesRows ?? [])
    .filter((d) => origenExceso(d) === 'beca')
    .map((d) => ({
      familiaId: d.familia_id,
      reciboId: d.recibo_id,
      cuotaCentimos: d.cuota_total_centimos,
      becaCentimos: d.beca_total_centimos,
      excesoCentimos: d.exceso_centimos,
    }))

  const panel = construirPanelFamilia(familias, recibosInput, lineasInput, desbordesInput)

  const esporadicos: EsporadicoResumen[] = esporadicosRaw
    .map((r) => ({
      id: r.id,
      familiaId: r.familia_id,
      familiaEtiqueta: r.familia_id ? (etiquetaPorFamilia.get(r.familia_id) ?? '') : '',
      concepto: r.concepto_esporadico,
      estado: r.estado,
      metodo: r.metodo,
      totalCentimos: r.total_centimos,
      esRegiro: r.devuelto_de_recibo_id != null,
    }))
    .sort((a, b) => a.familiaEtiqueta.localeCompare(b.familiaEtiqueta, 'es-ES'))

  return {
    ...panel,
    cerrado: cierreRes.data != null,
    cerradoAt: cierreRes.data?.cerrado_at ?? null,
    esporadicos,
    metodoPreferencia,
    metodoFicha,
    familiasConMandato,
    noGenerados,
  }
}

/**
 * R-5: de un lote de recibos, cuáles están incluidos en una remesa VIVA. `recibos_remesa`
 * no tiene borrado lógico propio, así que la remesa se une con `!inner` para descartar las
 * borradas (una remesa descartada no debe seguir bloqueando su recibo). RLS: admin del
 * centro. Si la lectura falla, se devuelven TODOS como remesados: ante la duda el candado
 * se queda echado, que es el sentido de la salvaguarda.
 */
async function getReciboIdsRemesados(
  supabase: Awaited<ReturnType<typeof createClient>>,
  reciboIds: string[]
): Promise<Set<string>> {
  if (reciboIds.length === 0) return new Set()

  const { data, error } = await supabase
    .from('recibos_remesa')
    .select('recibo_id, remesa:remesas!inner(deleted_at)')
    .in('recibo_id', reciboIds)
    .is('remesa.deleted_at', null)

  if (error) throw new LecturaFallida('getReciboIdsRemesados', error)
  return new Set((data ?? []).map((r) => r.recibo_id))
}

async function soloCierre(
  supabase: Awaited<ReturnType<typeof createClient>>,
  centroId: string,
  anio: number,
  mes: number
): Promise<{ cerrado: boolean; cerradoAt: string | null }> {
  const { data, error } = await supabase
    .from('cierre_mensual')
    .select('cerrado_at')
    .eq('centro_id', centroId)
    .eq('anio', anio)
    .eq('mes', mes)
    .maybeSingle()
  if (error) throw new LecturaFallida('soloCierre', error)
  return { cerrado: data != null, cerradoAt: data?.cerrado_at ?? null }
}
