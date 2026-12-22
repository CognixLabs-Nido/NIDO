import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * PR-0a de la serie de altas (`docs/specs/altas-serie.md`, D10) — el mandato SEPA no es
 * obligatorio para cerrar el alta. «Omitir por ahora» llama a `finalizarAlta`, y hasta este PR el
 * gate respondía «falta: Mandato SEPA», así que la familia que paga en efectivo no podía cerrarla.
 *
 * El cliente falso contesta por tabla con filas de la forma real (columnas de producción, el
 * `rol_familia` de `familia_tutores`), y `leerTutoresDeNino` corre de verdad sobre él. Una tabla
 * que el falso no conoce lanza: una consulta nueva del gate no pasa en silencio. Desde el 4b-2 no
 * conoce `acuses_alta`, `autorizaciones` ni `firmas_autorizacion`: si el gate volviera a leer la
 * casilla o la autorización de normas, lanzaría.
 */

const USER = '11111111-1111-4111-8111-111111111111'
const NINO = '22222222-2222-4222-8222-222222222222'
const FAMILIA = '33333333-3333-4333-8333-333333333333'
const CENTRO = '44444444-4444-4444-8444-444444444444'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const createClientMock = vi.fn()
vi.mock('@/lib/supabase/server', () => ({ createClient: () => createClientMock() }))

import { finalizarAlta } from '../finalizar-alta'

type Fila = Record<string, unknown>

interface Estado {
  ninos: Fila[]
  familia_tutores: Fila[]
  consentimientos: Fila[]
  mandatos_sepa: Fila[]
  /**
   * 10b-2: el vínculo de quien cierra con el niño, que decide el modo (`modoFirmaDocumento`): con
   * vínculo, la familia; sin él, el alta en papel. Por defecto, la familia.
   */
  vinculos_familiares: Fila[]
  /**
   * Fase 10 (10a-2): la respuesta a la imagen de quien cierra («sí», «no» o ninguna), que el falso
   * sirve a la consulta de `consentimientos` filtrada por los dos tipos de imagen; `'falla'` = la
   * lectura da error.
   */
  respuestaImagen: 'si' | 'no' | null | 'falla'
  /** Lo que devuelve `documentos_firma_nino`; `null` = la lectura falla. */
  documentosCentro: Fila[] | null
  /** Fase 8b: lo que devuelve `servicios_alta`; `null` = la lectura falla. */
  serviciosAlta: Fila[] | null
  peticion_servicio: Fila[]
  /** Fase 9: lo que devuelve `gastos_gestion_nino`; `null` = la lectura falla. */
  gastosNino: Fila[] | null
  /** El error de `marcar_matricula_lista`, si lo da. */
  errorMarcar?: { code: string; message: string; hint: string | null }
}

/** Una fila de `documentos_firma_nino`, con las columnas de la función (4a). */
const doc = (titulo: string, obligatorio: boolean, estado: string): Fila => ({
  documento_id: '88888888-8888-4888-8888-888888888888',
  titulo,
  de_curso: false,
  obligatorio,
  orden: 1,
  curso_academico_id: null,
  curso_nombre: null,
  estado,
  version_id: estado === 'falta_documento' ? null : '99999999-9999-4999-8999-999999999999',
  numero: estado === 'falta_documento' ? null : 1,
  disponible_desde: null,
  firma_id: estado === 'firmado' ? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' : null,
  firmado_at: estado === 'firmado' ? '2026-11-06T10:00:00Z' : null,
  metodo_firma: estado === 'firmado' ? 'digital' : null,
})

