// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { PDFDocument } from 'pdf-lib'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

const responsable = vi.fn<() => Promise<string | null>>()
vi.mock('@/features/centros/contexto/roles-del-usuario', () => ({
  usuarioResponsableEn: () => responsable(),
}))

const { componerVistaPrevia } = await import('../vista-previa')

/**
 * La vista previa de un fondo (decisión `2026-12-22-fondo-se-tapa-y-la-admin-ve-la-vista-previa.md`): compone la
 * plantilla de verdad sobre el fichero con datos inventados, con las puertas de la subida, y no guarda nada. Los
 * fondos se generan aquí: los del centro no entran en el repositorio.
 */

const A4: [number, number] = [595.28, 841.89]
const CENTRO = '00000000-0000-4000-8000-0000000000c1'

async function fondo(paginas: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < paginas; i++) doc.addPage(A4)
  return doc.save()
}

/** Una sesión que no se puede usar: la vista previa no lee ni escribe nada en la base ni en Storage. */
const usada = vi.fn()
const sesion = new Proxy(
  {},
  {
    get: (_, k) => {
      usada(String(k))
      throw new Error(`la vista previa no debía usar la sesión (${String(k)})`)
    },
  }
) as SupabaseClient<Database>

const paginasDe = async (pdf: Uint8Array) => (await PDFDocument.load(pdf)).getPageCount()

beforeEach(() => {
  responsable.mockReset()
  usada.mockReset()
})

describe('componerVistaPrevia', () => {
  it('quien no es la admin del centro no ve nada', async () => {
    responsable.mockResolvedValue(null)
    const r = await componerVistaPrevia(sesion, {
      centroId: CENTRO,
      tipo: 'ficha',
      bytes: await fondo(2),
    })
    expect(responsable).toHaveBeenCalledTimes(1)
    expect(r).toEqual({ ok: false, error: 'plantillas_fondo.errors.no_autorizado' })
    expect(usada).not.toHaveBeenCalled()
  })

  it('la ficha sale compuesta sobre el fondo, con su anexo detrás', async () => {
    responsable.mockResolvedValue('admin')
    const r = await componerVistaPrevia(sesion, {
      centroId: CENTRO,
      tipo: 'ficha',
      bytes: await fondo(2),
    })
    if (!r.ok) throw new Error(`se esperaba la vista previa: ${r.error}`)
    expect(Buffer.from(r.pdf.subarray(0, 5)).toString('latin1')).toBe('%PDF-')
    expect(await paginasDe(r.pdf)).toBe(3)
    expect(usada).not.toHaveBeenCalled()
  })

  it('el mandato sale compuesto sobre el fondo, en sus 2 páginas', async () => {
    responsable.mockResolvedValue('admin')
    const r = await componerVistaPrevia(sesion, {
      centroId: CENTRO,
      tipo: 'mandato',
      bytes: await fondo(2),
    })
    if (!r.ok) throw new Error(`se esperaba la vista previa: ${r.error}`)
    expect(await paginasDe(r.pdf)).toBe(2)
    expect(usada).not.toHaveBeenCalled()
  })

  it('un fondo que no es el de la plantilla se rechaza como en la subida, sin componer', async () => {
    responsable.mockResolvedValue('admin')
    const r = await componerVistaPrevia(sesion, {
      centroId: CENTRO,
      tipo: 'mandato',
      bytes: await fondo(1),
    })
    expect(r).toEqual({
      ok: false,
      error: 'plantillas_fondo.errors.paginas',
      params: { esperadas: 2, recibidas: 1 },
    })
  })
})
