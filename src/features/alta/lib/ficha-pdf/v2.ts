import { jsPDF } from 'jspdf'
import { PDFDocument, rgb, type Color, type PDFPage } from 'pdf-lib'

import { CARLITO_BOLD_B64, CARLITO_REGULAR_B64 } from '../fuentes/carlito'
import type { CopiaFichaFirmada } from './tipos'

/**
 * La PLANTILLA 2 del PDF de la ficha firmada (punto 9; decisiones `2026-12-22-las-plantillas-de-la-ficha-y-
 * del-mandato.md` y `2026-12-22-fondo-*.md`): la ficha de solicitud del centro, subida por la admin como
 * fondo fijo (`plantillas_fondo`), y pdf-lib escribiendo encima. Lo que el impreso no tiene sitio para
 * enseñar (lo pedagógico, lo médico, los servicios, la firma) va en un anexo detrás, para que el PDF siga
 * siendo la copia ENTERA de lo que se firmó.
 *
 * Igual que la 1, este fichero NO SE TOCA una vez publicado: lo firmado con la 2 se compone con esto y con
 * el fondo de su firma (su sha256 va en la firma y se comprueba antes de componer). Y no lee nada vivo:
 * ni traducciones, ni `Intl`, ni helpers compartidos. Las posiciones están medidas sobre el fondo de la
 * ficha del curso 2026/2027 (A4 vertical, 2 páginas); un fondo con otra maqueta pide una plantilla nueva.
 *
 * El texto va en Carlito, la letra del fondo (decisión `2026-12-22-fondo-se-tapa-y-la-admin-ve-la-vista-previa.md`):
 * pdf-lib no incrusta una TTF sin fontkit, que no es dependencia del repo, así que jspdf escribe el texto en una
 * capa transparente, con la fuente en subconjunto, y pdf-lib la estampa sobre cada página. Los rectángulos que
 * tapan, las rayas y el trazo de la firma los pinta pdf-lib debajo.
 */

const ALTO = 841.89
/** Un color de texto, en 0-255 (lo que pide jspdf). */
type Tinta = readonly [number, number, number]
const NEGRO: Tinta = [31, 31, 36]
const GRIS: Tinta = [102, 102, 112]
/** El verde de los rótulos del fondo y el gris de su texto (medidos en el PDF). */
const VERDE_ROTULO: Tinta = [0x5b, 0xa5, 0x24]
const GRIS_FONDO: Tinta = [0x3b, 0x3b, 0x3b]
const RAYA = rgb(0.82, 0.82, 0.85)
const BLANCO = rgb(1, 1, 1)
/** El verde claro de las celdas de cabecera del fondo (medido en el PDF). */
const VERDE_CELDA = rgb(0.918, 0.957, 0.882)

/** Una caja medida con y desde ARRIBA (como la mide un visor); `y()` la pasa a la de pdf-lib. */
interface Caja {
  x: number
  /** La línea sobre la que se escribe, desde arriba. */
  raya: number
  ancho: number
  /** Lo que hay de alto libre encima de la raya, hasta el rótulo. */
  libre: number
}
const y = (desdeArriba: number) => ALTO - desdeArriba

const col3 = (raya: number): [Caja, Caja, Caja] => [
  { x: 65.5, raya, ancho: 147, libre: 17 },
  { x: 223.8, raya, ancho: 147, libre: 17 },
  { x: 382.2, raya, ancho: 147, libre: 17 },
]
const col2 = (raya: number): [Caja, Caja] => [
  { x: 65.8, raya, ancho: 226, libre: 17 },
  { x: 303.3, raya, ancho: 226, libre: 17 },
]

/** Página 1 del fondo. */
const P1 = {
  sip: { x: 383.5, raya: 205, ancho: 148, libre: 18 },
  matricula: { x: 66.0, y: 166.0, ancho: 80, alto: 17 },
  alumno: [col3(303.4), col3(349.2), col3(395.0)],
  domicilio: [col3(476.0), col3(521.8)],
  cabeceraTutores: [
    { x0: 60.8, x1: 297.3, y0: 566.0, y1: 588.0, centro: 179.05 },
    { x0: 298.3, x1: 534.7, y0: 566.0, y1: 588.0, centro: 416.5 },
  ],
  tutores: {
    nombre: col2(625.9),
    dni: col2(670.7),
    nacimiento: col2(715.5),
    domicilio: col2(760.3),
    /** La fila de la población la parte el salto de página: el valor va junto al rótulo. */
    poblacion: [
      { x: 120, raya: 786.0, ancho: 172, libre: 13 },
      { x: 357.5, raya: 786.0, ancho: 172, libre: 13 },
    ],
  },
} as const

