import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// La ficha del niño de la app (tramo 2; spec app-movil-familia.md, «Tests» y comportamiento 2): las puertas comunes,
// el cierre de la página (`accesoFamiliaNino`, el de verdad: aquí solo se doblan las consultas que llama), las
// secciones con su permiso y su «no se pudo leer», y la forma del dato. Con el `rutaDeLaApp` de verdad.

const m = vi.hoisted(() => ({
  estado: vi.fn(),
  alta: vi.fn(),
  ambito: vi.fn(),
  alcance: vi.fn(),
  nino: vi.fn(),
  vinculo: vi.fn(),
  esTutor: vi.fn(),
  medica: vi.fn(),
  ped: vi.fn(),
  imagen: vi.fn(),
  agenda: vi.fn(),
  ausencias: vi.fn(),
  recorrido: vi.fn(),
  lecturas: vi.fn(),
  foto: vi.fn(),
  campos: vi.fn(),
  menu: vi.fn(),
  firma: vi.fn(),
  matriculas: vi.fn(),
  consultas: [] as string[],
}))

const USUARIO = '00000000-0000-4000-8000-0000000000aa'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (tabla: string) => {
      const q = {
        select: () => q,
        eq: (col: string, v: string) => {
          m.consultas.push(`${tabla}.${col}=${v}`)
          return q
        },
        is: () => q,
        maybeSingle: () => m.vinculo(),
        // Solo la de las matrículas (el aviso de la ficha firmada) se espera sin `maybeSingle`.
        then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
          tabla === 'matriculas' ? Promise.resolve(m.matriculas()).then(ok, ko) : ok(q),
      }
      return q
    },
  }),
}))
vi.mock('@/features/auth/lib/leer-usuario', () => ({
  usuarioOLanza: async () => ({ id: USUARIO }),
}))
vi.mock('@/features/auth/lib/acuse-de-la-cuenta', () => ({ acusesQueFaltan: async () => [] }))
vi.mock('@/features/centros/contexto/get-contexto-centro', () => ({ getEstadoCentro: m.estado }))
vi.mock('@/features/alta/lib/gate-familia', async (original) => ({
  ...(await original<typeof import('@/features/alta/lib/gate-familia')>()),
  estadoAltaFamilia: m.alta,
}))
vi.mock('@/features/centros/contexto/ambito-familiar', async (original) => ({
  ...(await original<typeof import('@/features/centros/contexto/ambito-familiar')>()),
  ambitoFamiliar: m.ambito,
}))
vi.mock('@/features/centros/contexto/alcance-como-familia', async (original) => ({
  ...(await original<typeof import('@/features/centros/contexto/alcance-como-familia')>()),
  alcanceComoFamilia: m.alcance,
}))
vi.mock('@/features/ninos/queries/get-ninos', () => ({
  getNinoById: m.nino,
  leerInfoMedicaParaEditar: m.medica,
}))
vi.mock('@/features/alta/lib/ficha-firmada', () => ({ leerEstadoFirmaFicha: m.firma }))
vi.mock('@/features/ninos/lib/es-tutor-legal', () => ({ esTutorLegalDe: m.esTutor }))
vi.mock('@/features/datos-pedagogicos/queries/get-datos-pedagogicos', () => ({
  getDatosPedagogicos: m.ped,
}))
vi.mock('@/features/ninos/queries/get-estado-imagen-nino', () => ({
  getEstadoImagenNino: m.imagen,
}))
vi.mock('@/features/agenda-diaria/queries/get-agenda-del-dia', () => ({
  getAgendaDelDia: m.agenda,
}))
vi.mock('@/features/ausencias/queries/get-ausencias-nino', () => ({
  getAusenciasNino: m.ausencias,
}))
vi.mock('@/features/ninos/queries/get-recorrido-familia', () => ({
  getRecorridoNinoFamilia: m.recorrido,
}))
vi.mock('@/features/ninos/queries/get-lecturas-ficha-medica', () => ({
  getLecturasFichaMedica: m.lecturas,
}))
vi.mock('@/features/ninos/queries/get-foto-nino', () => ({ firmarFotoNino: m.foto }))
vi.mock('@/features/ninos/lib/campos-ficha-familia', () => ({ leerCamposAltaFicha: m.campos }))
vi.mock('@/features/menus/queries/get-menu-del-dia', () => ({ getMenuDelDia: m.menu }))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const ruta = await import('@/app/api/app/v1/familia/nino/[id]/route')

