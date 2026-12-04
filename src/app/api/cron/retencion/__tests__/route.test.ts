// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La ruta del cron de retención (20261213120000): cada pasada deja su fila en `retencion_pasadas`,
 * encuentre algo o no, con el modo (simulado si `RETENCION_DRY_RUN` no es exactamente 'false') y el
 * recuento de cada barrido (dieciséis claves desde 20270211120000); el mismo resultado sale por
 * `logger.warn`, que en producción sí se escribe (`logger.info` no). Ni la fila ni el log llevan texto de error. Si la fila no entra, 500.
 */

const h = vi.hoisted(() => ({
  inserts: [] as Array<{ tabla: string; fila: Record<string, unknown> }>,
  insertError: null as { message: string } | null,
  dryRuns: [] as boolean[],
  orden: [] as string[],
  warn: [] as unknown[][],
  info: [] as unknown[][],
  errores: [] as unknown[][],
  avisos: [] as unknown[][],
}))

vi.mock('server-only', () => ({}))
// El aviso de plataforma (2026-12-03): se registra lo que se avisa; su propio fallo no es de este test.
vi.mock('@/features/plataforma/lib/avisos', () => ({
  avisarPlataforma: async (...a: unknown[]) => {
    h.avisos.push(a)
  },
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: {
    warn: (...a: unknown[]) => h.warn.push(a),
    info: (...a: unknown[]) => h.info.push(a),
    error: (...a: unknown[]) => h.errores.push(a),
  },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleClient: () => ({
    from: (tabla: string) => ({
      insert: async (fila: Record<string, unknown>) => {
        h.inserts.push({ tabla, fila })
        return { data: null, error: h.insertError }
      },
    }),
  }),
}))

const conDryRun =
  <T>(r: T) =>
  async (opts: { dryRun: boolean }) => {
    h.dryRuns.push(opts.dryRun)
    return { dryRun: opts.dryRun, ...r }
  }

vi.mock('@/features/olvido/actions/purgar-vencidos', () => ({
  purgarVencidos: async () => ({
    success: false,
    error: 'No se pudieron listar las solicitudes vencidas',
  }),
}))
vi.mock('@/features/retencion/actions/barrer-retencion', () => ({
  barrerRetencion: async (opts: { dryRun: boolean }) => {
    h.dryRuns.push(opts.dryRun)
    return {
      success: true,
      data: { dryRun: opts.dryRun, total: 0, objetosPurgados: 0, fallidos: 0, porCategoria: {} },
    }
  },
}))
vi.mock('@/features/retencion/lib/lecturas-ficha-medica', () => ({
  purgarLecturasFichaMedica: conDryRun({ lecturas: 0 }),
}))
vi.mock('@/features/retencion/lib/audit-log', () => ({ purgarAuditLog: conDryRun({ filas: 0 }) }))
vi.mock('@/features/retencion/lib/export-log', () => ({
  purgarExportLog: conDryRun({ filas: null }),
}))
vi.mock('@/features/retencion/lib/lista-espera', () => ({
  purgarListaEspera: conDryRun({ prospectos: 0 }),
}))
vi.mock('@/features/retencion/lib/operativa', () => ({
  purgarOperativa: conDryRun({ filas: null }),
}))
vi.mock('@/features/retencion/lib/expediente', () => ({
  purgarExpedientes: conDryRun({ vencidos: 0, purgados: 0, fallidos: 0 }),
}))
vi.mock('@/features/retencion/lib/firmas', () => ({
  destruirFirmas: conDryRun({ vencidos: 0, destruidas: {}, fallidos: 0 }),
}))
vi.mock('@/features/retencion/lib/cuentas', () => ({
  purgarCuentas: conDryRun({ vencidas: 0, purgadas: 0, fallidas: 0, consentimientosCuenta: 0 }),
  borrarCuentasOlvidadas: conDryRun({
    candidatas: 0,
    borradas: 0,
    esperan: 0,
    auth: { pendientes: 0, borradas: 0, fallidas: 0 },
  }),
}))
vi.mock('@/features/retencion/lib/fiscal', () => ({
  destruirFiscal: async (o: { dryRun: boolean }) => {
    h.orden.push('fiscal')
    return conDryRun({ vencidas: 0, destruidas: 0, fallidas: 0 })(o)
  },
}))
vi.mock('@/features/retencion/lib/ficheros-remesa', () => ({
  destruirFicherosRemesa: async (o: { dryRun: boolean }) => {
    h.orden.push('ficherosRemesa')
    return conDryRun({
      vencidos: 0,
      destruidos: 0,
      huerfanos: 0,
      huerfanosBorrados: 0,
      fallidos: 0,
    })(o)
  },
}))
vi.mock('@/features/retencion/lib/mandatos-huerfanos', () => ({
  barrerMandatosHuerfanos: async (o: { dryRun: boolean }) => {
    h.orden.push('mandatosHuerfanos')
    return conDryRun({ huerfanos: 0, borrados: 0, fallidos: 0 })(o)
  },
}))
vi.mock('@/features/retencion/lib/fotos-blog-huerfanas', () => ({
  barrerFotosBlogHuerfanas: async (o: { dryRun: boolean }) => {
    h.orden.push('fotosBlogHuerfanas')
    return conDryRun({ huerfanas: 0, borradas: 0, fallidas: 0 })(o)
  },
}))
vi.mock('@/features/retencion/lib/adjuntos-huerfanos', () => ({
  barrerAdjuntosHuerfanos: async (o: { dryRun: boolean }) => {
    h.orden.push('adjuntosHuerfanos')
    return conDryRun({ porBucket: null })(o)
  },
}))