function altaCompleta(): Estado {
  return {
    ninos: [
      {
        apellidos: 'Demo Pruebas',
        fecha_nacimiento: '2025-03-01',
        // Fase 5b: los tres obligatorios.
        lugar_nacimiento: 'Valencia',
        nacionalidad: 'española',
        hermanos_total: 1,
        // Fase 7: la tarjeta sanitaria (por `sip_de_ninos`).
        sip: '12345678',
        libro_familia_path: `${CENTRO}/${NINO}/libro-familia.pdf`,
        familia_id: FAMILIA,
        centro_id: CENTRO,
      },
    ],
    familia_tutores: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        rol_familia: 'titular',
        usuario_id: USER,
        email: 'tutor.demo@example.test',
        nombre_completo: 'Tutor Demo',
        // Fase 6: el titular completo (lo que exige el cierre); el número de la calle no hace falta.
        direccion_calle: 'Calle Demo',
        direccion_numero: null,
        direccion_cp: '46001',
        direccion_ciudad: 'Ciudad Demo',
        dni_documento_path: `${CENTRO}/${NINO}/dni-titular.pdf`,
        telefono: '+34600000000',
        fecha_nacimiento: '1985-01-01',
        dni_numero: '12345678Z',
        estudios: null,
        empresa: null,
      },
    ],
    consentimientos: [{ id: '66666666-6666-4666-8666-666666666666' }],
    mandatos_sepa: [],
    vinculos_familiares: [{ id: '77777777-7777-4777-8777-777777777777' }],
    respuestaImagen: 'si',
    // Las normas, firmadas: el alta completa.
    documentosCentro: [doc('Normas', true, 'firmado')],
    // Fase 8b: un centro sin conceptos de servicio no pide nada.
    serviciosAlta: [],
    peticion_servicio: [],
    // Fase 9: un curso sin importe de gastos no pide nada.
    gastosNino: [],
  }
}