const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const OTRO_CENTRO = '00000000-0000-4000-8000-0000000000c2'
const HIJO = '00000000-0000-4000-8000-0000000000e1'
const ALUMNO = '00000000-0000-4000-8000-0000000000e2'
type Rol = 'admin' | 'profe' | 'tutor_legal' | 'autorizado'
const activo = (roles: Rol[], rolActivo: Rol = roles[0]!) => ({
  tipo: 'activo',
  contexto: {
    centroId: CENTRO,
    rol: roles[0],
    roles,
    rolActivo,
    esResponsable: roles.includes('admin'),
    esSuperusuario: false,
  },
})
const falla = () => Promise.reject(new LecturaFallida('prueba', { message: 'x' }))
const pedir = (id: string, query = '') =>
  ruta.GET(
    new Request(`http://nido.test/api/app/v1/familia/nino/${id}${query}`, {
      headers: { authorization: 'Bearer token.de.prueba.de-la-app-movil' },
    }),
    { params: Promise.resolve({ id }) }
  )
async function cuerpo(r: Response) {
  return (await r.json()) as { success: boolean; data?: Record<string, unknown>; error?: string }
}
const ninoDe = (id: string, centro = CENTRO) => ({
  id,
  centro_id: centro,
  nombre: 'Niño Demo',
  apellidos: 'Pruebas',
  primer_apellido: 'Pruebas',
  segundo_apellido: null,
  fecha_nacimiento: '2025-03-01',
  sexo: null,
  nacionalidad: 'ES',
  idioma_principal: 'es',
  lugar_nacimiento: 'Valencia',
  puede_aparecer_en_fotos: true,
  requiere_ambos_firmantes: false,
  foto_url: `${CENTRO}/${id}/foto.jpg`,
  deleted_at: null,
})
const AGENDA = { cabecera: null, comidas: [], biberones: [], suenos: [], deposiciones: [] }
const IMAGEN = {
  visible: true,
  hayVigente: true,
  miVigente: true,
  miNo: false,
  hayOposicion: false,
}

beforeEach(() => {
  for (const f of Object.values(m)) if (typeof f === 'function') f.mockReset()
  m.consultas = []
  m.estado.mockResolvedValue(activo(['tutor_legal']))
  m.alta.mockResolvedValue({ ninosEnAlta: [], hayNinoActivo: true })
  m.ambito.mockResolvedValue({ centroId: CENTRO, hijos: [] })
  m.alcance.mockResolvedValue(null)
  m.nino.mockImplementation(async (id: string) => ninoDe(id))
  m.vinculo.mockResolvedValue({
    data: { permisos: { puede_ver_agenda: true, puede_reportar_ausencias: true } },
    error: null,
  })
  m.esTutor.mockResolvedValue(true)
  m.medica.mockResolvedValue({ leida: true, ficha: null })
  m.ped.mockResolvedValue({ leidos: true, datos: null })
  m.imagen.mockResolvedValue(IMAGEN)
  m.agenda.mockResolvedValue(AGENDA)
  m.ausencias.mockResolvedValue([])
  m.recorrido.mockResolvedValue([])
  m.lecturas.mockResolvedValue({ tipo: 'ok', lecturas: [] })
  m.foto.mockResolvedValue({ url: 'https://firmada/o', urlMiniatura: 'https://firmada/t' })
  m.campos.mockResolvedValue({ lugar_nacimiento: 'Valencia', dni: '12345678Z' })
  m.menu.mockResolvedValue({ kind: 'dia_sin_menu' })
  m.firma.mockResolvedValue({ ok: true, data: { firmada: false, vigente: false } })
  m.matriculas.mockResolvedValue({ data: [{ estado: 'activa' }], error: null })
})

