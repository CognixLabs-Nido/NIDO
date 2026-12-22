import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'

import { FirmaNoDecodifica } from './mandato-pdf'

/**
 * La PLANTILLA 4 del PDF del mandato SEPA (punto 9; decisiones `2026-12-22-las-plantillas-de-la-ficha-y-del-
 * mandato.md` y `2026-12-22-fondo-*.md`): la orden de domiciliación del centro, subida por la admin como fondo
 * fijo (`plantillas_fondo`), y pdf-lib escribiendo encima. Sin BIC, recurrente marcado y sin la casilla de
 * «pago único», sin la línea del alumno y con solo la fecha de la firma.
 *
 * DETERMINISTA, como la 3: con los mismos datos sellados y el mismo fondo sale el mismo fichero, byte a byte
 * (`updateMetadata: false`). Sus bytes entran en el sello (`documento_sha256`), y el sha256 del fondo va en
 * la fila. Este fichero NO SE TOCA una vez publicado: un cambio es una plantilla nueva. Las posiciones están
 * medidas sobre el fondo del mandato del curso 2026/2027 (A4 vertical, 2 páginas); un fondo con otra maqueta
 * pide una plantilla nueva. El fondo está en castellano: la plantilla también, firme desde el idioma que firme.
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
const NEGRO = rgb(0.12, 0.12, 0.14)
const GRIS = rgb(0.4, 0.4, 0.44)
const BLANCO = rgb(1, 1, 1)
const VERDE_ROTULO = rgb(0x5b / 255, 0xa5 / 255, 0x24 / 255)
const GRIS_FONDO = rgb(0x3b / 255, 0x3b / 255, 0x3b / 255)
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

function limpio(texto: string, font: PDFFont): string {
  let out = ''
  for (const ch of texto) {
    try {
      font.widthOfTextAtSize(ch, 10)
      out += ch
    } catch {
      out += '?'
    }
  }
  return out
}

export async function generarMandatoPdfV4(
  d: DatosMandatoPdfV4,
  fondo: Uint8Array
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(fondo, { updateMetadata: false })
  if (doc.getPageCount() !== 2) throw new Error('el fondo del mandato no tiene 2 páginas')
  const normal = await doc.embedFont(StandardFonts.Helvetica)
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold)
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
  const dato = (p: PDFPage, c: { x: number; base: number; ancho: number }, bruto: string) => {
    const t = limpio(bruto, normal)
    let size = 10
    while (size > 7 && normal.widthOfTextAtSize(t, size) > c.ancho) size -= 0.5
    p.drawText(t, { x: c.x, y: y(c.base - 1.5), size, font: normal, color: NEGRO })
  }

  dato(p1, P1.referencia, d.identificadorMandato)
  dato(p1, P1.acreedorCid, d.acreedorCid)
  // La dirección del centro y la del titular son una sola línea: va entera en «Dirección», y el «Código postal
  // - Población - Provincia» se queda sin rellenar (no se parte una dirección adivinando).
  if (d.acreedorDireccion) dato(p1, P1.acreedorDireccion, d.acreedorDireccion)
  dato(p1, P1.titular, d.titular)
  dato(p1, P1.titularDocumento, d.titularDocumento)
  dato(p1, P1.titularDireccion, d.titularDireccion)

  tapar(p1, P1.alumno)
  tapar(p1, P1.tituloIban)
  p1.drawText('Número de cuenta - IBAN', {
    x: 55.1,
    y: y(P1.tituloIban.base),
    size: 11,
    font: negrita,
    color: VERDE_ROTULO,
  })
  tapar(p1, P1.bic)

  const iban = d.iban.replace(/\s+/g, '').toUpperCase()
  for (let i = 0; i < Math.min(iban.length, 24); i++) {
    const ch = iban[i]
    const w = negrita.widthOfTextAtSize(ch, 12)
    p1.drawText(ch, {
      x: P1.iban.x0 + i * P1.iban.paso + (P1.iban.paso - w) / 2,
      y: y(P1.iban.base),
      size: 12,
      font: negrita,
      color: NEGRO,
    })
  }

  // Recurrente marcado, y sin la casilla de «pago único» (decisión del 2026-12-22).
  p1.drawText('X', {
    x: P1.recurrente.x + 1.2,
    y: y(P1.recurrente.base),
    size: 9,
    font: negrita,
    color: NEGRO,
  })
  tapar(p1, P1.pagoUnico)

  // Solo la fecha, sin lugar: se tapa la línea impresa, con su año.
  tapar(p2, P2.lugarYFecha)
  p2.drawText(`Fecha: ${fechaLarga(d.fechaFirmaIso)}`, {
    x: 55.1,
    y: y(P2.lugarYFecha.base),
    size: 10.5,
    font: normal,
    color: GRIS_FONDO,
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
  p2.drawText(limpio(d.nombreTecleado, normal), {
    x: P2.nombreFirma.x,
    y: y(P2.nombreFirma.base),
    size: 9,
    font: normal,
    color: NEGRO,
  })

  doc.getPages().forEach((p, i) =>
    p.drawText(`Mandato ${d.identificadorMandato} · página ${i + 1} de 2`, {
      x: 56,
      y: 18,
      size: 6.5,
      font: normal,
      color: GRIS,
    })
  )

  return doc.save({ useObjectStreams: false })
}
