// @vitest-environment node
import { createHash } from 'node:crypto'

import { PDFDocument, PDFPage } from 'pdf-lib'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La plantilla 2 de la ficha firmada, la que escribe sobre el fondo del centro (punto 9). Lo mismo que la 1
 * (`v1.test.ts`): con la misma copia y el mismo fondo, siempre los mismos bytes, y esos bytes son el `DORADO`. Si
 * se pone rojo porque alguien tocó `v2.ts` o actualizó pdf-lib, jspdf o la letra: NO se reescribe el número. Se
 * deshace el cambio, o el cambio va a una `v3.ts`.
 *
 * Y cada dato, en su casilla: jspdf se envuelve aquí con una clase que hereda la de verdad y apunta cada `text`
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

const { componerFichaFirmada, FondoAusente } = await import('..')
const { componerFichaFirmadaV1 } = await import('../v1')
const { componerFichaFirmadaV2 } = await import('../v2')
type Copia = import('../tipos').CopiaFichaFirmada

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

const TITULAR = {
  rol_familia: 'titular',
  nombre_completo: 'Tutora Demo Uno',
  email: 'uno@correo.test',
  telefono: '600 000 001',
  fecha_nacimiento: '1990-01-15',
  dni_numero: '00000001R',
  direccion_calle: 'Calle Ejemplo',
  direccion_numero: '1',
  direccion_cp: '46001',
  direccion_ciudad: 'València',
  estudios: 'Universitarios',
  empresa: 'Empresa Uno',
}
const SEGUNDO = {
  rol_familia: 'segundo_tutor',
  nombre_completo: 'Tutor Demo Dos',
  email: 'dos@correo.test',
  telefono: '600 000 002',
  fecha_nacimiento: '1988-07-02',
  dni_numero: '00000000T',
  direccion_calle: 'Calle Otra',
  direccion_numero: '2',
  direccion_cp: '46002',
  direccion_ciudad: 'Paterna',
  estudios: 'FP',
  empresa: 'Empresa Dos',
}

const COPIA: Copia = {
  firmaId: '00000000-0000-4000-8000-00000000f2c0',
  ninoId: '00000000-0000-4000-8000-00000000a2a0',
  firmadoAt: '2026-09-01T08:30:00.000Z',
  metodoFirma: 'digital',
  rolFirmante: 'tutor_legal_principal',
  nombreTecleado: 'Tutora Demo Uno',
  firmaImagen: TRAZO,
  fichaVersion: 1,
  plantillaPdfVersion: 2,
  contenidoSha256: 'd'.repeat(64),
  fondo: { sha256: FONDO_SHA, ruta: '00000000-0000-4000-8000-0000000000c1/ficha/fondo.pdf' },
  ficha: {
    version: 1,
    nino: {
      nombre: 'Niña Demo',
      primer_apellido: 'Pruebas',
      segundo_apellido: 'Ejemplo',
      fecha_nacimiento: '2025-03-14',
      sexo: 'F',
      lugar_nacimiento: 'València',
      nacionalidad: 'Española',
      idioma_principal: 'va',
      dni: null,
      sip: 'SIPDEMO0001',
      direccion_calle: 'Calle Ejemplo',
      direccion_numero: '1',
      direccion_cp: '46001',
      direccion_ciudad: 'València',
      direccion_provincia: 'València',
      estado_civil_familia: 'casados',
      hermanos_total: 2,
      hermanos_lugar: 1,
      observaciones_familia: 'Viene los martes con su abuela.',
      como_nos_conocio: 'recomendacion',
      como_nos_conocio_otro: null,
    },
    // El segundo va PRIMERO en la lista: la columna la da el rol, no el orden.
    tutores: [SEGUNDO, TITULAR],
    pedagogicos: {
      lactancia_estado: 'finalizada',
      control_esfinteres: 'panal_completo',
      siesta_horario_habitual: '13:00-15:00',
      siesta_numero_diario: 1,
      tipo_alimentacion: 'omnivora',
      idiomas_casa: ['es', 'va'],
      tiene_hermanos_en_centro: false,
    },
    servicios: [
      { servicio: 'comedor', respuesta: 'mensual', concepto_id: null },
      { servicio: 'matinera', respuesta: 'no', concepto_id: null },
    ],
    gastos_gestion: [{ forma: 'transferencia', con_justificante: true }],
    imagen: [{ respuesta: 'si', aceptado_en: '2026-09-01T08:20:00.000Z' }],
    medico: {
      alergias_graves: 'Cacahuete',
      alergias_leves: null,
      medicacion_habitual: null,
      notas_emergencia: null,
      medico_familia: 'Dra. Demo',
      telefono_emergencia: '600 000 009',
    },
  },
}

