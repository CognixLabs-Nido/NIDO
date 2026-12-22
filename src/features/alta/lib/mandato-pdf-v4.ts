import { jsPDF } from 'jspdf'
import { PDFDocument, rgb, type PDFPage } from 'pdf-lib'

import { CARLITO_BOLD_B64, CARLITO_REGULAR_B64 } from './fuentes/carlito'
import { FirmaNoDecodifica } from './mandato-pdf'

/**
 * La PLANTILLA 4 del PDF del mandato SEPA (punto 9; decisiones `2026-12-22-las-plantillas-de-la-ficha-y-del-
 * mandato.md` y `2026-12-22-fondo-*.md`): la orden de domiciliación del centro, subida por la admin como fondo
 * fijo (`plantillas_fondo`), y pdf-lib escribiendo encima. Sin BIC, recurrente marcado y sin la casilla de
 * «pago único», sin la línea del alumno y con solo la fecha de la firma.
 *
 * DETERMINISTA, como la 3: con los mismos datos sellados y el mismo fondo sale el mismo fichero, byte a byte
 * (`updateMetadata: false`). Sus bytes entran en el sello (`documento_sha256`) y el fondo va dentro, así que
 * la fila no guarda el fondo (decisión `2026-12-22-fondo-el-mandato-no-guarda-su-fondo.md`). Este fichero NO SE TOCA una vez publicado: un cambio es una plantilla nueva. Las posiciones están
 * medidas sobre el fondo del mandato del curso 2026/2027 (A4 vertical, 2 páginas); un fondo con otra maqueta
 * pide una plantilla nueva. El fondo está en castellano: la plantilla también, firme desde el idioma que firme.
 *
 * El texto va en Carlito, la letra del fondo (decisión `2026-12-22-fondo-se-tapa-y-la-admin-ve-la-vista-previa.md`):
 * pdf-lib no incrusta una TTF sin fontkit, que no es dependencia del repo, así que jspdf escribe el texto en una
 * capa transparente, con la fuente en subconjunto, y pdf-lib la estampa sobre cada página. Los rectángulos que
 * tapan y el trazo de la firma los pinta pdf-lib debajo. La nota final del impreso no se toca (decisión
 * `2026-12-22-fondo-la-nota-final-del-sepa-se-queda.md`).
 */

export interface DatosMandatoPdfV4 {
  identificadorMandato: string
  iban: string
  titular: string
  titularDocumento: string
  titularDireccion: string
  acreedorDireccion: string
  acreedorCid: string
  /** El trazo, PNG en data URL. */
  firmaDataUrl: string
  fechaFirmaIso: string
  nombreTecleado: string
}

const ALTO = 841.89
/** Un color de texto, en 0-255 (lo que pide jspdf). */
type Tinta = readonly [number, number, number]
const NEGRO: Tinta = [31, 31, 36]
const GRIS: Tinta = [102, 102, 112]
/** El verde de los rótulos del fondo y el gris de su texto (medidos en el PDF). */
const VERDE_ROTULO: Tinta = [0x5b, 0xa5, 0x24]
const GRIS_FONDO: Tinta = [0x3b, 0x3b, 0x3b]
const BLANCO = rgb(1, 1, 1)
const y = (desdeArriba: number) => ALTO - desdeArriba

