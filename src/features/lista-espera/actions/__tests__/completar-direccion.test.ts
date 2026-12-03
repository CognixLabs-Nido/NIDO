import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * F-2b-2d — tests de `completarEnDireccion` (alta modo Dirección, ya cableado a la RPC
 * `crear_o_anadir_a_familia` en #189/F-2b-2a). A diferencia de invitar: la cuenta del tutor
 * queda ACTIVA con rol desde el inicio (`crearTutorDirecto` → createUser) y su `usuario_id`
 * REAL se pasa a la RPC en el INSERT del perfil — no hay stub, ni aceptación, ni backfill.
 *
 * Cubre: éxito ('familia_creada' y 'nino_anadido'), colisión (patrón PR-A, no traga, sin
 * actualizar estado), fallo de cuenta (no llega a la RPC), fallo de RPC tras cuenta creada
 * (sin compensación — comportamiento ratificado), y authz (no-admin rechazado antes de nada).
 *
 * Se mockea el cliente Supabase (server) con un builder thenable,
 * `createServiceRoleClient`, `crearTutorDirecto` y `llamarGoTrue` (envuelve `auth.getUser`).
 */

const CENTRO = '33333333-3333-4333-8333-333333333333'
const AULA = '44444444-4444-4444-8444-444444444444'
const PROSPECTO = '55555555-5555-4555-8555-555555555555'
const CURSO = '66666666-6666-4666-8666-666666666666'
const NINO = '22222222-2222-4222-8222-222222222222'

// Configurables por test.
let rolesFixture: Array<{ rol: string; centro_id: string }>
let rpcAltaResult: { data: unknown; error: unknown }
// U-2/D1: cuenta del tutor guardada en el prospecto (2.º hijo). null = prospecto normal.
let prospectoTutorUsuarioId: string | null

const PROSPECTO_ROW = {
  id: PROSPECTO,
  centro_id: CENTRO,
  nombre_nino: 'Niño Demo',
  apellidos_nino: 'Apellido Demo',
  fecha_nacimiento: '2024-01-01',
  estado: 'en_espera',
}

// Firma del mock de `crearTutorDirecto` (Result de la lib). Tipar el spy con la firma
// explícita lo hace callable en el typecheck estricto del CI (evita TS2348 al llamarlo).
type CrearTutorFn = (
  ...args: unknown[]
) => Promise<{ success: boolean; data?: { usuarioId: string }; error?: string }>

let crearTutorSpy: ReturnType<typeof vi.fn<CrearTutorFn>>
let rpcSpy: ReturnType<typeof vi.fn>
/** Lo que contesta `is_superadmin` (esSuperusuario). */
let superusuario = false
let estadoUpdateSpy: ReturnType<typeof vi.fn<() => void>>
// Censo C: la lectura que falla (`tabla`, `rpc:nombre` o `service:tabla`) y el error del UPDATE que saca
// el prospecto de la cola.
let caida: string | null = null
let estadoUpdateError: unknown = null
const CAIDA = { code: 'XX000', message: 'caída' }

function makeServerFake() {
  function builder(table: string) {
    const state = { table, op: 'select' as 'select' | 'update' }
    const result = () => {
      if (state.op === 'select' && caida === table) return { data: null, error: CAIDA }
      if (table === 'roles_usuario') return { data: rolesFixture, error: null }
      if (table === 'aulas_curso') return { data: { aula_id: AULA }, error: null }
      if (table === 'lista_espera') {
        if (state.op === 'update') {
          estadoUpdateSpy()
          return { data: null, error: estadoUpdateError }
        }
        return {
          data: { ...PROSPECTO_ROW, tutor_usuario_id: prospectoTutorUsuarioId },
          error: null,
        }
      }
      return { data: null, error: null }
    }
    const b: Record<string, unknown> = {}
    const self = () => b as never
    b.select = () => self()
    b.update = () => {
      state.op = 'update'
      return self()
    }
    b.eq = () => self()
    b.is = () => self()
    b.limit = () => self()
    b.maybeSingle = () => self()
    b.then = (resolve: (v: unknown) => void) => resolve(result())
    return b
  }
  rpcSpy = vi.fn((name: string) => {
    if (caida === `rpc:${name}`) return Promise.resolve({ data: null, error: CAIDA })
    if (name === 'curso_activo_de_centro') return Promise.resolve({ data: CURSO, error: null })
    if (name === 'crear_o_anadir_a_familia') return Promise.resolve(rpcAltaResult)
    if (name === 'is_superadmin') return Promise.resolve({ data: superusuario, error: null })
    return Promise.resolve({ data: null, error: null })
  })
  return {
    from: (table: string) => builder(table),
    rpc: rpcSpy,
    auth: {
      getUser: vi.fn(() => Promise.resolve({ data: { user: { id: 'admin-id' } }, error: null })),
    },
  }
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve(makeServerFake())),
}))