function makeFake(estado: Estado) {
  const tablasLeidas: string[] = []
  const rpcSpy = vi.fn()

  function builder(tabla: keyof Estado) {
    const filas = estado[tabla] as Fila[]
    // La consulta de la respuesta a la imagen es la única que filtra `consentimientos` por varios
    // tipos (`.in('tipo', …)`): el falso le sirve la respuesta del estado, no las filas del acuse.
    let tiposImagen = false
    const b = {
      select: () => b,
      eq: () => b,
      in: (col: string, vals: string[]) => {
        if (tabla === 'consentimientos' && col === 'tipo' && vals.includes('imagen_denegada'))
          tiposImagen = true
        return b
      },
      is: () => b,
      order: () => b,
      limit: () => b,
      maybeSingle: () => Promise.resolve({ data: filas[0] ?? null, error: null }),
      then: (
        resolve: (v: {
          data: Fila[] | null
          error: { code: string; message: string } | null
        }) => unknown
      ) => {
        if (!tiposImagen) return resolve({ data: filas, error: null })
        const r = estado.respuestaImagen
        if (r === 'falla')
          return resolve({ data: null, error: { code: 'XX000', message: 'fallo' } })
        return resolve({
          data: r === null ? [] : [{ tipo: r === 'si' ? 'imagen' : 'imagen_denegada' }],
          error: null,
        })
      },
    }
    return b
  }

  const fake = {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: USER } } }) },
    from: (tabla: string) => {
      if (
        !(tabla in estado) ||
        [
          'respuestaImagen',
          'documentosCentro',
          'errorMarcar',
          'serviciosAlta',
          'gastosNino',
        ].includes(tabla)
      )
        throw new Error(`tabla no prevista en el falso: ${tabla}`)
      tablasLeidas.push(tabla)
      return builder(tabla as keyof Estado)
    },
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcSpy(fn, args)
      // Los hermanos y el libro de familia son de gestión: salen por su función desde
      // `20270115130000`. El falso los saca de la misma fila del niño del estado.
      // Fase 6: los cinco datos nuevos, por su función, con la regla (aquí el propio tutor: los lee).
      if (fn === 'tutores_de_familia')
        return Promise.resolve({
          // Cada fila puede traer su `ve_personales` (la regla de la fase 6); si no, el propio tutor.
          data: estado.familia_tutores.map((t) => ({
            ve_personales: true,
            ve_telefono: true,
            ...t,
          })),
          error: null,
        })
      if (fn === 'ficha_gestion_ninos') {
        const n = estado.ninos[0]
        return Promise.resolve({
          data: n
            ? [
                {
                  nino_id: NINO,
                  hermanos_total: n.hermanos_total ?? null,
                  libro_familia_path: n.libro_familia_path ?? null,
                },
              ]
            : [],
          error: null,
        })
      }
      if (fn === 'sip_de_ninos') {
        const n = estado.ninos[0] as { sip?: string | null } | undefined
        return Promise.resolve({
          data: n
            ? [{ nino_id: NINO, sip: n.sip ?? null, sip_documento_path: null, ve_documento: true }]
            : [],
          error: null,
        })
      }
      if (fn === 'documentos_firma_nino')
        return Promise.resolve(
          estado.documentosCentro
            ? { data: estado.documentosCentro, error: null }
            : { data: null, error: { code: 'XX000', message: 'fallo' } }
        )
      if (fn === 'servicios_alta')
        return Promise.resolve(
          estado.serviciosAlta
            ? { data: estado.serviciosAlta, error: null }
            : { data: null, error: { code: 'XX000', message: 'fallo' } }
        )
      if (fn === 'gastos_gestion_nino')
        return Promise.resolve(
          estado.gastosNino
            ? { data: estado.gastosNino, error: null }
            : { data: null, error: { code: 'XX000', message: 'fallo' } }
        )
      if (fn === 'marcar_matricula_lista')
        return Promise.resolve(
          estado.errorMarcar
            ? { data: null, error: estado.errorMarcar }
            : { data: NINO, error: null }
        )
      throw new Error(`rpc no prevista en el falso: ${fn}`)
    },
  }
  return { fake, rpcSpy, tablasLeidas }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('finalizarAlta · el mandato SEPA no es obligatorio (D10)', () => {
  it('premisa: el falso hace caer un bloque que falta (sin libro de familia → documentos)', async () => {
    // Con mandato: la premisa no depende del arreglo que vigilan los tests de abajo.
    const estado = altaCompleta()
    estado.mandatos_sepa = [{ id: '77777777-7777-4777-8777-777777777777' }]
    estado.ninos[0].libro_familia_path = null
    const { fake, rpcSpy } = makeFake(estado)
    createClientMock.mockReturnValue(fake)

    const r = await finalizarAlta(NINO)

    expect(r).toEqual({ success: false, error: 'alta.errors.incompleto', faltan: ['documentos'] })
    expect(rpcSpy).not.toHaveBeenCalledWith('marcar_matricula_lista', expect.anything())
  })

  it('premisa: con el alta completa y mandato, finaliza', async () => {
    const estado = altaCompleta()
    estado.mandatos_sepa = [{ id: '77777777-7777-4777-8777-777777777777' }]
    const { fake, rpcSpy } = makeFake(estado)
    createClientMock.mockReturnValue(fake)

    const r = await finalizarAlta(NINO)

    expect(r).toEqual({ success: true, data: { id: NINO } })
    expect(rpcSpy).toHaveBeenCalledWith('marcar_matricula_lista', { p_nino_id: NINO })
  })

  it('sin mandato SEPA, el alta completa finaliza igual (lo que hace «Omitir por ahora»)', async () => {
    const { fake, rpcSpy } = makeFake(altaCompleta())
    createClientMock.mockReturnValue(fake)

    const r = await finalizarAlta(NINO)

    expect(r).toEqual({ success: true, data: { id: NINO } })
    expect(rpcSpy).toHaveBeenCalledWith('marcar_matricula_lista', { p_nino_id: NINO })
  })

  it('sin mandato y con otro bloque pendiente, lo que falta no incluye el SEPA', async () => {
    const estado = altaCompleta()
    estado.consentimientos = []
    const { fake } = makeFake(estado)
    createClientMock.mockReturnValue(fake)

    const r = await finalizarAlta(NINO)

    expect(r).toEqual({ success: false, error: 'alta.errors.incompleto', faltan: ['medico'] })
  })

  it('el gate no consulta los mandatos', async () => {
    const { fake, tablasLeidas } = makeFake(altaCompleta())
    createClientMock.mockReturnValue(fake)

    await finalizarAlta(NINO)

    expect(tablasLeidas).toContain('familia_tutores')
    expect(tablasLeidas).not.toContain('mandatos_sepa')
  })
})

async function cierra(estado: Estado) {
  const { fake, rpcSpy } = makeFake(estado)
  createClientMock.mockReturnValue(fake)
  const r = await finalizarAlta(NINO)
  return { r, cerro: rpcSpy.mock.calls.some(([fn]) => fn === 'marcar_matricula_lista') }
}

