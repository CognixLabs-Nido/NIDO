// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { PDFDocument, degrees } from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import {
  FONDOS_ESPERADOS,
  comprobarFondo,
  mensajeDeRechazo,
  mm,
  type ComprobacionFondo,
} from '../comprobar'

/**
 * El fondo de la ficha y del mandato (punto 9): se acepta solo con las páginas y las medidas de su plantilla, y
 * el rechazo dice lo que se esperaba y lo que llegó (decisión del 2026-12-22). Los PDF se generan aquí: los del
 * centro no entran en el repositorio.
 */

const A4: [number, number] = [595.28, 841.89]
const LETTER: [number, number] = [612, 792]

async function pdf(paginas: [number, number][], rotar?: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const tam of paginas) {
    const p = doc.addPage(tam)
    if (rotar) p.setRotation(degrees(rotar))
  }
  return doc.save()
}

const ficha = FONDOS_ESPERADOS.ficha
const rechazo = (r: ComprobacionFondo) => {
  if (r.ok) throw new Error('se esperaba un rechazo')
  return r
}

describe('comprobarFondo', () => {
  it('premisa: la ficha y el mandato esperan A4 vertical de 2 páginas, para sus versiones 2 y 4', () => {
    expect(FONDOS_ESPERADOS).toEqual({
      ficha: { plantillaVersion: 2, paginas: 2, anchoPt: 595.28, altoPt: 841.89 },
      mandato: { plantillaVersion: 4, paginas: 2, anchoPt: 595.28, altoPt: 841.89 },
    })
    expect([mm(595.28), mm(841.89)]).toEqual([210, 297])
  })

  it('un A4 vertical de 2 páginas vale, y dice cuántas tiene', async () => {
    expect(await comprobarFondo(await pdf([A4, A4]), ficha)).toEqual({ ok: true, paginas: 2 })
  })

  it('el A4 que escribe Word (595,3 × 841,9) vale: la tolerancia es de 1 punto', async () => {
    expect((await comprobarFondo(await pdf([[595.3, 841.9], A4]), ficha)).ok).toBe(true)
  })

  it('con otras páginas, dice cuántas esperaba y cuántas llegaron', async () => {
    expect(await comprobarFondo(await pdf([A4]), ficha)).toEqual({
      ok: false,
      motivo: 'paginas',
      esperadas: 2,
      recibidas: 1,
    })
    expect(await comprobarFondo(await pdf([A4, A4, A4]), ficha)).toEqual({
      ok: false,
      motivo: 'paginas',
      esperadas: 2,
      recibidas: 3,
    })
  })

  it('con otras medidas, dice la página, lo esperado y lo recibido, en mm', async () => {
    expect(await comprobarFondo(await pdf([A4, LETTER]), ficha)).toEqual({
      ok: false,
      motivo: 'medidas',
      pagina: 2,
      esperado: { ancho: 210, alto: 297 },
      recibido: { ancho: 216, alto: 279 },
    })
  })

  it('una página A4 apaisada no es un A4 vertical; la girada que queda vertical, sí', async () => {
    expect(rechazo(await comprobarFondo(await pdf([[A4[1], A4[0]], A4]), ficha))).toMatchObject({
      motivo: 'medidas',
      pagina: 1,
      recibido: { ancho: 297, alto: 210 },
    })
    expect(
      (
        await comprobarFondo(
          await pdf(
            [
              [A4[1], A4[0]],
              [A4[1], A4[0]],
            ],
            90
          ),
          ficha
        )
      ).ok
    ).toBe(true)
  })

  it('lo que no empieza por %PDF- no es un PDF, y un %PDF- que no se abre se dice aparte', async () => {
    expect(await comprobarFondo(new TextEncoder().encode('hola'), ficha)).toEqual({
      ok: false,
      motivo: 'no_pdf',
    })
    expect(await comprobarFondo(new TextEncoder().encode('%PDF-1.7\nbasura'), ficha)).toEqual({
      ok: false,
      motivo: 'no_se_lee',
    })
  })
})

describe('mensajeDeRechazo', () => {
  it('cada rechazo da su clave y sus valores', () => {
    expect(mensajeDeRechazo({ ok: false, motivo: 'no_pdf' })).toEqual({
      error: 'plantillas_fondo.errors.no_pdf',
    })
    expect(mensajeDeRechazo({ ok: false, motivo: 'paginas', esperadas: 2, recibidas: 3 })).toEqual({
      error: 'plantillas_fondo.errors.paginas',
      params: { esperadas: 2, recibidas: 3 },
    })
    expect(
      mensajeDeRechazo({
        ok: false,
        motivo: 'medidas',
        pagina: 2,
        esperado: { ancho: 210, alto: 297 },
        recibido: { ancho: 216, alto: 279 },
      })
    ).toEqual({
      error: 'plantillas_fondo.errors.medidas',
      params: {
        pagina: 2,
        ancho_esperado: 210,
        alto_esperado: 297,
        ancho_recibido: 216,
        alto_recibido: 279,
      },
    })
  })

  it('los mensajes existen en los tres idiomas y llevan lo esperado y lo recibido', () => {
    const raiz = path.resolve(__dirname, '../../../../..')
    for (const loc of ['es', 'en', 'va']) {
      const m = JSON.parse(readFileSync(path.join(raiz, `messages/${loc}.json`), 'utf8')) as {
        plantillas_fondo: { errors: Record<string, string> }
      }
      const e = m.plantillas_fondo.errors
      expect(e.paginas, loc).toMatch(/\{esperadas\}[\s\S]*\{recibidas\}/)
      for (const v of [
        'pagina',
        'ancho_esperado',
        'alto_esperado',
        'ancho_recibido',
        'alto_recibido',
      ])
        expect(e.medidas, `${loc} ${v}`).toContain(`{${v}}`)
      expect(e.no_pdf, loc).toBeTruthy()
      expect(e.no_se_lee, loc).toBeTruthy()
    }
  })
})