// Cuenta del email tecleado (PR 1 de la Fase 4). Por defecto no existe → cuenta nueva.
let cuentaEmail: { id: string; email: string } | null
let rolesCuenta: Array<{ usuario_id: string }>
let cuentaOperada: boolean
// Perfil del tutor en ESTE centro (lo leen `tutorDeEsteCentro` y `vincularHijoATutorExistente`).
let perfilAqui: { id: string; nombre_completo: string; email: string } | null

vi.mock('@/lib/supabase/admin', () => ({
  // El service client se pasa a `crearTutorDirecto` (mockeado) y se usa para la detección
  // exacta por email: `rpc('buscar_auth_user_por_email').maybeSingle()` contra `cuentaEmail`,
  // los roles vivos y `cuenta_ha_operado`.
  createServiceRoleClient: vi.fn(() => ({
    rpc: vi.fn((name: string) => {
      const r =
        name === 'buscar_auth_user_por_email'
          ? { data: cuentaEmail, error: null }
          : name === 'cuenta_ha_operado'
            ? { data: cuentaOperada, error: null }
            : { data: null, error: null }
      return { maybeSingle: () => Promise.resolve(r), then: (ok: (v: unknown) => void) => ok(r) }
    }),
    // Builder encadenable: roles (`.limit()` thenable), el perfil en el centro
    // (`familia_tutores`) y el vínculo previo del que hereda el parentesco.
    from: vi.fn((table: string) => {
      const b: Record<string, unknown> = {}
      const self = () => b as never
      const result = () => {
        if (caida === `service:${table}`) return { data: null, error: CAIDA }
        if (table === 'familia_tutores') return { data: perfilAqui, error: null }
        if (table === 'vinculos_familiares')
          return { data: { parentesco: 'madre', descripcion_parentesco: null }, error: null }
        if (table === 'roles_usuario') return { data: rolesCuenta, error: null }
        return { data: [], error: null }
      }
      b.select = () => self()
      b.eq = () => self()
      b.is = () => self()
      b.order = () => self()
      b.limit = () => self()
      b.maybeSingle = () => self()
      b.then = (resolve: (v: unknown) => void) => resolve(result())
      return b
    }),
  })),
}))

type SendInvitationFn = (...args: unknown[]) => Promise<{ success: boolean; error?: string }>
let sendInvitationSpy: ReturnType<typeof vi.fn<SendInvitationFn>>
vi.mock('@/features/auth/actions/send-invitation', () => ({
  sendInvitation: (...args: unknown[]) => sendInvitationSpy(...args),
}))

vi.mock('@/features/auth/lib/llamar-gotrue', () => ({
  llamarGoTrue: vi.fn(async (_label: string, fn: () => Promise<{ data: unknown }>) => {
    const r = await fn()
    return { data: r.data, error: null, indisponible: false }
  }),
}))