const nino = COPIA.ficha.nino as Record<string, unknown>
const conNino = (cambios: Record<string, unknown>): Copia => ({
  ...COPIA,
  ficha: { ...COPIA.ficha, nino: { ...nino, ...cambios } },
})

// Escrito el 2026-12-22 con pdf-lib 1.17.1 y jspdf del repo, sobre el fondo sintético de arriba, antes de
// ninguna firma con la plantilla 2 en producción (0 en `firmas_ficha` con plantilla distinta de 1).
const DORADO = 'ca676812c86c9df678770cb226ded67db3ecf806cea2d379fbf7e8b0d65cc212'

/** Lo escrito en las páginas del fondo (1 y 2), sin el pie ni las cabeceras «Tutor/a», redondeado. */
const enElImpreso = () =>
  escrito
    .filter(([p, t]) => p <= 2 && !t.startsWith('Ficha firmada el ') && !/^Tutor\/a \d$/.test(t))
    .map(([p, t, x, yy]): Linea => [p, t, r2(x), r2(yy)])
const enElAnexo = () =>
  escrito.filter(([p, t]) => p >= 3 && !t.startsWith('Ficha firmada el ')).map(([, t]) => t)

beforeEach(() => {
  escrito.length = 0
  vi.restoreAllMocks()
})

