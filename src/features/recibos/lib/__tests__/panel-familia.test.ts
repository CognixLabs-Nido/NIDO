import { describe, expect, it } from 'vitest'

import {
  construirPanelFamilia,
  esConfirmado,
  type FamiliaPanelInput,
  type LineaPanelInput,
  type ReciboPanelInput,
} from '../panel-familia'

// Fixtures reutilizables.
const familias: FamiliaPanelInput[] = [
  {
    familiaId: 'fam-garcia',
    etiqueta: 'García Ruiz',
    tutores: ['Ana García', 'Luis Ruiz'],
    hijos: [
      { ninoId: 'nino-lucia', nombre: 'Lucía' },
      { ninoId: 'nino-mateo', nombre: 'Mateo' },
    ],
  },
  {
    familiaId: 'fam-perez',
    etiqueta: 'Pérez',
    tutores: ['Marta Pérez'],
    hijos: [{ ninoId: 'nino-sofia', nombre: 'Sofía' }],
  },
]

describe('construirPanelFamilia', () => {
  it('agrupa 1 recibo por familia con cargos, descuentos y total congelado', () => {
    const recibos: ReciboPanelInput[] = [
      {
        id: 'rec-garcia',
        familiaId: 'fam-garcia',
        estado: 'borrador',
        metodo: 'sepa',
        totalCentimos: 38000,
        enRemesa: false,
      },
    ]
    const lineas: LineaPanelInput[] = [
      linea('l1', 'rec-garcia', 'nino-lucia', 'Cuota mensual', 20000),
      linea('l2', 'rec-garcia', 'nino-mateo', 'Cuota mensual', 20000),
      linea('l3', 'rec-garcia', null, 'Descuento hermanos', -2000),
    ]

    const { filas, indicadores } = construirPanelFamilia(familias, recibos, lineas)

    const garcia = filas.find((f) => f.familiaId === 'fam-garcia')!
    expect(garcia.recibo).not.toBeNull()
    expect(garcia.recibo!.cargosCentimos).toBe(40000) // 20000 + 20000
    expect(garcia.recibo!.descuentosCentimos).toBe(-2000) // solo la negativa
    expect(garcia.recibo!.totalCentimos).toBe(38000) // congelado del recibo, no recomputado
    expect(indicadores.numRecibos).toBe(1)
    expect(indicadores.totalCentimos).toBe(38000)
  })

  it('R-5: propaga enRemesa a la fila (es lo que decide si se ofrece "Modificar")', () => {
    const recibos: ReciboPanelInput[] = [
      {
        id: 'rec-garcia',
        familiaId: 'fam-garcia',
        estado: 'pendiente_procesar',
        metodo: 'sepa',
        totalCentimos: 38000,
        enRemesa: true,
      },
      {
        id: 'rec-perez',
        familiaId: 'fam-perez',
        estado: 'pendiente_procesar',
        metodo: 'sepa',
        totalCentimos: 12000,
        enRemesa: false,
      },
    ]
    const lineas: LineaPanelInput[] = [
      linea('l1', 'rec-garcia', 'nino-lucia', 'Cuota mensual', 38000),
      linea('l2', 'rec-perez', null, 'Cuota mensual', 12000),
    ]

    const { filas } = construirPanelFamilia(familias, recibos, lineas)

    expect(filas.find((f) => f.familiaId === 'fam-garcia')!.recibo!.enRemesa).toBe(true)
    expect(filas.find((f) => f.familiaId === 'fam-perez')!.recibo!.enRemesa).toBe(false)
  })

  it('resuelve el nombre del hijo en líneas de hijo y deja null en líneas familiares', () => {
    const recibos: ReciboPanelInput[] = [
      {
        id: 'rec-garcia',
        familiaId: 'fam-garcia',
        estado: 'borrador',
        metodo: 'sepa',
        totalCentimos: 18000,
        enRemesa: false,
      },
    ]
    const lineas: LineaPanelInput[] = [
      linea('l1', 'rec-garcia', 'nino-lucia', 'Cuota mensual', 20000),
      linea('l2', 'rec-garcia', null, 'Descuento hermanos', -2000),
    ]

    const { filas } = construirPanelFamilia(familias, recibos, lineas)
    const lineasGarcia = filas.find((f) => f.familiaId === 'fam-garcia')!.recibo!.lineas

    const deHijo = lineasGarcia.find((l) => l.id === 'l1')!
    expect(deHijo.ninoId).toBe('nino-lucia')
    expect(deHijo.ninoNombre).toBe('Lucía')

    const familiar = lineasGarcia.find((l) => l.id === 'l2')!
    expect(familiar.ninoId).toBeNull()
    expect(familiar.ninoNombre).toBeNull()
  })

  it('PR-14 y PR-1c: la línea de una devolución arrastrada y la del saldo a favor de un cheque llegan marcadas; las demás no', () => {
    const recibos: ReciboPanelInput[] = [
      {
        id: 'rec-garcia',
        familiaId: 'fam-garcia',
        estado: 'borrador',
        metodo: 'sepa',
        totalCentimos: 23000,
        enRemesa: false,
      },
    ]
    const lineas: LineaPanelInput[] = [
      linea('l1', 'rec-garcia', 'nino-lucia', 'Cuota mensual', 20000),
      {
        ...linea('l2', 'rec-garcia', null, 'Recibo devuelto de octubre de 2026', 3000, 'manual'),
        esArrastre: true,
      },
      // PR-1c: el saldo a favor del sobrante de un cheque.
      {
        ...linea('l3', 'rec-garcia', null, 'Saldo a favor del cheque', -1500, 'manual'),
        esSobrante: true,
      },
    ]
    const porId = new Map(
      construirPanelFamilia(familias, recibos, lineas)
        .filas.find((f) => f.familiaId === 'fam-garcia')!
        .recibo!.lineas.map((l) => [l.id, l])
    )
    expect(porId.get('l2')).toMatchObject({
      esArrastre: true,
      origen: 'manual',
      importeCentimos: 3000,
    })
    expect(porId.get('l1')?.esArrastre).toBe(false)
    expect(porId.get('l3')).toMatchObject({
      esSobrante: true,
      esArrastre: false,
      importeCentimos: -1500,
    })
    expect(porId.get('l1')?.esSobrante).toBe(false)
    expect(porId.get('l2')?.esSobrante).toBe(false)
  })

  it('ordena líneas: hijos (por nombre) antes que familiares; positivas antes que negativas', () => {
    const recibos: ReciboPanelInput[] = [
      {
        id: 'rec-garcia',
        familiaId: 'fam-garcia',
        estado: 'borrador',
        metodo: 'sepa',
        totalCentimos: 0,
        enRemesa: false,
      },
    ]
    const lineas: LineaPanelInput[] = [
      linea('fam', 'rec-garcia', null, 'Saldo mes anterior', -1000),
      linea('mateo', 'rec-garcia', 'nino-mateo', 'Cuota', 20000),
      linea('lucia-beca', 'rec-garcia', 'nino-lucia', 'Beca', -5000),
      linea('lucia-cuota', 'rec-garcia', 'nino-lucia', 'Cuota', 20000),
    ]

    const orden = construirPanelFamilia(familias, recibos, lineas)
      .filas.find((f) => f.familiaId === 'fam-garcia')!
      .recibo!.lineas.map((l) => l.id)

    // Lucía (cuota+ luego beca−), Mateo, y por último la familiar.
    expect(orden).toEqual(['lucia-cuota', 'lucia-beca', 'mateo', 'fam'])
  })

  it('familia activa sin recibo → fila con recibo null y cuenta en familiasSinRecibo', () => {
    const recibos: ReciboPanelInput[] = [
      {
        id: 'rec-garcia',
        familiaId: 'fam-garcia',
        estado: 'borrador',
        metodo: 'sepa',
        totalCentimos: 40000,
        enRemesa: false,
      },
    ]
    const lineas: LineaPanelInput[] = [linea('l1', 'rec-garcia', 'nino-lucia', 'Cuota', 40000)]

    const { filas, indicadores } = construirPanelFamilia(familias, recibos, lineas)

    const perez = filas.find((f) => f.familiaId === 'fam-perez')!
    expect(perez.recibo).toBeNull()
    expect(indicadores.familiasSinRecibo).toBe(1)
    expect(indicadores.numRecibos).toBe(1)
  })

  it('cuenta confirmados/pendientes por estado (borrador = pendiente)', () => {
    const recibos: ReciboPanelInput[] = [
      {
        id: 'rec-garcia',
        familiaId: 'fam-garcia',
        estado: 'borrador',
        metodo: 'sepa',
        totalCentimos: 100,
        enRemesa: false,
      },
      {
        id: 'rec-perez',
        familiaId: 'fam-perez',
        estado: 'pendiente_procesar',
        metodo: 'efectivo',
        totalCentimos: 200,
        enRemesa: false,
      },
    ]
    const lineas: LineaPanelInput[] = [
      linea('l1', 'rec-garcia', 'nino-lucia', 'Cuota', 100),
      linea('l2', 'rec-perez', 'nino-sofia', 'Cuota', 200),
    ]

    const { indicadores } = construirPanelFamilia(familias, recibos, lineas)
    expect(indicadores.confirmados).toBe(1) // pendiente_procesar
    expect(indicadores.pendientes).toBe(1) // borrador
    expect(indicadores.totalCentimos).toBe(300)
  })

  it('filas ordenadas por etiqueta de familia (es-ES)', () => {
    const orden = construirPanelFamilia(familias, [], []).filas.map((f) => f.etiqueta)
    expect(orden).toEqual(['García Ruiz', 'Pérez'])
  })

  it('esConfirmado: solo borrador es editable', () => {
    expect(esConfirmado('borrador')).toBe(false)
    expect(esConfirmado('pendiente_procesar')).toBe(true)
    expect(esConfirmado('enviado_banco')).toBe(true)
    expect(esConfirmado('cobrado_manual')).toBe(true)
  })
})