vi.mock('@/features/auth/lib/crear-tutor-directo', () => ({
  crearTutorDirecto: (...args: unknown[]) => crearTutorSpy(...args),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { logger } from '@/shared/lib/logger'

import { completarEnDireccion } from '../completar-direccion'

const VALID_INPUT = {
  id: PROSPECTO,
  aulaId: AULA,
  nombreTutor: 'María',
  apellidosTutor: 'Tutora Demo',
  email: 'tutor@nido.test',
  parentesco: 'madre' as const,
  descripcionParentesco: null,
}

/** Helper: ¿se llamó a la RPC de alta de familia? */
function altaRpcCall() {
  return rpcSpy.mock.calls.find((c) => c[0] === 'crear_o_anadir_a_familia')
}

beforeEach(() => {
  superusuario = false
  caida = null
  estadoUpdateError = null
  rolesFixture = [{ rol: 'admin', centro_id: CENTRO }]
  rpcAltaResult = {
    data: { resultado: 'familia_creada', familia_id: 'fam-1', nino_id: NINO, colision_info: null },
    error: null,
  }
  crearTutorSpy = vi.fn<CrearTutorFn>(() =>
    Promise.resolve({ success: true, data: { usuarioId: 'tutor-id' } })
  )
  estadoUpdateSpy = vi.fn<() => void>()
  prospectoTutorUsuarioId = null
  cuentaEmail = null
  rolesCuenta = []
  cuentaOperada = false
  perfilAqui = { id: 'ft-1', nombre_completo: 'María Tutora', email: 'tutor@nido.test' }
  sendInvitationSpy = vi.fn<SendInvitationFn>(() => Promise.resolve({ success: true }))
})

describe('completarEnDireccion — alta modo Dirección con la RPC de familia', () => {
  it('superusuario (ADR-0061): no completa en Dirección; ni cuenta ni consentimientos presenciales', async () => {
    superusuario = true
    const r = await completarEnDireccion(VALID_INPUT, 'es')
    expect(r).toEqual({ success: false, error: 'listaEspera.errors.presencial_solo_direccion' })
    expect(crearTutorSpy).not.toHaveBeenCalled()
    expect(rpcSpy).not.toHaveBeenCalledWith('crear_o_anadir_a_familia', expect.anything())
  })

  // `is_superadmin` caída (2026-12-03): la admin con su rol propio no depende de esa tabla; solo se para a quien no
  // tiene ninguna fila propia, que solo podría ser el superusuario.
  it('is_superadmin caída, la admin con su rol: completa (no depende de la tabla de superusuarios)', async () => {
    caida = 'rpc:is_superadmin'
    const r = await completarEnDireccion(VALID_INPUT, 'es')
    expect(rpcSpy, 'premisa: se le preguntó a is_superadmin').toHaveBeenCalledWith('is_superadmin')
    expect(r.success).toBe(true)
    expect(rpcSpy).toHaveBeenCalledWith('crear_o_anadir_a_familia', expect.anything())
  })

  it('is_superadmin caída, sin ninguna fila propia: no completa, y dice que no se pudo leer', async () => {
    caida = 'rpc:is_superadmin'
    rolesFixture = []
    const r = await completarEnDireccion(VALID_INPUT, 'es')
    expect(rpcSpy, 'premisa: se le preguntó a is_superadmin').toHaveBeenCalledWith('is_superadmin')
    expect(r).toEqual({ success: false, error: 'common.lectura_fallida' })
    expect(crearTutorSpy).not.toHaveBeenCalled()
    expect(rpcSpy).not.toHaveBeenCalledWith('crear_o_anadir_a_familia', expect.anything())
  })

  it("éxito 'familia_creada' → cuenta creada, RPC con usuario_id real, estado actualizado, ok", async () => {
    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.resultado).toBe('ok')
      if (r.data.resultado === 'ok') {
        expect(r.data.ninoId).toBe(NINO)
        expect(r.data.usuarioId).toBe('tutor-id')
      }
    }
    // La cuenta se crea PRIMERO; su usuario_id REAL viaja a la RPC (no NULL como en invitar).
    expect(crearTutorSpy).toHaveBeenCalledTimes(1)
    // D2: la Dirección NO teclea contraseña → se genera una aleatoria con prefijo de complejidad
    // (el tutor fija la suya con «He olvidado la contraseña»).
    expect(crearTutorSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        email: 'tutor@nido.test',
        password: expect.stringMatching(/^Aa1!/),
      })
    )
    expect(altaRpcCall()?.[1]).toMatchObject({
      p_usuario_id: 'tutor-id',
      p_centro_id: CENTRO,
      p_aula_id: AULA,
    })
    // El prospecto sale de la cola.
    expect(estadoUpdateSpy).toHaveBeenCalledTimes(1)
  })

  it("éxito 'nino_anadido' (2.º hijo, familia existente) → ok con el niño", async () => {
    rpcAltaResult = {
      data: { resultado: 'nino_anadido', familia_id: 'fam-1', nino_id: NINO, colision_info: null },
      error: null,
    }

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(true)
    if (r.success && r.data.resultado === 'ok') expect(r.data.ninoId).toBe(NINO)
    expect(estadoUpdateSpy).toHaveBeenCalledTimes(1)
  })

  it("colisión → ok({resultado:'colision', nombreExistente}), NO actualiza estado, no traga", async () => {
    rpcAltaResult = {
      data: {
        resultado: 'colision',
        familia_id: 'fam-1',
        nino_id: null,
        colision_info: { motivo: 'nombre', nombre_existente: 'Familia García' },
      },
      error: null,
    }

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.resultado).toBe('colision')
      if (r.data.resultado === 'colision') expect(r.data.nombreExistente).toBe('Familia García')
    }
    // La cuenta ya se creó antes de detectar la colisión (se reutiliza en el reintento).
    expect(crearTutorSpy).toHaveBeenCalledTimes(1)
    // NO se saca al prospecto de la cola.
    expect(estadoUpdateSpy).not.toHaveBeenCalled()
  })

  it('fallo de cuenta (crearTutorDirecto falla) → fail, NO llama a la RPC', async () => {
    crearTutorSpy = vi.fn<CrearTutorFn>(() =>
      Promise.resolve({ success: false, error: 'auth.invitation.errors.create_failed' })
    )

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(false)
    if (!r.success) expect(r.error).toBe('auth.invitation.errors.create_failed')
    expect(altaRpcCall()).toBeUndefined()
    expect(estadoUpdateSpy).not.toHaveBeenCalled()
  })

  it('fallo de RPC tras cuenta creada → fail alta_fallo, sin compensación', async () => {
    rpcAltaResult = { data: null, error: { message: 'boom' } }

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(false)
    if (!r.success) expect(r.error).toBe('listaEspera.errors.alta_fallo')
    // La cuenta se creó (comportamiento actual: no se borra; reintento idempotente).
    expect(crearTutorSpy).toHaveBeenCalledTimes(1)
    expect(estadoUpdateSpy).not.toHaveBeenCalled()
  })

  it('la cuenta tiene el olvido en curso en el centro → fail tutor_olvido, nada sale de la cola', async () => {
    // La tabla de motivos de la BD no le devuelve el rol (55000, el motivo en el HINT).
    rpcAltaResult = {
      data: null,
      error: { code: '55000', message: 'retirada', hint: 'solicitud_olvido' },
    }

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r).toEqual({ success: false, error: 'listaEspera.errors.tutor_olvido' })
    expect(estadoUpdateSpy).not.toHaveBeenCalled()
  })

  it('otro 55000 de la RPC no se confunde con el olvido → alta_fallo', async () => {
    rpcAltaResult = {
      data: null,
      error: { code: '55000', message: 'retirada', hint: 'baja_temporal' },
    }

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r).toEqual({ success: false, error: 'listaEspera.errors.alta_fallo' })
  })

  it('el centro es el DEL PROSPECTO: ser admin en otro centro no basta', async () => {
    const OTRO = '99999999-9999-4999-8999-999999999999'
    // Premisa: el prospecto es de CENTRO y el usuario es admin solo en OTRO.
    expect(PROSPECTO_ROW.centro_id).toBe(CENTRO)
    rolesFixture = [
      { rol: 'admin', centro_id: OTRO },
      { rol: 'tutor_legal', centro_id: CENTRO },
    ]

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(false)
    if (!r.success) expect(r.error).toBe('auth.invitation.errors.forbidden')
    expect(altaRpcCall()).toBeUndefined()
  })

  it('no-admin → forbidden antes de tocar cuenta o RPC', async () => {
    rolesFixture = [{ rol: 'profe', centro_id: CENTRO }]

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(false)
    if (!r.success) expect(r.error).toBe('auth.invitation.errors.forbidden')
    expect(crearTutorSpy).not.toHaveBeenCalled()
    expect(altaRpcCall()).toBeUndefined()
  })
})