describe('finalizarAlta · la imagen pide respuesta, no un «sí» (fase 10, 10a-2)', () => {
  // Decisión del responsable del 2026-11-17: «la base exige una RESPUESTA, no un «sí»» y «basta que
  // haya respuesta de quien firma» (art. 7.4).
  it('premisa: con el «sí» de quien cierra, finaliza', async () => {
    const { fake, rpcSpy } = makeFake(altaCompleta())
    createClientMock.mockReturnValue(fake)
    expect(await finalizarAlta(NINO)).toEqual({ success: true, data: { id: NINO } })
    expect(rpcSpy).toHaveBeenCalledWith('marcar_matricula_lista', { p_nino_id: NINO })
  })

  it('con el «no» de quien cierra, finaliza igual: un «no» es una respuesta', async () => {
    const estado = altaCompleta()
    estado.respuestaImagen = 'no'
    const { fake, rpcSpy } = makeFake(estado)
    createClientMock.mockReturnValue(fake)
    expect(await finalizarAlta(NINO)).toEqual({ success: true, data: { id: NINO } })
    expect(rpcSpy).toHaveBeenCalledWith('marcar_matricula_lista', { p_nino_id: NINO })
  })

  it('sin respuesta de quien cierra falta «imagen», y no se llama a la base', async () => {
    const estado = altaCompleta()
    estado.respuestaImagen = null
    const { fake, rpcSpy } = makeFake(estado)
    createClientMock.mockReturnValue(fake)
    expect(await finalizarAlta(NINO)).toEqual({
      success: false,
      error: 'alta.errors.incompleto',
      faltan: ['imagen'],
    })
    expect(rpcSpy).not.toHaveBeenCalledWith('marcar_matricula_lista', expect.anything())
  })

  it('si la respuesta no se lee, no se cierra: «sin respuesta» sería decirlo sin mirarlo', async () => {
    const estado = altaCompleta()
    estado.respuestaImagen = 'falla'
    const { fake, rpcSpy } = makeFake(estado)
    createClientMock.mockReturnValue(fake)
    expect(await finalizarAlta(NINO)).toEqual({
      success: false,
      error: 'alta.errors.finalizar_fallo',
    })
    expect(rpcSpy).not.toHaveBeenCalledWith('marcar_matricula_lista', expect.anything())
  })
})

const OTRO = '99999999-9999-4999-8999-999999999999'
const OTRO_TITULAR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
/** El segundo tutor CON CUENTA PROPIA, visto por el titular: la fase 6 le oculta sus personales. */
const segundoConCuenta = {
  id: '88888888-8888-4888-8888-888888888888',
  rol_familia: 'segundo_tutor',
  usuario_id: OTRO,
  email: 'segundo.demo@example.test',
  nombre_completo: 'Segundo Demo',
  direccion_calle: 'Calle Demo',
  direccion_numero: null,
  direccion_cp: '46001',
  direccion_ciudad: 'Ciudad Demo',
  dni_documento_path: `${CENTRO}/${NINO}/dni-segundo.pdf`,
  telefono: null,
  fecha_nacimiento: null,
  dni_numero: null,
  estudios: null,
  empresa: null,
  ve_personales: false,
}

