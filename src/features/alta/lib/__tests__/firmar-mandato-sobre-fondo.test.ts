// @vitest-environment node
import { createHash } from 'node:crypto'

import { PDFDocument } from 'pdf-lib'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MANDATO_DE_EJEMPLO } from '@/features/plantillas-fondo/lib/ejemplo'

/**
 * `firmarMandatoDigital` con el fondo del mandato del centro (punto 9, pieza 2). Decisiones:
 * - `2026-12-22-fondo-sin-subir-se-firma-con-v1-y-v3.md`: sin fondo, la plantilla vigente, como hoy;
 * - `2026-12-22-fondo-del-mandato-que-no-se-lee-no-firma.md`: con fondo y sin poder leerlo, bajarlo o que dé su
 *   sha256, la firma no entra (nada se sube ni se registra), el aviso va a Sentry y la familia ve el error de
 *   guardado de siempre;
 * - `2026-12-22-fondo-el-mandato-v4-esta-en-castellano.md`: el v4 guarda `es`, y la pantalla lo dice antes.
 *
 * La descarga es la de verdad (`bajarFondoDeFirma`, con su sha256); el servicio y la sesión, dobles que apuntan
 * lo que se les pide.
 */
const A4: [number, number] = [595.28, 841.89]
const RUTA = '00000000-0000-0000-0000-0000000000c1/mandato/fondo.pdf'
const sha256 = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')

const estado = vi.hoisted(() => ({
  /** Lo que contesta `fondo_vigente_mandato`. */
  vigente: { data: [] as unknown, error: null as unknown },
  /** Lo que contesta la descarga del bucket. */
  bajado: { data: null as Blob | null, error: null as unknown },
  lecturas: 0,
  bajadas: [] as string[],
  subidas: [] as Uint8Array[],
  registros: [] as Array<{ fn: string; args: Record<string, unknown> }>,
}))
const logger = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() }))

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleClient: () => ({
    rpc: async (fn: string) => {
      if (fn !== 'fondo_vigente_mandato') throw new Error(`rpc inesperada: ${fn}`)
      estado.lecturas += 1
      return estado.vigente
    },
    storage: {
      from: () => ({
        download: async (ruta: string) => {
          estado.bajadas.push(ruta)
          return estado.bajado
        },
        remove: async () => ({ error: null }),
      }),
    },
  }),
}))
vi.mock('@/shared/lib/logger', () => ({ logger }))

const { errorDeFirmaMandato, firmarMandatoDigital, mandatoSeFirmaSobreFondo } =
  await import('../mandato-v3-servidor')
const { textoCanonicoMandatoV3 } = await import('../mandato-sepa')

const sesion = {
  storage: {
    from: () => ({
      upload: async (_ruta: string, pdf: Uint8Array) => {
        estado.subidas.push(pdf)
        return { error: null }
      },
    }),
  },
  rpc: async (fn: string, args: Record<string, unknown>) => {
    estado.registros.push({ fn, args })
    return { data: '00000000-0000-0000-0000-0000000000m1', error: null }
  },
} as never

const CENTRO = '00000000-0000-0000-0000-0000000000c1'
const firma = (idioma: 'es' | 'en' | 'va') =>
  firmarMandatoDigital(sesion, {
    familiaId: '00000000-0000-0000-0000-0000000000f1',
    centroId: CENTRO,
    ninoId: null,
    usuarioId: '00000000-0000-0000-0000-0000000000a1',
    acreedor: {
      nombre: 'Centro Demo',
      cid: 'ES81ZZZB00000000',
      direccion: 'Calle Demo 2, Valencia',
    },
    iban: 'ES7620770024003102575766',
    titular: 'Tutor Demo',
    titularDocumento: 'X1234567L',
    titularDireccion: 'Calle Demo 1, Valencia',
    nombreTecleado: 'Tutor Demo',
    firmaImagen: MANDATO_DE_EJEMPLO.firmaDataUrl,
    idioma,
    ipAddress: null,
    userAgent: null,
    via: 'registrar',
  })

const CLAVES = { noAutorizado: 'na', otroIban: 'oi', guardado: 'gu', subida: 'su' }

async function fondoDeDosPaginas(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.addPage(A4)
  doc.addPage(A4)
  return doc.save()
}

beforeEach(() => {
  estado.vigente = { data: [], error: null }
  estado.bajado = { data: null, error: null }
  estado.lecturas = 0
  estado.bajadas = []
  estado.subidas = []
  estado.registros = []
  logger.error.mockClear()
  logger.warn.mockClear()
})