describe('las puertas comunes de familia/nino/[id]', () => {
  it('sin token, 401 app.sin_sesion, sin leer nada', async () => {
    const r = await ruta.GET(new Request('http://nido.test/api/app/v1/familia/nino/x'), {
      params: Promise.resolve({ id: HIJO }),
    })
    expect(r.status).toBe(401)
    expect((await cuerpo(r)).error).toBe('app.sin_sesion')
    expect(m.estado).not.toHaveBeenCalled()
    expect(m.nino).not.toHaveBeenCalled()
  })

  it('sin centro activo, 409 app.elegir_centro', async () => {
    m.estado.mockResolvedValue({ tipo: 'sin_centro' })
    const r = await pedir(HIJO)
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.elegir_centro')
    expect(m.nino).not.toHaveBeenCalled()
  })

  it('Dirección, y la profesora-madre con el perfil de profesora, 403 app.otra_area, sin leer al niño', async () => {
    for (const estado of [activo(['admin']), activo(['profe', 'tutor_legal'], 'profe')]) {
      m.estado.mockResolvedValue(estado)
      const r = await pedir(HIJO)
      expect(r.status).toBe(403)
      expect((await cuerpo(r)).error).toBe('app.otra_area')
    }
    expect(m.nino).not.toHaveBeenCalled()
  })

  it('el tutor legal sin hijo activo y con uno en alta, 409 app.alta_pendiente', async () => {
    m.alta.mockResolvedValue({ ninosEnAlta: [HIJO], hayNinoActivo: false })
    const r = await pedir(HIJO)
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.alta_pendiente')
    expect(m.nino).not.toHaveBeenCalled()
  })

  it('si una lectura cae (el niño, el vínculo o es_tutor_legal_de), 503 common.lectura_fallida', async () => {
    for (const romper of [
      () => m.nino.mockImplementation(falla),
      () => m.vinculo.mockResolvedValue({ data: null, error: { message: 'x' } }),
      () => m.esTutor.mockImplementation(falla),
    ]) {
      m.nino.mockImplementation(async (id: string) => ninoDe(id))
      m.vinculo.mockResolvedValue({ data: { permisos: {} }, error: null })
      m.esTutor.mockResolvedValue(true)
      romper()
      const r = await pedir(HIJO)
      expect(r.status).toBe(503)
      expect((await cuerpo(r)).error).toBe('common.lectura_fallida')
    }
  })
})