describe('finalizarAlta · el otro tutor con cuenta propia (fase 6, destapado en la 10b-2)', () => {
  // Desde la fase 6 (#526), si los dos tutores tenían cuenta, el gate daba «no se pudo leer» y la
  // familia no podía cerrar: confundía «no lo veo por la regla» con «la lectura falló». Lo juzga la
  // base (`tutor_completo`), y su HINT llega a la pantalla.
  it('premisa: el falso deja al titular sin ver los personales del segundo con cuenta', async () => {
    const estado = altaCompleta()
    estado.familia_tutores.push(segundoConCuenta)
    const { fake } = makeFake(estado)
    const { data } = await (fake.rpc('tutores_de_familia', {
      p_familia_id: FAMILIA,
    }) as unknown as Promise<{
      data: Array<{ usuario_id: string; ve_personales: boolean }>
    }>)
    expect(data.map((t) => [t.usuario_id, t.ve_personales])).toEqual([
      [USER, true],
      [OTRO, false],
    ])
  })

  it('el titular cierra: no ver al segundo por la regla no es «no se pudo leer»', async () => {
    const estado = altaCompleta()
    estado.familia_tutores.push(segundoConCuenta)
    const { r, cerro } = await cierra(estado)
    expect(r).toEqual({ success: true, data: { id: NINO } })
    expect(cerro).toBe(true)
  })

  it('si al segundo le falta algo, lo dice la base, y la pantalla lo nombra', async () => {
    const estado = altaCompleta()
    estado.familia_tutores.push(segundoConCuenta)
    estado.errorMarcar = { code: 'P0001', message: 'x', hint: 'datos_tutor_por_completar' }
    const { r } = await cierra(estado)
    expect(r).toEqual({
      success: false,
      error: 'alta.errors.incompleto',
      faltan: ['tutor1', 'tutor2'],
    })
  })

  it('si falla la función de los personales, un tutor ajeno NO pasa por «lo juzga la base»: no se cierra', async () => {
    // Todas las filas ajenas a quien cierra (como Dirección en el alta en papel): sin esto, la fila
    // propia ilegible ya frenaba sola y el test pasaba por otra razón (control negativo, 2026-11-19).
    const estado = altaCompleta()
    estado.familia_tutores[0] = { ...estado.familia_tutores[0], usuario_id: OTRO_TITULAR }
    estado.familia_tutores.push(segundoConCuenta)
    const { fake, rpcSpy } = makeFake(estado)
    const rpc = fake.rpc
    fake.rpc = (fn: string, args: Record<string, unknown>) =>
      fn === 'tutores_de_familia'
        ? Promise.resolve({ data: null, error: { code: 'XX000', message: 'fallo' } })
        : rpc(fn, args)
    createClientMock.mockReturnValue(fake)
    expect(await finalizarAlta(NINO)).toEqual({
      success: false,
      error: 'alta.errors.finalizar_fallo',
    })
    expect(rpcSpy).not.toHaveBeenCalledWith('marcar_matricula_lista', expect.anything())
  })

  it('la fila de QUIEN CIERRA sin leer sí es un fallo: no se cierra', async () => {
    const estado = altaCompleta()
    estado.familia_tutores[0] = { ...estado.familia_tutores[0], ve_personales: false }
    const { r, cerro } = await cierra(estado)
    expect(r).toEqual({ success: false, error: 'alta.errors.finalizar_fallo' })
    expect(cerro).toBe(false)
  })
})

describe('finalizarAlta · los documentos del centro (fase 4, 4b-2)', () => {
  it('premisa: con las normas firmadas, finaliza', async () => {
    expect(await cierra(altaCompleta())).toEqual({
      r: { success: true, data: { id: NINO } },
      cerro: true,
    })
  })

  it('un documento obligatorio por firmar frena el alta, y no se llama a la base', async () => {
    const estado = altaCompleta()
    estado.documentosCentro = [
      doc('Normas', true, 'firmado'),
      doc('Presupuesto', true, 'por_firmar'),
    ]
    expect(await cierra(estado)).toEqual({
      r: { success: false, error: 'alta.errors.incompleto', faltan: ['documentos_centro'] },
      cerro: false,
    })
  })

  it('uno que el centro no ha subido no frena: el alta se cierra sin normas (decisión 1)', async () => {
    const estado = altaCompleta()
    estado.documentosCentro = [doc('Normas', true, 'falta_documento')]
    expect(await cierra(estado)).toEqual({
      r: { success: true, data: { id: NINO } },
      cerro: true,
    })
  })

  it('uno opcional por firmar no frena', async () => {
    const estado = altaCompleta()
    estado.documentosCentro = [doc('Normas', true, 'firmado'), doc('Salida', false, 'por_firmar')]
    expect((await cierra(estado)).r).toEqual({ success: true, data: { id: NINO } })
  })

  it('si la lectura de los documentos falla, no se cierra: una lista vacía diría «nada que firmar»', async () => {
    const estado = altaCompleta()
    estado.documentosCentro = null
    expect(await cierra(estado)).toEqual({
      r: { success: false, error: 'alta.errors.finalizar_fallo' },
      cerro: false,
    })
  })

  it('si la base frena (documentos_por_firmar), se dice lo que falta, no «no se pudo»', async () => {
    const estado = altaCompleta()
    estado.errorMarcar = {
      code: 'P0001',
      message: 'faltan documentos del centro por firmar',
      hint: 'documentos_por_firmar',
    }
    expect((await cierra(estado)).r).toEqual({
      success: false,
      error: 'alta.errors.incompleto',
      faltan: ['documentos_centro'],
    })
  })
})