/** Página 2 del fondo. */
const P2 = {
  tutores: {
    estudios: col2(105.7),
    empresa: col2(150.5),
    telefono: col2(195.3),
    email: col2(240.1),
  },
  observaciones: { x: 65.5, raya: 320.5, ancho: 226, libre: 17 },
  comoNosConocio: { x: 303.0, raya: 320.5, ancho: 226, libre: 17 },
  /** «En ___, a __ de ___ de 2026»: se tapa y se escribe solo la fecha (decisión del 2026-12-22). */
  lugarYFecha: { x: 59.5, y: 384.5, ancho: 342, alto: 17, base: 397.0 },
  firma: { x: 362, arriba: 441, ancho: 174, alto: 32 },
  nombreFirma: { x: 362.1, base: 503.0 },
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

const dos = (n: number) => String(n).padStart(2, '0')

/** El día de la firma en Madrid (UTC+1, o UTC+2 del último domingo de marzo al de octubre), sin `Intl`. */
function diaEnMadrid(iso: string): Date {
  const t = new Date(iso)
  const anio = t.getUTCFullYear()
  const ultimoDomingo = (mes: number) => {
    const d = new Date(Date.UTC(anio, mes + 1, 0, 1))
    d.setUTCDate(d.getUTCDate() - d.getUTCDay())
    return d.getTime()
  }
  const verano = t.getTime() >= ultimoDomingo(2) && t.getTime() < ultimoDomingo(9)
  return new Date(t.getTime() + (verano ? 2 : 1) * 3600_000)
}
const fechaLarga = (iso: string) => {
  const d = diaEnMadrid(iso)
  return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`
}
const instante = (iso: string) => {
  const t = new Date(iso)
  return `${dos(t.getUTCDate())}/${dos(t.getUTCMonth() + 1)}/${t.getUTCFullYear()} ${dos(t.getUTCHours())}:${dos(t.getUTCMinutes())} UTC`
}
/** Una fecha `AAAA-MM-DD` como `DD/MM/AAAA`; otra cosa, tal cual. */
function fecha(v: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  return d ? `${d[3]}/${d[2]}/${d[1]}` : v
}

/** Los rótulos y los códigos de la base en castellano, copiados de la plantilla 1 (que no cambia). */
const ROTULOS: Record<string, string> = {
  sexo: 'Sexo',
  idioma_principal: 'Idioma principal',
  estado_civil_familia: 'Estado civil de la familia',
  rol_familia: 'En la familia',
  lactancia_estado: 'Lactancia',
  lactancia_observaciones: 'Lactancia: observaciones',
  control_esfinteres: 'Control de esfínteres',
  control_esfinteres_observaciones: 'Control de esfínteres: observaciones',
  siesta_horario_habitual: 'Siesta: horario habitual',
  siesta_numero_diario: 'Siestas al día',
  siesta_observaciones: 'Siesta: observaciones',
  tipo_alimentacion: 'Alimentación',
  alimentacion_observaciones: 'Alimentación: observaciones',
  idiomas_casa: 'Idiomas en casa',
  tiene_hermanos_en_centro: 'Hermanos en el centro',
  servicio: 'Servicio',
  respuesta: 'Respuesta',
  forma: 'Forma',
  con_justificante: 'Con justificante',
  aceptado_en: 'Dada el',
  alergias_graves: 'Alergias graves',
  notas_emergencia: 'Notas de emergencia',
  medicacion_habitual: 'Medicación habitual',
  alergias_leves: 'Alergias leves',
  medico_familia: 'Médico de familia',
  telefono_emergencia: 'Teléfono de emergencia',
}
const CODIGOS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  sexo: {
    F: 'Femenino',
    M: 'Masculino',
    X: 'No binario / otro',
    no_contesta: 'Prefiero no decirlo',
  },
  estado_civil_familia: {
    casados: 'Casados',
    separados: 'Separados',
    divorciados: 'Divorciados',
    pareja_de_hecho: 'Pareja de hecho',
    soltero: 'Soltero/a',
    viudo: 'Viudo/a',
  },
  como_nos_conocio: {
    internet: 'Por internet',
    redes_sociales: 'Por redes sociales',
    recomendacion: 'Por recomendación',
    paso_por_delante: 'Paso por delante',
    otro: 'Otro',
  },
  idioma_principal: { es: 'Español', en: 'Inglés', va: 'Valenciano' },
  idiomas_casa: { es: 'Español', en: 'Inglés', va: 'Valenciano' },
  lactancia_estado: {
    materna: 'Lactancia materna',
    biberon: 'Biberón',
    mixta: 'Mixta',
    finalizada: 'Finalizada',
    no_aplica: 'No aplica',
  },
  control_esfinteres: {
    panal_completo: 'Con pañal',
    transicion: 'En transición',
    sin_panal_diurno: 'Sin pañal de día',
    sin_panal_total: 'Sin pañal',
  },
  tipo_alimentacion: {
    omnivora: 'Estándar / sin restricciones',
    vegetariana: 'Vegetariana',
    vegana: 'Vegana',
    sin_lactosa: 'Sin lactosa',
    sin_gluten: 'Sin gluten',
    otra: 'Otra',
  },
  servicio: { comedor: 'Comedor', matinera: 'Matinera', vespertina: 'Tarde' },
  respuesta: { mensual: 'Todos los meses', no: 'No', dias_sueltos: 'Días sueltos', si: 'Sí' },
  forma: { transferencia: 'Transferencia', efectivo: 'Efectivo' },
}

function valor(v: unknown, campo = ''): string {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (Array.isArray(v))
    return v
      .map((x) => valor(x, campo))
      .filter(Boolean)
      .join(', ')
  if (typeof v === 'string' && CODIGOS[campo]?.[v]) return CODIGOS[campo][v]
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}T/.test(v) ? instante(v) : fecha(v)
  if (typeof v === 'number') return String(v)
  return JSON.stringify(v)
}
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const lista = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : [])
const unir = (sep: string, ...partes: unknown[]) =>
  partes
    .map((p) => valor(p))
    .filter(Boolean)
    .join(sep)

interface Trazo {
  pagina: number
  texto: string
  x: number
  /** La base de la línea, desde ABAJO (como pdf-lib). */
  y: number
  size: number
  negrita: boolean
  tinta: Tinta
}

/** Un jspdf con las dos Carlito, en pt. La fecha y el id fijos: la capa sale igual byte a byte. */
function lienzo(ancho: number, alto: number): jsPDF {
  const j = new jsPDF({ unit: 'pt', format: [ancho, alto], compress: true })
  j.setCreationDate(new Date(Date.UTC(2000, 0, 1)))
  j.setFileId('00000000000000000000000000000000')
  j.addFileToVFS('Carlito-Regular.ttf', CARLITO_REGULAR_B64)
  j.addFont('Carlito-Regular.ttf', 'Carlito', 'normal')
  j.addFileToVFS('Carlito-Bold.ttf', CARLITO_BOLD_B64)
  j.addFont('Carlito-Bold.ttf', 'Carlito', 'bold')
  return j
}

/** El texto de la plantilla: se mide y se apunta mientras se compone, y se estampa al final. */
function crearCapa() {
  const medidor = lienzo(595.28, ALTO)
  const trazos: Trazo[] = []
  const usar = (j: jsPDF, negrita: boolean) => j.setFont('Carlito', negrita ? 'bold' : 'normal')
  const glifos = (negrita: boolean): Record<number, number> => {
    usar(medidor, negrita)
    return (
      medidor.getFont().metadata as { cmap: { unicode: { codeMap: Record<number, number> } } }
    ).cmap.unicode.codeMap
  }
  const tiene = { normal: glifos(false), negrita: glifos(true) }
  /** Lo que Carlito no tiene (un emoji, otra escritura) sale como «?». */
  const limpio = (texto: string, negrita = false): string => {
    const mapa = negrita ? tiene.negrita : tiene.normal
    let out = ''
    for (const ch of texto) out += mapa[ch.codePointAt(0) ?? 0] === undefined ? '?' : ch
    return out
  }
  return {
    limpio,
    ancho(texto: string, size: number, negrita = false): number {
      usar(medidor, negrita)
      return medidor.getStringUnitWidth(texto) * size
    },
    escribir(
      pagina: number,
      texto: string,
      o: Omit<Trazo, 'pagina' | 'texto' | 'negrita'> & { negrita?: boolean }
    ) {
      const negrita = o.negrita ?? false
      trazos.push({ ...o, pagina, texto: limpio(texto, negrita), negrita })
    },
    async estampar(doc: PDFDocument) {
      const paginas = doc.getPages()
      const medidas = paginas.map((p) => p.getSize())
      const j = lienzo(medidas[0].width, medidas[0].height)
      medidas.slice(1).forEach((m) => j.addPage([m.width, m.height]))
      for (const t of trazos) {
        j.setPage(t.pagina + 1)
        usar(j, t.negrita)
        j.setFontSize(t.size)
        j.setTextColor(t.tinta[0], t.tinta[1], t.tinta[2])
        j.text(t.texto, t.x, medidas[t.pagina].height - t.y)
      }
      const capa = await PDFDocument.load(j.output('arraybuffer'), { updateMetadata: false })
      const estampas = await doc.embedPdf(
        capa,
        paginas.map((_, i) => i)
      )
      paginas.forEach((p, i) => p.drawPage(estampas[i], { x: 0, y: 0 }))
    },
  }
}
type Capa = ReturnType<typeof crearCapa>

function partir(texto: string, capa: Capa, size: number, max: number, negrita = false): string[] {
  const ancho = (t: string) => capa.ancho(t, size, negrita)
  const out: string[] = []
  let linea = ''
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const prueba = linea ? `${linea} ${palabra}` : palabra
    if (ancho(prueba) <= max) {
      linea = prueba
      continue
    }
    if (linea) out.push(linea)
    linea = ''
    let trozo = ''
    for (const ch of palabra) {
      if (ancho(trozo + ch) <= max) trozo += ch
      else {
        out.push(trozo)
        trozo = ch
      }
    }
    linea = trozo
  }
  if (linea || out.length === 0) out.push(linea)
  return out
}

/** Una celda del impreso: lo que no cabe en él, ni en letra pequeña, va entero al anexo. */
interface Desborde {
  rotulo: string
  texto: string
}

export async function componerFichaFirmadaV2(
  c: CopiaFichaFirmada,
  fondo: Uint8Array
): Promise<Uint8Array> {
  if (c.fichaVersion !== 1)
    throw new Error(`la plantilla 2 no sabe componer la ficha ${c.fichaVersion}`)

  const doc = await PDFDocument.load(fondo, { updateMetadata: false })
  if (doc.getPageCount() !== 2) throw new Error('el fondo de la ficha no tiene 2 páginas')
  const capa = crearCapa()
  const [p1, p2] = doc.getPages()
  const num = (p: PDFPage) => doc.getPages().indexOf(p)
  const desbordes: Desborde[] = []

  const tapar = (
    p: PDFPage,
    x: number,
    arriba: number,
    ancho: number,
    alto: number,
    color: Color = BLANCO
  ) => p.drawRectangle({ x, y: y(arriba + alto), width: ancho, height: alto, color })

  /** Escribe en una celda: 10 pt si cabe en una línea; si no, más pequeño y en dos; si ni así, al anexo. */
  const celda = (p: PDFPage, caja: Caja, rotulo: string, bruto: string) => {
    const texto = capa.limpio(bruto)
    if (!texto) return
    for (const size of [10, 9, 8]) {
      if (capa.ancho(texto, size) <= caja.ancho) {
        capa.escribir(num(p), texto, { x: caja.x, y: y(caja.raya - 3), size, tinta: NEGRO })
        return
      }
    }
    for (const size of [8, 7]) {
      const lineas = partir(texto, capa, size, caja.ancho)
      if (lineas.length <= 2 && (size + 1) * lineas.length <= caja.libre) {
        lineas.forEach((l, i) =>
          capa.escribir(num(p), l, {
            x: caja.x,
            y: y(caja.raya - 3 - (lineas.length - 1 - i) * (size + 1)),
            size,
            tinta: NEGRO,
          })
        )
        return
      }
    }
    desbordes.push({ rotulo, texto })
    capa.escribir(num(p), '(sigue en el anexo)', {
      x: caja.x,
      y: y(caja.raya - 3),
      size: 8,
      tinta: GRIS,
    })
  }

  const f = c.ficha
  const nino = obj(f.nino)
  const tutores = lista(f.tutores)
  // «Tutor/a 1» es el titular de la familia y «Tutor/a 2» el segundo (decisión del 2026-12-22: la app no
  // guarda el sexo y no se inventa). Un tercero, si lo hubiera, no tiene columna: va al anexo.
  const t1 = tutores.find((t) => t.rol_familia === 'titular')
  const t2 = tutores.find((t) => t.rol_familia === 'segundo_tutor')
  const otros = tutores.filter((t) => t !== t1 && t !== t2)
  const comedor = lista(f.servicios).find((s) => s.servicio === 'comedor')
  // «Media pensión» = Sí si el comedor se contrata todos los meses, No si no (decisión del 2026-12-22).
  // Sin respuesta del comedor, la casilla queda vacía.
  const mediaPension =
    comedor?.respuesta === 'mensual' ? 'Sí' : comedor?.respuesta === 'no' ? 'No' : ''

  // ── Página 1 ──
  // Nº de matrícula: fuera (decisión del 2026-12-22). Se tapa su rótulo con el verde de la celda.
  tapar(p1, P1.matricula.x, P1.matricula.y, P1.matricula.ancho, P1.matricula.alto, VERDE_CELDA)
  celda(p1, P1.sip, 'SIP', valor(nino.sip))

  const [a1, a2, a3] = P1.alumno
  celda(p1, a1[0], 'Primer apellido', valor(nino.primer_apellido))
  celda(p1, a1[1], 'Segundo apellido', valor(nino.segundo_apellido))
  celda(p1, a1[2], 'Nombre', valor(nino.nombre))
  celda(p1, a2[0], 'Lugar de nacimiento', valor(nino.lugar_nacimiento))
  celda(p1, a2[1], 'Fecha de nacimiento', valor(nino.fecha_nacimiento))
  celda(p1, a2[2], 'D.N.I.', valor(nino.dni))
  celda(p1, a3[0], 'Nacionalidad', valor(nino.nacionalidad))
  celda(p1, a3[1], 'Nº total de hermanos', valor(nino.hermanos_total))
  celda(p1, a3[2], 'Lugar que ocupa', valor(nino.hermanos_lugar))

  const [d1, d2] = P1.domicilio
  celda(p1, d1[0], 'Dirección', unir(', ', nino.direccion_calle, nino.direccion_numero))
  celda(p1, d1[1], 'Población', valor(nino.direccion_ciudad))
  celda(p1, d1[2], 'C.P.', valor(nino.direccion_cp))
  const telefonos = [...new Set(tutores.map((t) => valor(t.telefono)).filter(Boolean))]
  celda(p1, d2[0], 'Teléfonos de contacto', telefonos.join(' / '))
  celda(p1, d2[1], 'Provincia', valor(nino.direccion_provincia))
  celda(p1, d2[2], 'Media pensión', mediaPension)

  // «PADRE / TUTOR» y «MADRE / TUTORA» pasan a «Tutor/a 1» y «Tutor/a 2».
  P1.cabeceraTutores.forEach((h, i) => {
    tapar(p1, h.x0, h.y0, h.x1 - h.x0, h.y1 - h.y0, VERDE_CELDA)
    const t = `Tutor/a ${i + 1}`
    const size = 11
    capa.escribir(0, t, {
      x: h.centro - capa.ancho(t, size, true) / 2,
      y: y(581.5),
      size,
      negrita: true,
      tinta: VERDE_ROTULO,
    })
  })
  const tutor = (t: Record<string, unknown> | undefined, i: 0 | 1) => {
    if (!t) return
    const n = `Tutor/a ${i + 1}`
    celda(p1, P1.tutores.nombre[i], `${n}: nombre y apellidos`, valor(t.nombre_completo))
    celda(p1, P1.tutores.dni[i], `${n}: D.N.I.`, valor(t.dni_numero))
    celda(p1, P1.tutores.nacimiento[i], `${n}: fecha de nacimiento`, valor(t.fecha_nacimiento))
    celda(
      p1,
      P1.tutores.domicilio[i],
      `${n}: domicilio`,
      unir(', ', t.direccion_calle, t.direccion_numero)
    )
    celda(
      p1,
      P1.tutores.poblacion[i],
      `${n}: población`,
      unir(' ', t.direccion_cp, t.direccion_ciudad)
    )
    celda(p2, P2.tutores.estudios[i], `${n}: estudios`, valor(t.estudios))
    celda(p2, P2.tutores.empresa[i], `${n}: empresa`, valor(t.empresa))
    celda(p2, P2.tutores.telefono[i], `${n}: teléfono`, valor(t.telefono))
    celda(p2, P2.tutores.email[i], `${n}: e-mail`, valor(t.email))
  }
  tutor(t1, 0)
  tutor(t2, 1)

  // ── Página 2 ──
  celda(p2, P2.observaciones, 'Observaciones', valor(nino.observaciones_familia))
  // «¿Cómo nos has conocido?»: lo que se contestó, o vacío. Nunca inventado.
  const como =
    nino.como_nos_conocio === 'otro'
      ? unir(': ', 'Otro', nino.como_nos_conocio_otro)
      : valor(nino.como_nos_conocio, 'como_nos_conocio')
  celda(p2, P2.comoNosConocio, '¿Cómo nos has conocido?', como)

  // Solo la fecha, sin lugar (decisión del 2026-12-22): se tapa la línea impresa entera, con su año.
  const lf = P2.lugarYFecha
  tapar(p2, lf.x, lf.y, lf.ancho, lf.alto)
  capa.escribir(1, `Fecha: ${fechaLarga(c.firmadoAt)}`, {
    x: 60.1,
    y: y(lf.base),
    size: 11,
    tinta: GRIS_FONDO,
  })

  let trazo = false
  if (c.firmaImagen) {
    const png = /^data:image\/png;base64,(.+)$/.exec(c.firmaImagen)
    if (png) {
      try {
        const img = await doc.embedPng(png[1])
        const e = Math.min(1, P2.firma.ancho / img.width, P2.firma.alto / img.height)
        p2.drawImage(img, {
          x: P2.firma.x + (P2.firma.ancho - img.width * e) / 2,
          y: y(P2.firma.arriba + P2.firma.alto),
          width: img.width * e,
          height: img.height * e,
        })
        trazo = true
      } catch {
        trazo = false
      }
    }
  }
  capa.escribir(1, capa.limpio(c.nombreTecleado), {
    x: P2.nombreFirma.x,
    y: y(P2.nombreFirma.base),
    size: 9,
    tinta: NEGRO,
  })

  // ── El anexo: lo que el impreso no tiene sitio para enseñar ──
  const A4: [number, number] = [595.28, ALTO]
  const MARGEN = 56
  const ANCHO = A4[0] - MARGEN * 2
  let pagina = doc.addPage(A4)
  let cursor = ALTO - MARGEN

  const sitio = (alto: number) => {
    if (cursor - alto >= MARGEN) return
    pagina = doc.addPage(A4)
    cursor = ALTO - MARGEN
  }
  const texto = (t: string, size: number, negrita: boolean, tinta: Tinta = NEGRO) => {
    for (const l of partir(capa.limpio(t, negrita), capa, size, ANCHO, negrita)) {
      sitio(size + 4)
      capa.escribir(num(pagina), l, { x: MARGEN, y: cursor - size, size, negrita, tinta })
      cursor -= size + 4
    }
  }
  const titulo = (t: string) => {
    sitio(40)
    cursor -= 10
    texto(t, 12, true)
    pagina.drawLine({
      start: { x: MARGEN, y: cursor + 1 },
      end: { x: A4[0] - MARGEN, y: cursor + 1 },
      thickness: 0.5,
      color: RAYA,
    })
    cursor -= 4
  }
  const fila = (rotulo: string, v: string) => {
    const lineas = partir(capa.limpio(v || '—'), capa, 9, ANCHO - 170)
    sitio(13)
    capa.escribir(num(pagina), capa.limpio(rotulo), {
      x: MARGEN,
      y: cursor - 9,
      size: 9,
      tinta: GRIS,
    })
    for (const l of lineas) {
      sitio(13)
      capa.escribir(num(pagina), l, { x: MARGEN + 170, y: cursor - 9, size: 9, tinta: NEGRO })
      cursor -= 13
    }
  }
  const bloque = (o: Record<string, unknown>, campos: string[]) =>
    campos.forEach((k) => fila(ROTULOS[k] ?? k, valor(o[k], k)))
  const varios = (items: Record<string, unknown>[], campos: string[], vacio: string) => {
    if (items.length === 0) return texto(vacio, 9, false, GRIS)
    items.forEach((it, i) => {
      if (i > 0) cursor -= 6
      bloque(it, campos)
    })
  }

  texto('Anexo de la ficha firmada', 16, true)
  cursor -= 2
  texto(
    'Lo que se firmó y el impreso del centro no tiene sitio para enseñar. Todo sale de la copia guardada en la firma, que da el sello.',
    9,
    false,
    GRIS
  )
  titulo('La firma')
  fila('Firmada el', instante(c.firmadoAt))
  fila(
    'Cómo',
    c.metodoFirma === 'presencial'
      ? 'En papel, registrada por Dirección del centro'
      : 'Con el dedo, en la app'
  )
  fila('Nombre escrito', c.nombreTecleado)
  if (c.firmaImagen && !trazo) fila('Trazo', 'guardado, pero no se puede dibujar')
  fila('Versión de la ficha', String(c.fichaVersion))
  fila('Versión de esta plantilla', String(c.plantillaPdfVersion))
  fila('Sello (sha256)', c.contenidoSha256)

  titulo('El niño o la niña')
  bloque(nino, ['sexo', 'idioma_principal', 'estado_civil_familia'])
  if (otros.length) {
    titulo('Otros tutores')
    otros.forEach((t, i) => {
      if (i > 0) cursor -= 6
      fila('Nombre y apellidos', valor(t.nombre_completo))
      fila('D.N.I.', valor(t.dni_numero))
      fila('Teléfono', valor(t.telefono))
      fila('E-mail', valor(t.email))
    })
  }
  if (desbordes.length) {
    titulo('Lo que no cabe en el impreso')
    desbordes.forEach((d) => fila(d.rotulo, d.texto))
  }
  titulo('Datos pedagógicos')
  bloque(obj(f.pedagogicos), [
    'lactancia_estado',
    'lactancia_observaciones',
    'control_esfinteres',
    'control_esfinteres_observaciones',
    'siesta_horario_habitual',
    'siesta_numero_diario',
    'siesta_observaciones',
    'tipo_alimentacion',
    'alimentacion_observaciones',
    'idiomas_casa',
    'tiene_hermanos_en_centro',
  ])
  titulo('Servicios pedidos')
  varios(lista(f.servicios), ['servicio', 'respuesta'], 'Ninguno.')
  titulo('Gastos de gestión')
  varios(lista(f.gastos_gestion), ['forma', 'con_justificante'], 'Ninguno.')
  titulo('Ficha médica')
  bloque(obj(f.medico), [
    'alergias_graves',
    'alergias_leves',
    'medicacion_habitual',
    'notas_emergencia',
    'medico_familia',
    'telefono_emergencia',
  ])
  titulo('Imagen (no forma parte del sello: se puede retirar en cualquier momento)')
  varios(
    lista(f.imagen),
    ['respuesta', 'aceptado_en'],
    'Ninguna respuesta en el momento de la firma.'
  )

  // El pie, en todas las páginas: el sello y la página, para que una hoja suelta diga de qué firma es.
  const paginas = doc.getPages()
  paginas.forEach((_, i) =>
    capa.escribir(
      i,
      `Ficha firmada el ${instante(c.firmadoAt)} · sello ${c.contenidoSha256} · página ${i + 1} de ${paginas.length}`,
      { x: 56, y: 18, size: 6.5, tinta: GRIS }
    )
  )

  await capa.estampar(doc)
  return doc.save({ useObjectStreams: false })
}