describe('completarEnDireccion — prospecto de 2.º hijo con tutor guardado (U-2/D1)', () => {
  it('con tutor_usuario_id → vincula a ESA cuenta, sin crear tutor ni pedir contraseña', async () => {
    // Prospecto nacido de "añadir hijo a familia existente": trae la cuenta del tutor.
    prospectoTutorUsuarioId = 'tutor-uid-guardado'

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.resultado).toBe('vinculado')
      if (r.data.resultado === 'vinculado') expect(r.data.usuarioId).toBe('tutor-uid-guardado')
    }
    // NO se crea cuenta: el tutor ya existe (aquí está el ahorro de D1).
    expect(crearTutorSpy).not.toHaveBeenCalled()
    // La RPC recibe el usuario_id GUARDADO, no uno recién creado.
    expect(altaRpcCall()?.[1]).toMatchObject({ p_usuario_id: 'tutor-uid-guardado' })
    expect(estadoUpdateSpy).toHaveBeenCalledTimes(1)
  })

  it('sin tutor_usuario_id → flujo normal: crea la cuenta del tutor', async () => {
    prospectoTutorUsuarioId = null

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success).toBe(true)
    if (r.success) expect(r.data.resultado).toBe('ok')
    expect(crearTutorSpy).toHaveBeenCalledTimes(1)
  })
})

