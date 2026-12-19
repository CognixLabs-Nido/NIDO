import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Comedor y Siesta no leen un fallo como ausencia ni como regla (C, 2026-11-23, heredado del pase de comidas). Cada
 * lectura de la que depende lo que se pinta, si falla, hace que la pantalla no salga: ni «centro cerrado», ni una
 * lista sin lo ya apuntado (sobre la que un clic pisaría lo que nadie vio), ni a un ausente como presente. El MENÚ de
 * Comedor es la excepción, a propósito (decisión 2 del 2026-12-18: «nunca bloquea»): si no se lee, Comedor sale y lo
 * dice. Los sólidos van aparte (`comedor-solidos-no-se-suponen.test.tsx`), las alertas en
 * `fallo-no-es-sin-alergia.test.ts`.
 */

const NINO = '11111111-1111-4111-8111-111111111111'
const AULA = '22222222-2222-4222-8222-222222222222'
const FECHA = '2026-10-26'

type Resultado = { data: unknown; error: { message: string } | null }
let falla: string | null

function datosDe(nombre: string): unknown {
  switch (nombre) {
    case 'aulas':
      return { centro_id: 'centro' }
    case 'tipo_de_dia':
      return 'lectivo'
    case 'menu_del_dia_con_motivo':
      return { motivo: 'menu', menu: { id: 'menu', plantilla_id: 'plantilla', fecha: FECHA } }
    case 'matriculas':
      return [{ ninos: { id: NINO, nombre: 'Carla', apellidos: 'Demo', foto_url: null } }]
    case 'nino_toma_comida_solida':
      return true
    case 'agendas_diarias':
      return [{ id: 'agenda', nino_id: NINO }]
    case 'asistencias':
      return [{ nino_id: NINO, estado: 'ausente' }]
    case 'comidas':
      return [
        { agenda_id: 'agenda', momento: 'comida', cantidad: 'poco', descripcion: 'sin queso' },
      ]
    case 'suenos':
      return [{ agenda_id: 'agenda', cantidad: 'casi_toda', observaciones: null }]
    default:
      return []
  }
}

function consulta(nombre: string): unknown {
  const r = (): Resultado =>
    nombre === falla
      ? { data: null, error: { message: 'fallo' } }
      : { data: datosDe(nombre), error: null }
  const q: unknown = new Proxy(
    {},
    {
      get: (_, prop) =>
        prop === 'then' ? (resolve: (x: Resultado) => unknown) => resolve(r()) : () => q,
    }
  )
  return q
}

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ from: consulta, rpc: consulta }),
}))

const { getComedor } = await import('../get-comedor')
const { getSiesta } = await import('../get-siesta')

const COMUNES = ['aulas', 'tipo_de_dia', 'matriculas', 'agendas_diarias', 'asistencias'] as const

describe('Comedor no lee un fallo como ausencia ni como regla', () => {
  beforeEach(() => {
    falla = null
  })

  it('control: con todo leído, sale Carla, ausente, con lo apuntado de la comida, y el menú', async () => {
    const s = await getComedor(AULA, FECHA)
    if (s.kind !== 'listo') throw new Error(`premisa: estado listo, salió ${s.kind}`)
    expect(s.filas).toHaveLength(1)
    expect(s.filas[0]).toMatchObject({
      ausente: true,
      comidas: { comida: { cantidad: 'poco', comentario: 'sin queso' } },
    })
    expect(s.menu.kind).toBe('menu')
  })

  it.each([...COMUNES, 'comidas'])('si falla %s, Comedor no sale', async (lectura) => {
    falla = lectura
    await expect(getComedor(AULA, FECHA), `falla ${lectura}`).rejects.toThrow('fallo')
  })

  it.each(['menu_del_dia_con_motivo'])(
    'si falla %s, Comedor SALE con lo apuntado y dice que el menú no se leyó',
    async (lectura) => {
      falla = lectura
      const s = await getComedor(AULA, FECHA)
      if (s.kind !== 'listo') throw new Error(`estado: ${s.kind}`)
      expect(s.menu).toEqual({ kind: 'no_leido' })
      expect(s.filas[0]?.comidas.comida?.cantidad).toBe('poco')
    }
  )
})

describe('Siesta no lee un fallo como ausencia ni como regla', () => {
  beforeEach(() => {
    falla = null
  })

  it('control: con todo leído, sale Carla, ausente, con su siesta apuntada', async () => {
    const s = await getSiesta(AULA, FECHA)
    if (s.kind !== 'listo') throw new Error(`premisa: estado listo, salió ${s.kind}`)
    expect(s.filas).toHaveLength(1)
    expect(s.filas[0]).toMatchObject({
      ausente: true,
      siesta: { cantidad: 'casi_toda', comentario: null },
    })
  })

  it.each([...COMUNES, 'suenos'])('si falla %s, Siesta no sale', async (lectura) => {
    falla = lectura
    await expect(getSiesta(AULA, FECHA), `falla ${lectura}`).rejects.toThrow('fallo')
  })
})