const { GET } = await import('../route')

const CLAVES = [
  'olvido',
  'retencion',
  'lecturasFichaMedica',
  'auditLog',
  'exportLog',
  'listaEspera',
  'operativa',
  'expediente',
  'firmas',
  'cuentas',
  'fiscal',
  'cuentasOlvidadas',
  'ficherosRemesa',
  'mandatosHuerfanos',
  'fotosBlogHuerfanas',
  'adjuntosHuerfanos',
]

function peticion(auth = 'Bearer secreto-de-prueba') {
  return new Request('https://nido.test/api/cron/retencion', { headers: { authorization: auth } })
}

beforeEach(() => {
  h.orden = []
  h.inserts = []
  h.insertError = null
  h.dryRuns = []
  h.warn = []
  h.info = []
  h.errores = []
  h.avisos = []
  vi.stubEnv('CRON_SECRET', 'secreto-de-prueba')
  vi.stubEnv('RETENCION_DRY_RUN', undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('cron de retención: el registro de cada pasada', () => {
  it('premisa: sin la variable, los quince barridos con modo reciben dryRun y simulan', async () => {
    expect(process.env.RETENCION_DRY_RUN).toBeUndefined()
    const res = await GET(peticion())
    expect(res.status).toBe(200)
    expect(h.dryRuns).toHaveLength(15)
    expect(h.dryRuns.every((d) => d === true)).toBe(true)
  })

  it('sin nada que borrar, deja una fila en retencion_pasadas en modo simulado con las dieciséis claves', async () => {
    await GET(peticion())
    expect(h.inserts).toHaveLength(1)
    const { tabla, fila } = h.inserts[0]
    expect(tabla).toBe('retencion_pasadas')
    expect(fila.modo).toBe('simulado')
    expect(Object.keys(fila.recuentos as object).sort()).toEqual([...CLAVES].sort())
    // El barrido que falló con ActionResult queda como fallo, sin su texto.
    expect((fila.recuentos as Record<string, unknown>).olvido).toEqual({ fallo: true })
  })

  it("con RETENCION_DRY_RUN='false', la fila dice purgado y los barridos no simulan", async () => {
    vi.stubEnv('RETENCION_DRY_RUN', 'false')
    const res = await GET(peticion())
    expect(res.status).toBe(200)
    expect(h.dryRuns.every((d) => d === false)).toBe(true)
    expect(h.inserts[0].fila.modo).toBe('purgado')
  })

  it("cualquier otro valor de la variable simula: solo 'false' borra", async () => {
    vi.stubEnv('RETENCION_DRY_RUN', 'FALSE')
    await GET(peticion())
    expect(h.inserts[0].fila.modo).toBe('simulado')
  })

  it('el resultado sale por logger.warn, no por logger.info, con modo y recuentos y sin texto de error', async () => {
    await GET(peticion())
    expect(h.info).toHaveLength(0)
    expect(h.warn).toHaveLength(1)
    const [mensaje, json] = h.warn[0] as [string, string]
    expect(mensaje).toBe('cron retencion ejecutado')
    const log = JSON.parse(json) as Record<string, unknown>
    expect(log.modo).toBe('simulado')
    for (const c of CLAVES) expect(log).toHaveProperty(c)
    expect(json).not.toContain('No se pudieron listar')
    expect(JSON.stringify(h.inserts[0].fila)).not.toContain('No se pudieron listar')
    // Sus dobles traen barridos fallidos (`olvido`, `fallo: true`; `null` en exportLog, operativa y adjuntos): la
    // pasada se registra Y avisa a la plataforma, con las claves de los que fallaron y sin texto de error.
    expect(h.avisos).toHaveLength(1)
    const detalle = String(h.avisos[0]![2])
    expect(detalle).toContain('registrada=sí')
    for (const k of ['olvido', 'exportLog', 'operativa', 'adjuntosHuerfanos'])
      expect(detalle).toContain(k)
    expect(detalle).not.toContain('auditLog')
  })

  it('si la fila no entra, contesta 500 y lo dice por logger.error', async () => {
    h.insertError = { message: 'permission denied for table retencion_pasadas' }
    const res = await GET(peticion())
    expect(res.status).toBe(500)
    expect((await res.json()).ok).toBe(false)
    expect(h.errores).toHaveLength(1)
    expect(String(h.errores[0])).toContain('la pasada no quedó registrada')
    // Y va al panel de plataforma (decisión de Jose del 2026-12-03): una sola vez, diciendo que no se registró.
    expect(h.avisos).toHaveLength(1)
    expect(h.avisos[0]![0]).toBe('retencion_con_fallos')
    expect(String(h.avisos[0]![2])).toContain('registrada=no')
  })

  it('los ficheros de remesa se barren antes que lo fiscal, que espera a ellos (20261220120000)', async () => {
    await GET(peticion())
    expect(h.orden).toEqual([
      'ficherosRemesa',
      'mandatosHuerfanos',
      'fotosBlogHuerfanas',
      'adjuntosHuerfanos',
      'fiscal',
    ])
  })

  it('sin el secreto no corre nada ni deja fila', async () => {
    const res = await GET(peticion('Bearer otro'))
    expect(res.status).toBe(401)
    expect(h.dryRuns).toHaveLength(0)
    expect(h.inserts).toHaveLength(0)
  })
})