/** Cada dato, sobre la raya que le sigue a su rótulo (x desde el final del rótulo, base de la línea). */
const P1 = {
  referencia: { x: 366, base: 185.5, ancho: 175 },
  acreedorCid: { x: 194, base: 251.0, ancho: 300 },
  acreedorDireccion: { x: 104, base: 274.0, ancho: 430 },
  titular: { x: 193, base: 454.5, ancho: 340 },
  titularDocumento: { x: 148, base: 477.3, ancho: 300 },
  titularDireccion: { x: 104, base: 500.0, ancho: 430 },
  /** «Referencia del alumno/a», con sus dos líneas: fuera (decisión del 2026-12-22). */
  alumno: { x: 54, arriba: 560, ancho: 400, alto: 62 },
  /** «Swift BIC y número de cuenta - IBAN»: el rótulo pierde el BIC. */
  tituloIban: { x: 54, arriba: 630.5, ancho: 180, alto: 16, base: 642.7 },
  /** «BIC (Swift): ____»: fuera. */
  bic: { x: 54, arriba: 652, ancho: 160, alto: 15.5 },
  /** Los 24 recuadros del IBAN, medidos en el fondo. */
  iban: { x0: 55.3, paso: 18.975, base: 709.0 },
  /** El ☐ de «Pago recurrente», y «☐ Pago único» que se tapa. */
  recurrente: { x: 55.6, base: 777.4 },
  pagoUnico: { x: 156.5, arriba: 766.5, ancho: 64, alto: 15 },
}
const P2 = {
  lugarYFecha: { x: 54, arriba: 43.5, ancho: 300, alto: 16, base: 55.0 },
  firma: { x: 389, arriba: 97, ancho: 152, alto: 40 },
  nombreFirma: { x: 388.8, base: 153.5 },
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
/** La fecha de la firma en Madrid (UTC+1, o UTC+2 del último domingo de marzo al de octubre), sin `Intl`. */
function fechaLarga(iso: string): string {
  const t = new Date(iso)
  const anio = t.getUTCFullYear()
  const ultimoDomingo = (mes: number) => {
    const d = new Date(Date.UTC(anio, mes + 1, 0, 1))
    d.setUTCDate(d.getUTCDate() - d.getUTCDay())
    return d.getTime()
  }
  const verano = t.getTime() >= ultimoDomingo(2) && t.getTime() < ultimoDomingo(9)
  const d = new Date(t.getTime() + (verano ? 2 : 1) * 3600_000)
  return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`
}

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
export async function generarMandatoPdfV4(
  d: DatosMandatoPdfV4,
  fondo: Uint8Array
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(fondo, { updateMetadata: false })
  if (doc.getPageCount() !== 2) throw new Error('el fondo del mandato no tiene 2 páginas')
  const capa = crearCapa()
  const [p1, p2] = doc.getPages()

  const tapar = (p: PDFPage, c: { x: number; arriba: number; ancho: number; alto: number }) =>
    p.drawRectangle({
      x: c.x,
      y: y(c.arriba + c.alto),
      width: c.ancho,
      height: c.alto,
      color: BLANCO,
    })
  /** Un dato en su raya: 10 pt, o lo que haga falta (hasta 7) para que quepa entero. Nunca se corta. */
  const dato = (c: { x: number; base: number; ancho: number }, bruto: string) => {
    const t = capa.limpio(bruto)
    let size = 10
    while (size > 7 && capa.ancho(t, size) > c.ancho) size -= 0.5
    capa.escribir(0, t, { x: c.x, y: y(c.base - 1.5), size, tinta: NEGRO })
  }

  dato(P1.referencia, d.identificadorMandato)
  dato(P1.acreedorCid, d.acreedorCid)
  // La dirección del centro y la del titular son una sola línea: va entera en «Dirección», y el «Código postal
  // - Población - Provincia» se queda sin rellenar (no se parte una dirección adivinando).
  if (d.acreedorDireccion) dato(P1.acreedorDireccion, d.acreedorDireccion)
  dato(P1.titular, d.titular)
  dato(P1.titularDocumento, d.titularDocumento)
  dato(P1.titularDireccion, d.titularDireccion)

  tapar(p1, P1.alumno)
  tapar(p1, P1.tituloIban)
  capa.escribir(0, 'Número de cuenta - IBAN', {
    x: 55.1,
    y: y(P1.tituloIban.base),
    size: 11,
    negrita: true,
    tinta: VERDE_ROTULO,
  })
  tapar(p1, P1.bic)

  const iban = d.iban.replace(/\s+/g, '').toUpperCase()
  for (let i = 0; i < Math.min(iban.length, 24); i++) {
    const ch = iban[i]
    const w = capa.ancho(ch, 12, true)
    capa.escribir(0, ch, {
      x: P1.iban.x0 + i * P1.iban.paso + (P1.iban.paso - w) / 2,
      y: y(P1.iban.base),
      size: 12,
      negrita: true,
      tinta: NEGRO,
    })
  }

  // Recurrente marcado, y sin la casilla de «pago único» (decisión del 2026-12-22).
  capa.escribir(0, 'X', {
    x: P1.recurrente.x + 1.2,
    y: y(P1.recurrente.base),
    size: 9,
    negrita: true,
    tinta: NEGRO,
  })
  tapar(p1, P1.pagoUnico)

  // Solo la fecha, sin lugar: se tapa la línea impresa, con su año.
  tapar(p2, P2.lugarYFecha)
  capa.escribir(1, `Fecha: ${fechaLarga(d.fechaFirmaIso)}`, {
    x: 55.1,
    y: y(P2.lugarYFecha.base),
    size: 10.5,
    tinta: GRIS_FONDO,
  })

  const png = /^data:image\/png;base64,(.+)$/.exec(d.firmaDataUrl)
  try {
    if (!png) throw new Error('no es un PNG en data URL')
    const img = await doc.embedPng(png[1])
    const e = Math.min(1, P2.firma.ancho / img.width, P2.firma.alto / img.height)
    p2.drawImage(img, {
      x: P2.firma.x + (P2.firma.ancho - img.width * e) / 2,
      y: y(P2.firma.arriba + P2.firma.alto),
      width: img.width * e,
      height: img.height * e,
    })
  } catch (e) {
    throw new FirmaNoDecodifica(e)
  }
  capa.escribir(1, d.nombreTecleado, {
    x: P2.nombreFirma.x,
    y: y(P2.nombreFirma.base),
    size: 9,
    tinta: NEGRO,
  })

  doc.getPages().forEach((_, i) =>
    capa.escribir(i, `Mandato ${d.identificadorMandato} · página ${i + 1} de 2`, {
      x: 56,
      y: 18,
      size: 6.5,
      tinta: GRIS,
    })
  )

  await capa.estampar(doc)
  return doc.save({ useObjectStreams: false })
}
