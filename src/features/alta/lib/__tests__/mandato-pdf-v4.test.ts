// @vitest-environment node
import { createHash } from 'node:crypto'

import { PDFDocument, PDFPage } from 'pdf-lib'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La plantilla 4 del PDF del mandato SEPA, la que escribe sobre el fondo del centro (punto 9). Sus bytes entran en
 * el sello del mandato (`documento_sha256`): con los mismos datos y el mismo fondo, siempre el mismo fichero, y ese
 * fichero es el `DORADO`. Si se pone rojo porque alguien tocó `mandato-pdf-v4.ts` o actualizó pdf-lib, jspdf o la
 * letra: NO se reescribe el número. Se deshace el cambio, o el cambio va a una plantilla nueva.
 *
 * Y cada dato, en su raya: jspdf se envuelve aquí con una clase que hereda la de verdad y apunta cada `text`
 * (página, texto, x, y desde arriba) antes de escribirlo; los bytes salen iguales con y sin el envoltorio
 * (medido el 2026-12-22). Lo que se tapa, con un espía de `drawRectangle`.
 *
 * El fondo se genera aquí: los del centro no entran en el repositorio.
 */

type Linea = [pagina: number, texto: string, x: number, y: number]
const escrito = vi.hoisted(() => [] as Linea[])
vi.mock('jspdf', async (original) => {
  const m = await original<typeof import('jspdf')>()
  class Apuntado extends m.jsPDF {
    constructor(...a: ConstructorParameters<typeof m.jsPDF>) {
      super(...a)
      const text = this.text.bind(this)
      this.text = ((t: string, x: number, yy: number, ...resto: never[]) => {
        escrito.push([this.getCurrentPageInfo().pageNumber, t, x, yy])
        return text(t, x, yy, ...resto)
      }) as typeof text
    }
  }
  return { ...m, jsPDF: Apuntado }
})

const { generarMandatoPdfV4 } = await import('../mandato-pdf-v4')
const { FirmaNoDecodifica } = await import('../mandato-pdf')
type Datos = import('../mandato-pdf-v4').DatosMandatoPdfV4

const A4: [number, number] = [595.28, 841.89]
const ALTO = A4[1]
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const r2 = (n: number) => Math.round(n * 100) / 100

/** Un fondo de 2 A4 en blanco, el mismo byte a byte en cada corrida. */
async function fondo(paginas = 2): Promise<Uint8Array> {
  const d = await PDFDocument.create({ updateMetadata: false })
  for (let i = 0; i < paginas; i++) d.addPage(A4)
  return d.save({ useObjectStreams: false })
}
const FONDO_SHA = '0bf6da58a98e9a6179539333d0a8685f1a59268d2b16ccab5e9f7e421a53c987'

// Un PNG de 2×2, como el trazo de una firma.
const TRAZO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mNk+M9Qz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC'

const DATOS: Datos = {
  identificadorMandato: 'NIDO-DEMO-0001-20260901',
  // El IBAN de ejemplo de la documentación SEPA (no es la cuenta de nadie), con espacios: la plantilla los quita.
  iban: 'es91 2100 0418 4502 0005 1332',
  titular: 'Tutora Demo Uno',
  titularDocumento: '00000001R',
  titularDireccion: 'Calle Ejemplo, 1, 46001 València (València)',
  acreedorDireccion: 'Avenida Demo, 1, 46000 València',
  acreedorCid: 'ES00ZZZ00000000X',
  firmaDataUrl: TRAZO,
  fechaFirmaIso: '2026-09-01T08:30:00.000Z',
  nombreTecleado: 'Tutora Demo Uno',
}
const IBAN = 'ES9121000418450200051332'

// Escrito el 2026-12-22 con pdf-lib 1.17.1 y jspdf del repo, sobre el fondo sintético de arriba, antes de ningún
// mandato con la plantilla 4 en producción (0 fondos de mandato subidos).
const DORADO = 'bf1303872d097ca2d03a6a8f4e0d30607c4ec54a23548420f6c646a9c013f0f4'