describe('completarEnDireccion — cuenta que ya existe fuera de este centro (PR 1 de la Fase 4)', () => {
  it('cuenta de otro centro → alta con su perfil sin cuenta y se la invita; nada de su cuenta se toca', async () => {
    cuentaEmail = { id: 'de-otro-centro', email: 'tutor@nido.test' }
    rolesCuenta = [{ usuario_id: 'de-otro-centro' }]
    perfilAqui = null

    const r = await completarEnDireccion(VALID_INPUT, 'va')

    expect(r).toEqual({ success: true, data: { resultado: 'ok', ninoId: NINO, usuarioId: null } })
    expect(crearTutorSpy).not.toHaveBeenCalled()
    expect(altaRpcCall()?.[1]).toMatchObject({
      p_usuario_id: null,
      p_tutor_email: 'tutor@nido.test',
      p_tutor_nombre_completo: 'María Tutora Demo',
    })
    expect(sendInvitationSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'tutor@nido.test',
        rolObjetivo: 'tutor_legal',
        ninoId: NINO,
        idioma: 'va',
      })
    )
    expect(estadoUpdateSpy).toHaveBeenCalledTimes(1)
  })

  it('cuenta sin roles vivos que ya operó (superusuario, ex-admin) → se invita; no se le fija contraseña', async () => {
    cuentaEmail = { id: 'superusuario', email: 'tutor@nido.test' }
    cuentaOperada = true
    perfilAqui = null

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success && r.data.resultado).toBe('ok')
    expect(crearTutorSpy).not.toHaveBeenCalled()
    expect(altaRpcCall()?.[1]).toMatchObject({ p_usuario_id: null })
    expect(sendInvitationSpy).toHaveBeenCalledTimes(1)
  })

  it('el correo no sale → el alta queda creada, sale de la cola y se dice', async () => {
    cuentaEmail = { id: 'de-otro-centro', email: 'tutor@nido.test' }
    rolesCuenta = [{ usuario_id: 'de-otro-centro' }]
    perfilAqui = null
    sendInvitationSpy = vi.fn<SendInvitationFn>(() =>
      Promise.resolve({ success: false, error: 'auth.invitation.errors.email_no_enviado' })
    )

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r).toEqual({ success: false, error: 'listaEspera.errors.alta_creada_sin_correo' })
    expect(estadoUpdateSpy).toHaveBeenCalledTimes(1)
  })

  it('el correo no sale Y el prospecto no sale de la cola → se dicen las dos cosas (2026-12-03)', async () => {
    cuentaEmail = { id: 'de-otro-centro', email: 'tutor@nido.test' }
    rolesCuenta = [{ usuario_id: 'de-otro-centro' }]
    perfilAqui = null
    estadoUpdateError = CAIDA
    sendInvitationSpy = vi.fn<SendInvitationFn>(() =>
      Promise.resolve({ success: false, error: 'auth.invitation.errors.email_no_enviado' })
    )

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(estadoUpdateSpy, 'premisa: se intentó sacarlo de la cola').toHaveBeenCalledTimes(1)
    expect(r).toEqual({
      success: false,
      error: 'listaEspera.errors.alta_creada_sin_correo_en_cola',
    })
  })

  it('alta a medias que nunca operó (stub) → sigue el flujo de cuenta nueva (crearTutorDirecto)', async () => {
    cuentaEmail = { id: 'stub', email: 'tutor@nido.test' }
    perfilAqui = null

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success && r.data.resultado).toBe('ok')
    expect(crearTutorSpy).toHaveBeenCalledTimes(1)
    expect(sendInvitationSpy).not.toHaveBeenCalled()
  })

  it('tutor_usuario_id que ya no tiene familia aquí → no vincula a esa cuenta', async () => {
    prospectoTutorUsuarioId = 'tutor-uid-guardado'
    perfilAqui = null

    const r = await completarEnDireccion(VALID_INPUT, 'es')

    expect(r.success && r.data.resultado).toBe('ok')
    expect(altaRpcCall()?.[1]).not.toMatchObject({ p_usuario_id: 'tutor-uid-guardado' })
  })
})