describe('el cierre de la ficha (accesoFamiliaNino)', () => {
  it('su hijo se abre (la premisa: con el alcance de la profesora-madre, el hijo SÍ está en él)', async () => {
    m.estado.mockResolvedValue(activo(['profe', 'tutor_legal'], 'tutor_legal'))
    m.alcance.mockResolvedValue({ centroId: CENTRO, hijos: new Set([HIJO]), aulas: new Set() })
    const r = await pedir(HIJO)
    expect(r.status).toBe(200)
    expect((await cuerpo(r)).data?.estado).toBe('ficha')
  })

  it('con el perfil de familia de la profesora-madre, la ficha de un alumno que la RLS le deja leer no se abre: 404, sin leer nada más', async () => {
    m.estado.mockResolvedValue(activo(['profe', 'tutor_legal'], 'tutor_legal'))
    m.alcance.mockResolvedValue({ centroId: CENTRO, hijos: new Set([HIJO]), aulas: new Set() })
    const r = await pedir(ALUMNO)
    // La premisa: la fila del alumno sí se leyó (la RLS se la da como profe).
    expect(m.nino).toHaveBeenCalledWith(ALUMNO)
    expect(r.status).toBe(404)
    expect((await cuerpo(r)).error).toBe('app.no_encontrado')
    expect(m.vinculo).not.toHaveBeenCalled()
    expect(m.medica).not.toHaveBeenCalled()
    expect(m.foto).not.toHaveBeenCalled()
  })

  it('un niño que no existe (o que la RLS no le deja ver), 404', async () => {
    m.nino.mockResolvedValue(null)
    const r = await pedir(HIJO)
    expect(r.status).toBe(404)
    expect((await cuerpo(r)).error).toBe('app.no_encontrado')
    expect(m.medica).not.toHaveBeenCalled()
  })

  it('su hijo de otro centro, 404, sin leer sus secciones', async () => {
    m.nino.mockImplementation(async (id: string) => ninoDe(id, OTRO_CENTRO))
    const r = await pedir(HIJO)
    expect(r.status).toBe(404)
    expect(m.vinculo).not.toHaveBeenCalled()
    expect(m.medica).not.toHaveBeenCalled()
  })

  it('con el alta de ESTE hijo en curso (y otro hijo activo), su nombre y `en_alta`, sin leer la ficha médica', async () => {
    m.alta.mockResolvedValue({ ninosEnAlta: [HIJO], hayNinoActivo: true })
    const r = await pedir(HIJO)
    expect(r.status).toBe(200)
    expect((await cuerpo(r)).data).toEqual({
      estado: 'en_alta',
      nino: { id: HIJO, nombre: 'Niño Demo' },
    })
    expect(m.medica).not.toHaveBeenCalled()
  })

  it('los permisos salen del vínculo de quien mira con ESTE niño', async () => {
    await pedir(HIJO)
    expect(m.consultas.filter((c) => c.startsWith('vinculos_familiares.'))).toEqual([
      `vinculos_familiares.usuario_id=${USUARIO}`,
      `vinculos_familiares.nino_id=${HIJO}`,
    ])
  })
})

describe('lo que la web decide al pintar, decidido en el servidor', () => {
  it('el idioma principal: su endónimo, y el centinela de la purga como «—»', async () => {
    expect(
      ((await cuerpo(await pedir(HIJO))).data!.nino as { idioma_principal: string })
        .idioma_principal
    ).toBe('Español')
    m.nino.mockImplementation(async (id: string) => ({ ...ninoDe(id), idioma_principal: 'zz' }))
    expect(
      ((await cuerpo(await pedir(HIJO))).data!.nino as { idioma_principal: string })
        .idioma_principal
    ).toBe('—')
  })

  it('los idiomas de casa, sin el centinela de la purga', async () => {
    m.ped.mockResolvedValue({
      leidos: true,
      datos: { nino_id: HIJO, idiomas_casa: ['es', 'zz', 'ar'] },
    })
    const d = (await cuerpo(await pedir(HIJO))).data!
    expect(d.pedagogicos).toEqual({
      leidos: true,
      datos: { nino_id: HIJO, idiomas_casa: ['es', 'ar'] },
    })
  })

  it('el recorrido: por curso, el más reciente primero, sin las altas a medias y con su etiqueta', async () => {
    const tramo = (
      id: string,
      curso: string,
      inicio: string,
      estado: string,
      fecha_baja: string | null
    ) => ({
      id,
      aula_nombre: `Aula ${id}`,
      curso_id: curso,
      curso_nombre: `Curso ${curso}`,
      curso_fecha_inicio: inicio,
      fecha_alta: inicio,
      fecha_baja,
      estado,
    })
    m.recorrido.mockResolvedValue([
      tramo('t1', 'c1', '2025-09-01', 'baja', '2026-06-30'),
      tramo('t2', 'c2', '2026-09-01', 'activa', null),
      tramo('t3', 'c2', '2026-09-01', 'pendiente', null),
    ])
    const d = (await cuerpo(await pedir(HIJO))).data!
    expect(d.recorrido).toEqual([
      {
        curso_id: 'c2',
        curso_nombre: 'Curso c2',
        tramos: [
          {
            id: 't2',
            aula_nombre: 'Aula t2',
            fecha_alta: '2026-09-01',
            fecha_baja: null,
            etiqueta: 'en_curso',
          },
        ],
      },
      {
        curso_id: 'c1',
        curso_nombre: 'Curso c1',
        tramos: [
          {
            id: 't1',
            aula_nombre: 'Aula t1',
            fecha_alta: '2025-09-01',
            fecha_baja: '2026-06-30',
            etiqueta: 'terminado',
          },
        ],
      },
    ])
  })
})