const esPie = (t: string) => t.startsWith('Mandato ') && t.includes(' · página ')
const esCasillaIban = ([p, t, , yy]: Linea) => p === 1 && t.length === 1 && r2(yy) === 709

beforeEach(() => {
  escrito.length = 0
  vi.restoreAllMocks()
})

describe('la plantilla 4 del PDF del mandato SEPA (sobre el fondo del centro)', () => {
  it('compone el documento escrito (el dorado)', async () => {
    const f = await fondo()
    // Premisa: el fondo sintético es el de siempre (si cambia, el dorado no dice nada de la plantilla).
    expect(sha(f)).toBe(FONDO_SHA)
    const pdf = await generarMandatoPdfV4(DATOS, f)
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-')
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(2)
    expect(sha(pdf)).toBe(DORADO)
  })

  it('dos veces, el mismo documento; también con otro huso', async () => {
    const f = await fondo()
    const tz = process.env.TZ
    const a = sha(await generarMandatoPdfV4(DATOS, f))
    try {
      process.env.TZ = 'Pacific/Auckland'
      expect(sha(await generarMandatoPdfV4(DATOS, f))).toBe(a)
    } finally {
      process.env.TZ = tz
    }
    expect(sha(await generarMandatoPdfV4(DATOS, f))).toBe(a)
  })

  it('control: otro dato da otro documento, y otro fondo también', async () => {
    const f = await fondo()
    const a = sha(await generarMandatoPdfV4(DATOS, f))
    expect(sha(await generarMandatoPdfV4({ ...DATOS, titular: 'Tutor Demo Dos' }, f))).not.toBe(a)
    const otro = await PDFDocument.load(f, { updateMetadata: false })
    otro.getPage(1).drawText('otro fondo')
    const g = await otro.save({ useObjectStreams: false })
    expect(sha(await generarMandatoPdfV4(DATOS, g))).not.toBe(a)
  })

  it('cada dato en su raya, y nada más: ni BIC, ni el alumno, ni CP-Población, ni el lugar', async () => {
    await generarMandatoPdfV4(DATOS, await fondo())
    // Premisa: el espía apunta (si no apuntara nada, la lista vacía no diría nada).
    expect(escrito.length).toBeGreaterThan(30)
    expect(
      escrito
        .filter((l) => !esPie(l[1]) && !esCasillaIban(l))
        .map(([p, t, x, yy]): Linea => [p, t, r2(x), r2(yy)])
    ).toEqual([
      [1, 'NIDO-DEMO-0001-20260901', 366, 184],
      [1, 'ES00ZZZ00000000X', 194, 249.5],
      [1, 'Avenida Demo, 1, 46000 València', 104, 272.5],
      [1, 'Tutora Demo Uno', 193, 453],
      [1, '00000001R', 148, 475.8],
      [1, 'Calle Ejemplo, 1, 46001 València (València)', 104, 498.5],
      [1, 'Número de cuenta - IBAN', 55.1, 642.7],
      // Recurrente, marcado.
      [1, 'X', 56.8, 777.4],
      [2, 'Fecha: 1 de septiembre de 2026', 55.1, 55],
      [2, 'Tutora Demo Uno', 388.8, 153.5],
    ])
  })

  it('el IBAN, sin espacios y en mayúsculas, una letra en cada uno de los 24 recuadros', async () => {
    await generarMandatoPdfV4(DATOS, await fondo())
    const casillas = escrito.filter(esCasillaIban)
    expect(casillas.map(([, t]) => t).join('')).toBe(IBAN)
    casillas.forEach(([, , x], i) => {
      expect(x, `recuadro ${i + 1}`).toBeGreaterThan(55.3 + i * 18.975)
      expect(x, `recuadro ${i + 1}`).toBeLessThan(55.3 + (i + 1) * 18.975)
    })
  })

  it('sin la dirección del centro, su raya se queda vacía', async () => {
    await generarMandatoPdfV4({ ...DATOS, acreedorDireccion: '' }, await fondo())
    // Premisa: el resto sí se escribió.
    expect(escrito.some(([, t]) => t === 'ES00ZZZ00000000X')).toBe(true)
    expect(escrito.some(([, , x, yy]) => r2(x) === 104 && r2(yy) === 272.5)).toBe(false)
  })

  it('la fecha es el día de la firma en Madrid, no en UTC', async () => {
    const fecha = async (fechaFirmaIso: string) => {
      escrito.length = 0
      await generarMandatoPdfV4({ ...DATOS, fechaFirmaIso }, await fondo())
      return escrito.filter(([, t]) => t.startsWith('Fecha: ')).map(([, t]) => t)
    }
    // Premisa: a media mañana, el día es el mismo en los dos.
    expect(await fecha('2026-09-01T08:30:00.000Z')).toEqual(['Fecha: 1 de septiembre de 2026'])
    expect(await fecha('2026-12-31T23:30:00.000Z')).toEqual(['Fecha: 1 de enero de 2027'])
    expect(await fecha('2026-06-30T22:30:00.000Z')).toEqual(['Fecha: 1 de julio de 2026'])
  })

  it('se tapa lo impreso que sobra: el alumno, el BIC del rótulo, el BIC, el pago único y el lugar', async () => {
    const tapas = vi.spyOn(PDFPage.prototype, 'drawRectangle')
    await generarMandatoPdfV4(DATOS, await fondo())
    const blanco = { type: 'RGB', red: 1, green: 1, blue: 1 }
    expect(
      tapas.mock.calls.map(([o]) => ({
        x: r2(o!.x!),
        y: r2(o!.y!),
        ancho: r2(o!.width!),
        alto: r2(o!.height!),
        color: o!.color,
      }))
    ).toEqual([
      { x: 54, y: r2(ALTO - 622), ancho: 400, alto: 62, color: blanco },
      { x: 54, y: r2(ALTO - 646.5), ancho: 180, alto: 16, color: blanco },
      { x: 54, y: r2(ALTO - 667.5), ancho: 160, alto: 15.5, color: blanco },
      { x: 156.5, y: r2(ALTO - 781.5), ancho: 64, alto: 15, color: blanco },
      { x: 54, y: r2(ALTO - 59.5), ancho: 300, alto: 16, color: blanco },
    ])
    // Las cuatro primeras en la página 1 y la última en la 2.
    const pagina = tapas.mock.contexts.map((p) => (p as PDFPage).ref.toString())
    expect(new Set(pagina.slice(0, 4)).size).toBe(1)
    expect(pagina[4]).not.toBe(pagina[0])
  })

  it('cada página lleva el pie con el mandato y su número', async () => {
    await generarMandatoPdfV4(DATOS, await fondo())
    expect(escrito.filter(([, t]) => esPie(t)).map(([p, t, x, yy]) => [p, t, x, r2(yy)])).toEqual([
      [1, 'Mandato NIDO-DEMO-0001-20260901 · página 1 de 2', 56, r2(ALTO - 18)],
      [2, 'Mandato NIDO-DEMO-0001-20260901 · página 2 de 2', 56, r2(ALTO - 18)],
    ])
  })

  it('un trazo que no se puede pintar es FirmaNoDecodifica; un fondo sin 2 páginas no se compone', async () => {
    await expect(
      generarMandatoPdfV4({ ...DATOS, firmaDataUrl: 'data:image/png;base64,AAAA' }, await fondo())
    ).rejects.toBeInstanceOf(FirmaNoDecodifica)
    await expect(generarMandatoPdfV4(DATOS, await fondo(1))).rejects.toThrow(
      'el fondo del mandato no tiene 2 páginas'
    )
  })
})