describe('finalizarAlta · los datos del niño que el alta exige (fase 5b)', () => {
  it('premisa: con los cinco puestos y la tarjeta sanitaria, finaliza', async () => {
    expect((await cierra(altaCompleta())).cerro).toBe(true)
  })

  for (const [campo, vacio] of [
    ['lugar_nacimiento', null],
    ['lugar_nacimiento', '   '],
    ['nacionalidad', null],
    ['nacionalidad', ''],
    ['hermanos_total', null],
    ['apellidos', null],
    ['fecha_nacimiento', null],
    ['sip', null],
  ] as const) {
    it(`sin ${campo} (${JSON.stringify(vacio)}) falta «identidad» y no se llama a la base`, async () => {
      const estado = altaCompleta()
      ;(estado.ninos![0] as Record<string, unknown>)[campo] = vacio
      expect(await cierra(estado)).toEqual({
        r: { success: false, error: 'alta.errors.incompleto', faltan: ['identidad'] },
        cerro: false,
      })
    })
  }

  it('si la base frena (datos_nino_por_completar), se dice lo que falta, no «no se pudo»', async () => {
    const estado = altaCompleta()
    estado.errorMarcar = {
      code: 'P0001',
      message: 'faltan datos del nino por completar',
      hint: 'datos_nino_por_completar',
    }
    expect((await cierra(estado)).r).toEqual({
      success: false,
      error: 'alta.errors.incompleto',
      faltan: ['identidad'],
    })
  })
})

describe('finalizarAlta · la petición de servicios (fase 8b)', () => {
  const CM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  const CD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  const MD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const C5 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  const MM = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
  // Lo que ofrece un centro con comedor (dos mensuales y el diario) y matinera (mensual y diario),
  // con las columnas de `servicios_alta`. Desde el 2026-12-22 solo se pregunta lo que tiene mensual.
  const ofrece = (): Fila[] => [
    {
      concepto_id: C5,
      servicio: 'comedor',
      tipo_concepto: 'mensual',
      nombre: 'Comedor 5 días',
      importe_centimos: 17500,
    },
    {
      concepto_id: MM,
      servicio: 'matinera',
      tipo_concepto: 'mensual',
      nombre: 'Matinera mensual',
      importe_centimos: 3000,
    },
    {
      concepto_id: CM,
      servicio: 'comedor',
      tipo_concepto: 'mensual',
      nombre: 'Comedor',
      importe_centimos: 15000,
    },
    {
      concepto_id: CD,
      servicio: 'comedor',
      tipo_concepto: 'diario',
      nombre: 'Comedor día',
      importe_centimos: 1200,
    },
    {
      concepto_id: MD,
      servicio: 'matinera',
      tipo_concepto: 'diario',
      nombre: 'Matinera',
      importe_centimos: 500,
    },
  ]

  it('premisa: con los dos servicios contestados, finaliza', async () => {
    const estado = altaCompleta()
    estado.serviciosAlta = ofrece()
    estado.peticion_servicio = [
      { servicio: 'comedor', respuesta: 'mensual', concepto_id: CM },
      { servicio: 'matinera', respuesta: 'no', concepto_id: null },
    ]
    expect(await cierra(estado)).toEqual({ r: { success: true, data: { id: NINO } }, cerro: true })
  })

  it('un servicio sin contestar frena el alta, y no se llama a la base', async () => {
    const estado = altaCompleta()
    estado.serviciosAlta = ofrece()
    estado.peticion_servicio = [{ servicio: 'comedor', respuesta: 'mensual', concepto_id: CM }]
    expect(await cierra(estado)).toEqual({
      r: { success: false, error: 'alta.errors.incompleto', faltan: ['servicios'] },
      cerro: false,
    })
  })

  it('una respuesta que ya no es una opción (el centro quitó el concepto) cuenta como sin contestar', async () => {
    const estado = altaCompleta()
    estado.serviciosAlta = ofrece().filter((o) => o.concepto_id !== CM)
    estado.peticion_servicio = [
      { servicio: 'comedor', respuesta: 'mensual', concepto_id: CM },
      { servicio: 'matinera', respuesta: 'no', concepto_id: null },
    ]
    expect((await cierra(estado)).r).toEqual({
      success: false,
      error: 'alta.errors.incompleto',
      faltan: ['servicios'],
    })
  })

  it('un servicio con solo el diario no se pregunta: sin contestarlo, finaliza', async () => {
    const estado = altaCompleta()
    estado.serviciosAlta = ofrece().filter((o) => o.concepto_id !== MM)
    // Premisa: la matinera sigue ofrecida (su diario), y no está contestada.
    expect(estado.serviciosAlta.some((o) => o.servicio === 'matinera')).toBe(true)
    estado.peticion_servicio = [{ servicio: 'comedor', respuesta: 'mensual', concepto_id: CM }]
    expect(await cierra(estado)).toEqual({ r: { success: true, data: { id: NINO } }, cerro: true })
  })

  it('si la lectura de lo que se ofrece falla, no se cierra: vacía diría «nada que contestar»', async () => {
    const estado = altaCompleta()
    estado.serviciosAlta = null
    expect(await cierra(estado)).toEqual({
      r: { success: false, error: 'alta.errors.finalizar_fallo' },
      cerro: false,
    })
  })

  it('si la base frena (servicios_por_contestar), se dice lo que falta', async () => {
    const estado = altaCompleta()
    estado.errorMarcar = {
      code: 'P0001',
      message: 'faltan servicios por contestar: {comedor}',
      hint: 'servicios_por_contestar',
    }
    expect((await cierra(estado)).r).toEqual({
      success: false,
      error: 'alta.errors.incompleto',
      faltan: ['servicios'],
    })
  })
})