describe('la plantilla 2 del PDF de la ficha firmada (sobre el fondo del centro)', () => {
  it('compone el documento escrito (el dorado)', async () => {
    const f = await fondo()
    // Premisa: el fondo sintético es el de siempre (si cambia, el dorado no dice nada de la plantilla).
    expect(sha(f)).toBe(FONDO_SHA)
    const pdf = await componerFichaFirmadaV2(COPIA, f)
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-')
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(3)
    expect(sha(pdf)).toBe(DORADO)
  })

  it('dos veces, el mismo documento; también con otro huso', async () => {
    const f = await fondo()
    const tz = process.env.TZ
    const a = sha(await componerFichaFirmadaV2(COPIA, f))
    try {
      process.env.TZ = 'Pacific/Auckland'
      expect(sha(await componerFichaFirmadaV2(COPIA, f))).toBe(a)
    } finally {
      process.env.TZ = tz
    }
    expect(sha(await componerFichaFirmadaV2(COPIA, f))).toBe(a)
  })

  it('control: otra foto da otro documento, y otro fondo también', async () => {
    const f = await fondo()
    const a = sha(await componerFichaFirmadaV2(COPIA, f))
    expect(sha(await componerFichaFirmadaV2(conNino({ sip: 'SIPDEMO0002' }), f))).not.toBe(a)
    const otro = await PDFDocument.load(f, { updateMetadata: false })
    otro.getPage(0).drawText('otro fondo')
    const g = await otro.save({ useObjectStreams: false })
    expect(sha(await componerFichaFirmadaV2(COPIA, g))).not.toBe(a)
  })

  it('cada dato en su casilla del impreso, y nada más: ni nº de matrícula, ni lugar, ni «Curso escolar»', async () => {
    await componerFichaFirmadaV2(COPIA, await fondo())
    // Premisa: el espía apunta (si no apuntara nada, la lista vacía no diría nada).
    expect(escrito.length).toBeGreaterThan(40)
    expect(enElImpreso()).toEqual([
      [1, 'SIPDEMO0001', 383.5, 202],
      [1, 'Pruebas', 65.5, 300.4],
      [1, 'Ejemplo', 223.8, 300.4],
      [1, 'Niña Demo', 382.2, 300.4],
      [1, 'València', 65.5, 346.2],
      [1, '14/03/2025', 223.8, 346.2],
      [1, 'Española', 65.5, 392],
      [1, '2', 223.8, 392],
      [1, '1', 382.2, 392],
      [1, 'Calle Ejemplo, 1', 65.5, 473],
      [1, 'València', 223.8, 473],
      [1, '46001', 382.2, 473],
      [1, '600 000 002 / 600 000 001', 65.5, 518.8],
      [1, 'València', 223.8, 518.8],
      [1, 'Sí', 382.2, 518.8],
      // Tutor/a 1, la titular, en la columna de la izquierda; Tutor/a 2 en la de la derecha.
      [1, 'Tutora Demo Uno', 65.8, 622.9],
      [1, '00000001R', 65.8, 667.7],
      [1, '15/01/1990', 65.8, 712.5],
      [1, 'Calle Ejemplo, 1', 65.8, 757.3],
      [1, '46001 València', 120, 783],
      [2, 'Universitarios', 65.8, 102.7],
      [2, 'Empresa Uno', 65.8, 147.5],
      [2, '600 000 001', 65.8, 192.3],
      [2, 'uno@correo.test', 65.8, 237.1],
      [1, 'Tutor Demo Dos', 303.3, 622.9],
      [1, '00000000T', 303.3, 667.7],
      [1, '02/07/1988', 303.3, 712.5],
      [1, 'Calle Otra, 2', 303.3, 757.3],
      [1, '46002 Paterna', 357.5, 783],
      [2, 'FP', 303.3, 102.7],
      [2, 'Empresa Dos', 303.3, 147.5],
      [2, '600 000 002', 303.3, 192.3],
      [2, 'dos@correo.test', 303.3, 237.1],
      [2, 'Viene los martes con su abuela.', 65.5, 317.5],
      [2, 'Por recomendación', 303, 317.5],
      [2, 'Fecha: 1 de septiembre de 2026', 60.1, 397],
      [2, 'Tutora Demo Uno', 362.1, 503],
    ])
  })

  it('las cabeceras dicen «Tutor/a 1» y «Tutor/a 2», en su celda', async () => {
    await componerFichaFirmadaV2(COPIA, await fondo())
    const cab = escrito.filter(([, t]) => /^Tutor\/a \d$/.test(t))
    expect(cab.map(([p, t, , yy]) => [p, t, r2(yy)])).toEqual([
      [1, 'Tutor/a 1', 581.5],
      [1, 'Tutor/a 2', 581.5],
    ])
    expect(cab[0][2]).toBeGreaterThan(60.8)
    expect(cab[0][2]).toBeLessThan(179.05)
    expect(cab[1][2]).toBeGreaterThan(298.3)
    expect(cab[1][2]).toBeLessThan(416.5)
  })

  it('«Tutor/a 1» es el titular y «Tutor/a 2» el segundo, vengan en el orden que vengan; un tercero va al anexo', async () => {
    const tercero = { ...SEGUNDO, rol_familia: 'otro', nombre_completo: 'Tercera Demo' }
    await componerFichaFirmadaV2(
      { ...COPIA, ficha: { ...COPIA.ficha, tutores: [tercero, SEGUNDO, TITULAR] } },
      await fondo()
    )
    const nombres = enElImpreso().filter(([p, , , yy]) => p === 1 && yy === 622.9)
    expect(nombres).toEqual([
      [1, 'Tutora Demo Uno', 65.8, 622.9],
      [1, 'Tutor Demo Dos', 303.3, 622.9],
    ])
    expect(enElImpreso().some(([, t]) => t === 'Tercera Demo')).toBe(false)
    const anexo = enElAnexo()
    expect(anexo).toContain('Otros tutores')
    expect(anexo).toContain('Tercera Demo')
  })

  it('«Media pensión»: Sí con el comedor todos los meses, No sin comedor; otra respuesta o ninguna, vacía', async () => {
    const casilla = async (servicios: unknown[]) => {
      escrito.length = 0
      await componerFichaFirmadaV2(
        { ...COPIA, ficha: { ...COPIA.ficha, servicios } },
        await fondo()
      )
      return enElImpreso()
        .filter(([p, , x, yy]) => p === 1 && x === 382.2 && yy === 518.8)
        .map(([, t]) => t)
    }
    const comedor = (respuesta: string) => [{ servicio: 'comedor', respuesta, concepto_id: null }]
    expect(await casilla(comedor('mensual'))).toEqual(['Sí'])
    expect(await casilla(comedor('no'))).toEqual(['No'])
    expect(await casilla(comedor('dias_sueltos'))).toEqual([])
    expect(
      await casilla([{ servicio: 'matinera', respuesta: 'mensual', concepto_id: null }])
    ).toEqual([])
  })

  it('la fecha es el día de la firma en Madrid, no en UTC', async () => {
    const fecha = async (firmadoAt: string) => {
      escrito.length = 0
      await componerFichaFirmadaV2({ ...COPIA, firmadoAt }, await fondo())
      return escrito.filter(([, t]) => t.startsWith('Fecha: ')).map(([, t]) => t)
    }
    // Premisa: a media mañana, el día es el mismo en los dos.
    expect(await fecha('2026-09-01T08:30:00.000Z')).toEqual(['Fecha: 1 de septiembre de 2026'])
    // 23:30 UTC del 31 de diciembre son las 00:30 del 1 de enero en Madrid (invierno, +1).
    expect(await fecha('2026-12-31T23:30:00.000Z')).toEqual(['Fecha: 1 de enero de 2027'])
    // 22:30 UTC del 30 de junio son las 00:30 del 1 de julio (verano, +2).
    expect(await fecha('2026-06-30T22:30:00.000Z')).toEqual(['Fecha: 1 de julio de 2026'])
  })

  it('se tapa lo impreso que sobra: el nº de matrícula, las dos cabeceras y la línea del lugar y la fecha', async () => {
    const tapas = vi.spyOn(PDFPage.prototype, 'drawRectangle')
    await componerFichaFirmadaV2(COPIA, await fondo())
    const verde = { type: 'RGB', red: 0.918, green: 0.957, blue: 0.882 }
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
      { x: 66, y: r2(ALTO - 183), ancho: 80, alto: 17, color: verde },
      { x: 60.8, y: r2(ALTO - 588), ancho: 236.5, alto: 22, color: verde },
      { x: 298.3, y: r2(ALTO - 588), ancho: 236.4, alto: 22, color: verde },
      { x: 59.5, y: r2(ALTO - 401.5), ancho: 342, alto: 17, color: blanco },
    ])
    // Las tres primeras en la página 1 y la última en la 2.
    const pagina = tapas.mock.contexts.map((p) => (p as PDFPage).ref.toString())
    expect(new Set(pagina.slice(0, 3)).size).toBe(1)
    expect(pagina[3]).not.toBe(pagina[0])
  })

  it('el anexo lleva lo que el impreso no enseña; lo que no cabe en una casilla va entero allí', async () => {
    const larga = Array.from({ length: 30 }, (_, i) => `palabra${i}`).join(' ')
    await componerFichaFirmadaV2(conNino({ observaciones_familia: larga }), await fondo())
    expect(enElImpreso()).toContainEqual([2, '(sigue en el anexo)', 65.5, 317.5])
    expect(enElImpreso().some(([, t]) => t.includes('palabra0'))).toBe(false)
    const anexo = enElAnexo()
    expect(anexo[0]).toBe('Anexo de la ficha firmada')
    for (const t of ['Lo que no cabe en el impreso', 'Observaciones', 'Cacahuete', 'Dra. Demo'])
      expect(anexo, t).toContain(t)
    expect(anexo.join(' ')).toContain(larga)
  })

  it('cada página lleva el pie con su sello y su número', async () => {
    const pdf = await componerFichaFirmadaV2(COPIA, await fondo())
    const n = (await PDFDocument.load(pdf)).getPageCount()
    const pies = escrito.filter(([, t]) => t.startsWith('Ficha firmada el '))
    expect(pies.map(([p, t]) => [p, t])).toEqual(
      Array.from({ length: n }, (_, i) => [
        i + 1,
        `Ficha firmada el 01/09/2026 08:30 UTC · sello ${'d'.repeat(64)} · página ${i + 1} de ${n}`,
      ])
    )
  })

  it('el registro: la 2 compone sobre el fondo de su firma, y sin fondo no compone; la 1 no lo usa', async () => {
    const f = await fondo()
    expect(sha(await componerFichaFirmada(COPIA, f))).toBe(
      sha(await componerFichaFirmadaV2(COPIA, f))
    )
    await expect(componerFichaFirmada(COPIA, null)).rejects.toBeInstanceOf(FondoAusente)
    const v1 = { ...COPIA, plantillaPdfVersion: 1, fondo: null }
    expect(sha(await componerFichaFirmada(v1, f))).toBe(sha(await componerFichaFirmadaV1(v1)))
  })

  it('un fondo que no tiene 2 páginas, o una ficha de otra versión, no se componen', async () => {
    await expect(componerFichaFirmadaV2(COPIA, await fondo(1))).rejects.toThrow(
      'el fondo de la ficha no tiene 2 páginas'
    )
    await expect(
      componerFichaFirmadaV2({ ...COPIA, fichaVersion: 2 }, await fondo())
    ).rejects.toThrow('la plantilla 2 no sabe componer la ficha 2')
  })
})