describe('construirPanelFamilia · el nombre de la línea (decisión del 2026-12-01)', () => {
  // La familia que el niño dejó en este centro al irse a otro: ya no tiene hijos activos aquí, y su recibo del mes
  // lleva la línea del niño con su nombre congelado. La familia que sigue, con el suyo de la ficha.
  const conSalida: FamiliaPanelInput[] = [
    { familiaId: 'fam-salio', etiqueta: 'Salió', tutores: ['Rosa Salió'], hijos: [] },
    ...familias,
  ]
  const recibos: ReciboPanelInput[] = [
    {
      id: 'rec-salio',
      familiaId: 'fam-salio',
      estado: 'borrador',
      metodo: 'sepa',
      totalCentimos: 10000,
      enRemesa: false,
    },
    {
      id: 'rec-perez',
      familiaId: 'fam-perez',
      estado: 'borrador',
      metodo: 'sepa',
      totalCentimos: 10000,
      enRemesa: false,
    },
  ]

  it('premisa: la familia sin hijos activos sale con su recibo', () => {
    const { filas } = construirPanelFamilia(conSalida, recibos, [])
    expect(filas.find((f) => f.familiaId === 'fam-salio')?.recibo?.id).toBe('rec-salio')
  })

  it('la línea del niño que se fue enseña su nombre congelado, no un hueco', () => {
    const lineas = [
      {
        ...linea('l1', 'rec-salio', 'nino-salio', 'Cuota', 10000),
        ninoNombre: 'Pablo Salió Gómez',
      },
    ]
    const { filas } = construirPanelFamilia(conSalida, recibos, lineas)
    const l = filas.find((f) => f.familiaId === 'fam-salio')!.recibo!.lineas[0]!
    expect(l.ninoNombre).toBe('Pablo Salió Gómez')
  })

  it('el congelado manda sobre la ficha; sin congelado, la línea normal sigue con el nombre de la ficha', () => {
    const lineas = [
      { ...linea('l1', 'rec-perez', 'nino-sofia', 'Cuota', 10000), ninoNombre: 'Sofía al salir' },
      linea('l2', 'rec-perez', 'nino-sofia', 'Comedor', 500),
    ]
    const { filas } = construirPanelFamilia(conSalida, recibos, lineas)
    const nombres = filas
      .find((f) => f.familiaId === 'fam-perez')!
      .recibo!.lineas.map((x) => `${x.id}:${x.ninoNombre}`)
    expect(nombres.sort()).toEqual(['l1:Sofía al salir', 'l2:Sofía'])
  })
})

function linea(
  id: string,
  reciboId: string,
  ninoId: string | null,
  descripcion: string,
  importeCentimos: number,
  origen: LineaPanelInput['origen'] = 'automatico'
): LineaPanelInput {
  return {
    id,
    reciboId,
    ninoId,
    conceptoId: null,
    descripcion,
    cantidad: 1,
    precioUnitarioCentimos: importeCentimos,
    importeCentimos,
    origen,
    esArrastre: false,
    esSobrante: false,
  }
}