describe('las secciones de la ficha', () => {
  it('el tutor legal: la forma del dato, con cada sección', async () => {
    const r = await pedir(HIJO, '?fecha=2027-01-04')
    expect(r.status).toBe(200)
    const d = (await cuerpo(r)).data!
    expect(d).toMatchObject({
      estado: 'ficha',
      fecha: '2027-01-04',
      nino: { id: HIJO, nombre: 'Niño Demo', apellidos: 'Pruebas', puede_aparecer_en_fotos: true },
      permisos: { puede_ver_agenda: true, puede_reportar_ausencias: true },
      esTutorLegal: true,
      foto: { url: 'https://firmada/o', urlMiniatura: 'https://firmada/t' },
      camposAlta: { lugar_nacimiento: 'Valencia', dni: '12345678Z' },
      medica: { leida: true, ficha: null },
      pedagogicos: { leidos: true, datos: null },
      estadoImagen: IMAGEN,
      agenda: AGENDA,
      menu: { kind: 'dia_sin_menu' },
      ausencias: [],
      recorrido: [],
      lecturas: { tipo: 'ok', lecturas: [] },
    })
    // La ruta de la foto en Storage no viaja: solo los enlaces firmados.
    expect(JSON.stringify(d)).not.toContain('foto.jpg')
    expect(m.agenda).toHaveBeenCalledWith(HIJO, '2027-01-04')
    expect(m.menu).toHaveBeenCalledWith(CENTRO, '2027-01-04')
    expect(m.medica).toHaveBeenCalledWith(HIJO, 'ficha')
  })

  it('sin fecha, o mal formada, la agenda es la de hoy en Madrid', async () => {
    await pedir(HIJO, '?fecha=ayer')
    const [, fecha] = m.agenda.mock.calls[0]!
    expect(fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(fecha).not.toBe('ayer')
  })

  it('el autorizado (no tutor legal): ni imagen, ni recorrido, ni quién ha leído la ficha médica', async () => {
    m.esTutor.mockResolvedValue(false)
    const d = (await cuerpo(await pedir(HIJO))).data!
    expect(d.esTutorLegal).toBe(false)
    expect(d.estadoImagen).toBeNull()
    expect(d.recorrido).toBeNull()
    expect(d.lecturas).toBeNull()
    expect(m.imagen).not.toHaveBeenCalled()
    expect(m.recorrido).not.toHaveBeenCalled()
    expect(m.lecturas).not.toHaveBeenCalled()
    expect(m.campos).toHaveBeenCalledWith(expect.anything(), HIJO, false)
  })

  it('sin `puede_ver_agenda`, ni la agenda, ni el menú, ni las ausencias se leen', async () => {
    m.vinculo.mockResolvedValue({ data: { permisos: {} }, error: null })
    const d = (await cuerpo(await pedir(HIJO))).data!
    expect(d.agenda).toBeNull()
    expect(d.menu).toBeNull()
    expect(d.ausencias).toEqual([])
    expect(m.agenda).not.toHaveBeenCalled()
    expect(m.menu).not.toHaveBeenCalled()
    expect(m.ausencias).not.toHaveBeenCalled()
  })

  it('la agenda, el menú, las ausencias y la foto que no se leen son `null`, y la ficha sigue (200)', async () => {
    m.agenda.mockImplementation(falla)
    m.menu.mockImplementation(falla)
    m.ausencias.mockImplementation(falla)
    m.foto.mockImplementation(falla)
    const r = await pedir(HIJO)
    expect(r.status).toBe(200)
    const d = (await cuerpo(r)).data!
    expect(d.agenda).toBeNull()
    expect(d.menu).toBeNull()
    expect(d.ausencias).toBeNull()
    expect(d.foto).toBeNull()
    // El ancla: lo que sí se leyó llega.
    expect(d.medica).toEqual({ leida: true, ficha: null })
  })

  it('la ficha médica y los pedagógicos que no se leen llegan con su bandera (`leida: false`, `leidos: false`), no como «no hay»', async () => {
    m.medica.mockResolvedValue({ leida: false, bloqueadaDesde: null })
    m.ped.mockResolvedValue({ leidos: false })
    const d = (await cuerpo(await pedir(HIJO))).data!
    expect(d.medica).toEqual({ leida: false, bloqueadaDesde: null })
    expect(d.pedagogicos).toEqual({ leidos: false })
  })

  it('la ficha médica se lee la última de lo que puede parar: con el permiso de imagen caído, 503 y la ficha médica sin leer (ni su lectura registrada)', async () => {
    m.imagen.mockImplementation(falla)
    const r = await pedir(HIJO)
    expect(r.status).toBe(503)
    // La premisa: lo de antes sí se leyó.
    expect(m.ped).toHaveBeenCalled()
    expect(m.medica).not.toHaveBeenCalled()
  })
})

describe('el aviso antes de editar la ficha médica con la ficha del alta firmada (firmaFichaFamilia, el de la página)', () => {
  const FIRMADA = { ok: true, data: { firmada: true, vigente: true } }

  it('en `lista` y con la firma vigente, `avisoFirma: true`; en `activa`, sin firma vigente o sin leerla, no', async () => {
    m.firma.mockResolvedValue(FIRMADA)
    m.matriculas.mockResolvedValue({ data: [{ estado: 'lista' }], error: null })
    expect((await cuerpo(await pedir(HIJO))).data?.avisoFirma).toBe(true)

    for (const [firma, estado] of [
      [FIRMADA, 'activa'],
      [{ ok: true, data: { firmada: true, vigente: false } }, 'lista'],
      [{ ok: false, error: 'alta.firma.errors.leer' }, 'lista'],
    ] as const) {
      m.firma.mockResolvedValue(firma)
      m.matriculas.mockResolvedValue({ data: [{ estado }], error: null })
      const r = await pedir(HIJO)
      expect(r.status).toBe(200)
      expect((await cuerpo(r)).data?.avisoFirma).toBe(false)
    }
  })

  it('al autorizado no se le pregunta por la firma: sin aviso', async () => {
    m.esTutor.mockResolvedValue(false)
    m.firma.mockResolvedValue(FIRMADA)
    m.matriculas.mockResolvedValue({ data: [{ estado: 'lista' }], error: null })
    const r = await pedir(HIJO)
    expect((await cuerpo(r)).data?.avisoFirma).toBe(false)
    expect(m.firma).not.toHaveBeenCalled()
    expect(m.matriculas).not.toHaveBeenCalled()
  })

  it('si la matrícula no se lee, 503, y antes de leer la ficha médica (que deja su lectura registrada)', async () => {
    m.matriculas.mockResolvedValue({ data: null, error: { message: 'x' } })
    const r = await pedir(HIJO)
    // La premisa: se llegó a preguntar por la matrícula.
    expect(m.matriculas).toHaveBeenCalled()
    expect(r.status).toBe(503)
    expect((await cuerpo(r)).error).toBe('common.lectura_fallida')
    expect(m.medica).not.toHaveBeenCalled()
  })
})