describe('finalizarAlta · los gastos de gestión (fase 9)', () => {
  const K = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  /** Una fila de `gastos_gestion_nino`, con las columnas de la función. */
  const gastos = (
    forma: string | null,
    importe = 6000,
    cobrado_at: string | null = null
  ): Fila => ({
    curso_academico_id: K,
    curso_nombre: '2026-27',
    importe_curso: 6000,
    importe,
    importe_propio: importe !== 6000,
    forma,
    justificante_path: null,
    cobrado_at,
    matricula_pendiente: true,
  })

  it('premisa: contestado (efectivo), finaliza', async () => {
    const estado = altaCompleta()
    estado.gastosNino = [gastos('efectivo')]
    expect(await cierra(estado)).toEqual({ r: { success: true, data: { id: NINO } }, cerro: true })
  })

  it('sin contestar frena el alta, y no se llama a la base', async () => {
    const estado = altaCompleta()
    estado.gastosNino = [gastos(null)]
    expect(await cierra(estado)).toEqual({
      r: { success: false, error: 'alta.errors.incompleto', faltan: ['gastos'] },
      cerro: false,
    })
  })

  it('transferencia sin justificante cuenta como contestado (llega después)', async () => {
    const estado = altaCompleta()
    estado.gastosNino = [gastos('transferencia')]
    expect((await cierra(estado)).cerro).toBe(true)
  })

  it('con importe 0 no hay nada que contestar', async () => {
    const estado = altaCompleta()
    estado.gastosNino = [gastos(null, 0)]
    expect((await cierra(estado)).cerro).toBe(true)
  })

  it('cobrado sin contestar tampoco frena (lo marcó Dirección)', async () => {
    const estado = altaCompleta()
    estado.gastosNino = [gastos(null, 6000, '2026-11-16T10:00:00Z')]
    expect((await cierra(estado)).cerro).toBe(true)
  })

  it('si la lectura falla, no se cierra: vacía diría «nada que contestar»', async () => {
    const estado = altaCompleta()
    estado.gastosNino = null
    expect(await cierra(estado)).toEqual({
      r: { success: false, error: 'alta.errors.finalizar_fallo' },
      cerro: false,
    })
  })

  it('si la base frena (gastos_por_contestar), se dice lo que falta', async () => {
    const estado = altaCompleta()
    estado.errorMarcar = {
      code: 'P0001',
      message: 'faltan los gastos de gestión por contestar',
      hint: 'gastos_por_contestar',
    }
    expect((await cierra(estado)).r).toEqual({
      success: false,
      error: 'alta.errors.incompleto',
      faltan: ['gastos'],
    })
  })
})