describe('firmarMandatoDigital sobre el fondo del centro', () => {
  it('sin fondo: la plantilla vigente (1) en el idioma de la página, y no se baja nada', async () => {
    const r = await firma('va')
    // Premisa: se preguntó por el fondo y la base dijo que no hay.
    expect(estado.lecturas).toBe(1)
    expect(r.error).toBeNull()
    expect(estado.bajadas).toEqual([])
    expect(estado.registros).toHaveLength(1)
    expect(estado.registros[0].args.p_plantilla_pdf_version).toBe(1)
    expect(estado.registros[0].args.p_documento_idioma).toBe('va')
  })

  it('con fondo: la plantilla 4 sobre ese fondo, en castellano, y el sello con lo mismo que se guarda', async () => {
    const fondo = await fondoDeDosPaginas()
    estado.vigente = { data: [{ ruta: RUTA, sha256: sha256(fondo) }], error: null }
    estado.bajado = { data: new Blob([fondo as BlobPart]), error: null }
    const r = await firma('va')
    // Premisa: se bajó el fondo que dijo la base.
    expect(estado.bajadas).toEqual([RUTA])
    expect(r.error).toBeNull()
    const a = estado.registros[0].args
    expect(a.p_plantilla_pdf_version).toBe(4)
    expect(a.p_documento_idioma).toBe('es')
    const pdf = estado.subidas[0]
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(2)
    expect(a.p_documento_sha256).toBe(sha256(pdf))
    expect(a.p_texto_hash).toBe(
      sha256(
        textoCanonicoMandatoV3({
          identificadorMandato: a.p_identificador_mandato as string,
          iban: 'ES7620770024003102575766',
          titular: 'Tutor Demo',
          titularDocumento: 'X1234567L',
          titularDireccion: 'Calle Demo 1, Valencia',
          acreedorNombre: 'Centro Demo',
          acreedorCid: 'ES81ZZZB00000000',
          acreedorDireccion: 'Calle Demo 2, Valencia',
          fechaFirmaIso: a.p_fecha_firma as string,
          documentoSha256: sha256(pdf),
          idioma: 'es',
          plantillaPdfVersion: 4,
        })
      )
    )
  })

  it('la lectura del fondo falla: no entra, sin subir ni registrar, aviso a Sentry y el error de guardado', async () => {
    estado.vigente = { data: null, error: { message: 'la base no contesta' } }
    const r = await firma('es')
    // Premisa: se preguntó por el fondo.
    expect(estado.lecturas).toBe(1)
    expect(r.error?.hint).toBe('fondo')
    expect(estado.subidas).toHaveLength(0)
    expect(estado.registros).toHaveLength(0)
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(errorDeFirmaMandato(r.error!, CLAVES)).toEqual({ clave: 'gu', status: 500 })
  })

  it('Storage no devuelve el fondo: no entra, sin subir ni registrar', async () => {
    estado.vigente = { data: [{ ruta: RUTA, sha256: 'a'.repeat(64) }], error: null }
    estado.bajado = { data: null, error: { message: 'Object not found' } }
    const r = await firma('es')
    // Premisa: se intentó bajar el fondo que dijo la base.
    expect(estado.bajadas).toEqual([RUTA])
    expect(r.error?.hint).toBe('fondo')
    expect(estado.subidas).toHaveLength(0)
    expect(estado.registros).toHaveLength(0)
    expect(logger.error).toHaveBeenCalledTimes(1)
  })

  it('el fondo bajado no da su sha256: no entra, sin subir ni registrar', async () => {
    const fondo = await fondoDeDosPaginas()
    estado.vigente = { data: [{ ruta: RUTA, sha256: 'b'.repeat(64) }], error: null }
    estado.bajado = { data: new Blob([fondo as BlobPart]), error: null }
    const r = await firma('es')
    // Premisa: se bajó, y sus bytes no dan el sha256 que dijo la base.
    expect(estado.bajadas).toEqual([RUTA])
    expect(sha256(fondo)).not.toBe('b'.repeat(64))
    expect(r.error?.hint).toBe('fondo')
    expect(estado.subidas).toHaveLength(0)
    expect(estado.registros).toHaveLength(0)
  })
})

describe('mandatoSeFirmaSobreFondo: lo que la pantalla necesita para avisar del castellano', () => {
  it('sin fondo, no; con fondo, sí', async () => {
    expect(await mandatoSeFirmaSobreFondo(CENTRO)).toBe(false)
    estado.vigente = { data: [{ ruta: RUTA, sha256: 'c'.repeat(64) }], error: null }
    expect(await mandatoSeFirmaSobreFondo(CENTRO)).toBe(true)
  })

  it('si no se puede leer, avisa (de más, nunca de menos) y lo deja en el log', async () => {
    estado.vigente = { data: null, error: { message: 'la base no contesta' } }
    expect(await mandatoSeFirmaSobreFondo(CENTRO)).toBe(true)
    expect(estado.lecturas).toBe(1)
    expect(logger.warn).toHaveBeenCalledTimes(1)
  })
})