/**
 * Censo C (B1, 2026-11-26): lo mismo que en `invitarAlAlta`. Sin leer el prospecto, el curso o el aula, un
 * motivo falso; sin el vínculo previo, otro parentesco. Y el prospecto que no sale de la cola con el alta
 * hecha: antes, un `warn` y nada más (un segundo «Completar» crearía otro niño); ahora lo dice.
 */
describe('censo C: completar con una lectura caída, y el prospecto que no sale de la cola', () => {
  it.each(['lista_espera', 'rpc:curso_activo_de_centro', 'aulas_curso'])(
    'con %s caída: no da un motivo falso, y no da el alta',
    async (c) => {
      caida = c
      expect(await completarEnDireccion(VALID_INPUT, 'es')).toEqual({
        success: false,
        error: 'common.lectura_fallida',
      })
      expect(altaRpcCall()).toBeUndefined()
      expect(crearTutorSpy).not.toHaveBeenCalled()
    }
  )

  it('2.º hijo sin poder leer el vínculo previo: no hereda a ciegas, y no da el alta', async () => {
    prospectoTutorUsuarioId = 'tutor-uid-guardado'
    caida = 'service:vinculos_familiares'
    expect(await completarEnDireccion(VALID_INPUT, 'es')).toEqual({
      success: false,
      error: 'common.lectura_fallida',
    })
    expect(altaRpcCall()).toBeUndefined()
  })

  it('premisa: con el prospecto fuera de la cola, el resultado no lleva el aviso', async () => {
    const r = await completarEnDireccion(VALID_INPUT, 'es')
    expect(r.success && r.data).toEqual({ resultado: 'ok', ninoId: NINO, usuarioId: 'tutor-id' })
  })

  it.each([
    ['ok', 'cuenta nueva', (): void => {}],
    [
      'vinculado',
      'vinculado',
      (): void => {
        prospectoTutorUsuarioId = 'tutor-uid-guardado'
      },
    ],
    [
      'ok',
      'cuenta existente',
      (): void => {
        cuentaEmail = { id: 'de-otro-centro', email: 'tutor@nido.test' }
        rolesCuenta = [{ usuario_id: 'de-otro-centro' }]
        perfilAqui = null
      },
    ],
  ] as const)(
    '%s (%s) y el prospecto que no sale de la cola: lo dice (sigueEnCola), y va a Sentry',
    async (resultado, _camino, montar) => {
      const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
      montar()
      estadoUpdateError = CAIDA
      const r = await completarEnDireccion(VALID_INPUT, 'es')
      expect(r.success && r.data).toMatchObject({ resultado, sigueEnCola: true })
      expect(estadoUpdateSpy, 'premisa: intentó sacarlo').toHaveBeenCalledTimes(1)
      expect(error.mock.calls.map((c) => String(c[0]))).toContainEqual(
        expect.stringContaining('sacar el prospecto de la cola')
      )
      error.mockRestore()
    }
  )
})
