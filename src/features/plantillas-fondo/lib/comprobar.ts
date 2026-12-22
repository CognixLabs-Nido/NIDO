import { PDFDocument } from 'pdf-lib'

/**
 * El fondo de las plantillas (punto 9, decisiones `2026-12-22-fondo-*.md`): el PDF fijo del centro sobre el que
 * se componen la ficha v2 y el mandato v4. El código escribe en coordenadas fijas, así que un fondo vale solo si
 * tiene las páginas y las medidas de la plantilla para la que se sube.
 *
 * Lo esperado sale de los dos .docx del centro (medido el 2026-12-22 en `word/document.xml` y
 * `docProps/app.xml`): A4 (`w:pgSz` 11906 × 16838 twips = 595,3 × 841,9 pt) y 2 páginas cada uno. Si al
 * pasarlos a PDF salen otras, se cambia aquí con las coordenadas, no se acepta el fondo.
 */
export type TipoFondo = 'ficha' | 'mandato'
export const TIPOS_FONDO: readonly TipoFondo[] = ['ficha', 'mandato']

export interface FondoEsperado {
  /** La versión de plantilla que se compone sobre este fondo (el CHECK `plantillas_fondo_version`). */
  plantillaVersion: number
  paginas: number
  /** En puntos PDF (1/72 de pulgada). */
  anchoPt: number
  altoPt: number
}

const A4 = { anchoPt: 595.28, altoPt: 841.89 }

export const FONDOS_ESPERADOS: Readonly<Record<TipoFondo, FondoEsperado>> = {
  ficha: { plantillaVersion: 2, paginas: 2, ...A4 },
  mandato: { plantillaVersion: 4, paginas: 2, ...A4 },
}

/** Lo que se tolera de diferencia en cada medida: Word escribe 595,3 donde A4 es 595,28. */
export const TOLERANCIA_PT = 1

/** Milímetros enteros, para decírselo a la admin. */
export const mm = (pt: number): number => Math.round((pt * 25.4) / 72)

export type ComprobacionFondo =
  | { ok: true; paginas: number }
  | { ok: false; motivo: 'no_pdf' }
  | { ok: false; motivo: 'no_se_lee' }
  | { ok: false; motivo: 'paginas'; esperadas: number; recibidas: number }
  | {
      ok: false
      motivo: 'medidas'
      pagina: number
      esperado: { ancho: number; alto: number }
      recibido: { ancho: number; alto: number }
    }

/** Un PDF empieza por `%PDF-`: el tipo que dice el navegador no basta. */
export function empiezaComoPdf(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-'
}

/**
 * Comprueba un fondo contra lo que espera su plantilla. Lo que devuelve un rechazo lleva lo esperado y lo
 * recibido (decisión del 2026-12-22: «tiene que decirle qué esperaba y qué subió, no "formato no válido"»).
 * Las medidas se comparan sin mirar la orientación de la página: una página apaisada no es un A4 vertical.
 */
export async function comprobarFondo(
  bytes: Uint8Array,
  esperado: FondoEsperado
): Promise<ComprobacionFondo> {
  if (!empiezaComoPdf(bytes)) return { ok: false, motivo: 'no_pdf' }
  // pdf-lib lee el árbol de páginas al pedirlas, no al abrir: un `%PDF-` roto abre bien y revienta al contar
  // (medido en `comprobar.test.ts`). Por eso las medidas se leen también dentro del `try`.
  let medidas: { ancho: number; alto: number }[]
  try {
    // Sin `ignoreEncryption`: un PDF con contraseña no se puede componer encima, y se dice.
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    medidas = doc.getPages().map((p) => {
      const { width, height } = p.getSize()
      const rota = Math.abs(p.getRotation().angle % 180) === 90
      return rota ? { ancho: height, alto: width } : { ancho: width, alto: height }
    })
  } catch {
    return { ok: false, motivo: 'no_se_lee' }
  }
  const paginas = medidas.length
  if (paginas !== esperado.paginas)
    return { ok: false, motivo: 'paginas', esperadas: esperado.paginas, recibidas: paginas }
  for (let i = 0; i < medidas.length; i++) {
    const { ancho, alto } = medidas[i]!
    if (
      Math.abs(ancho - esperado.anchoPt) > TOLERANCIA_PT ||
      Math.abs(alto - esperado.altoPt) > TOLERANCIA_PT
    )
      return {
        ok: false,
        motivo: 'medidas',
        pagina: i + 1,
        esperado: { ancho: mm(esperado.anchoPt), alto: mm(esperado.altoPt) },
        recibido: { ancho: mm(ancho), alto: mm(alto) },
      }
  }
  return { ok: true, paginas }
}

/** La clave del mensaje y sus valores, para la admin. */
export function mensajeDeRechazo(r: Exclude<ComprobacionFondo, { ok: true }>): {
  error: string
  params?: Record<string, number>
} {
  const E = 'plantillas_fondo.errors'
  switch (r.motivo) {
    case 'no_pdf':
      return { error: `${E}.no_pdf` }
    case 'no_se_lee':
      return { error: `${E}.no_se_lee` }
    case 'paginas':
      return { error: `${E}.paginas`, params: { esperadas: r.esperadas, recibidas: r.recibidas } }
    case 'medidas':
      return {
        error: `${E}.medidas`,
        params: {
          pagina: r.pagina,
          ancho_esperado: r.esperado.ancho,
          alto_esperado: r.esperado.alto,
          ancho_recibido: r.recibido.ancho,
          alto_recibido: r.recibido.alto,
        },
      }
  }
}
