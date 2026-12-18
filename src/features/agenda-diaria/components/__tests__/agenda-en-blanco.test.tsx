import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Forma 4 del censo C (decisión de Jose del 2026-11-25: «ningún campo del que dependa algo viene
 * preseleccionado»; PR del 2026-12-03). La agenda en una pantalla (decisiones del 2026-12-18) cambia los
 * desplegables por botones de un clic que guardan al pulsar, y la regla sigue: nada sale elegido, y lo que la
 * profe no ha elegido no se apunta. Un botón elegido lleva `aria-pressed="true"`.
 */
const h = vi.hoisted(() => ({
  upsertComida: vi.fn(),
  upsertSueno: vi.fn(),
  upsertDeposicion: vi.fn(),
  upsertBiberon: vi.fn(),
  toastError: vi.fn(),
}))
vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: h.toastError } }))
vi.mock('../../actions/upsert-comida', () => ({ upsertComida: h.upsertComida }))
vi.mock('../../actions/upsert-sueno', () => ({ upsertSueno: h.upsertSueno }))
vi.mock('../../actions/upsert-deposicion', () => ({ upsertDeposicion: h.upsertDeposicion }))
vi.mock('../../actions/upsert-biberon', () => ({ upsertBiberon: h.upsertBiberon }))
vi.mock('../BotonMarcarErroneo', () => ({ BotonMarcarErroneo: () => null }))

const { SeccionComidas, MOMENTOS } = await import('../SeccionComidas')
const { SeccionSiesta } = await import('../SeccionSiesta')
const { SeccionDeposiciones } = await import('../SeccionDeposiciones')
const { SeccionBiberones } = await import('../SeccionBiberones')

const boton = (id: string) => screen.getByTestId(id) as HTMLButtonElement
const elegidos = (grupo: string) =>
  Array.from(screen.getByTestId(grupo).querySelectorAll('button')).filter(
    (b) => b.getAttribute('aria-pressed') === 'true'
  )
const OK = { success: true, data: { id: 'fila-1' } }

beforeEach(() => {
  for (const f of [h.upsertComida, h.upsertSueno, h.upsertDeposicion, h.upsertBiberon])
    f.mockReset().mockResolvedValue(OK)
  h.toastError.mockReset()
})

describe('las comidas, en blanco', () => {
  beforeEach(() => {
    render(<SeccionComidas ninoId="n-1" fecha="2026-12-18" comidas={[]} diaCerrado={false} />)
  })

  it('los cuatro momentos salen sin ninguna cantidad elegida, y el comentario no se puede escribir', () => {
    expect(MOMENTOS).toEqual(['desayuno', 'media_manana', 'comida', 'merienda'])
    for (const m of MOMENTOS) {
      expect(screen.getByTestId(`comida-${m}`).querySelectorAll('button')).toHaveLength(5)
      expect(elegidos(`comida-${m}`)).toHaveLength(0)
      expect((screen.getByTestId(`comentario-comida-${m}`) as HTMLInputElement).disabled).toBe(true)
    }
    expect(h.upsertComida).not.toHaveBeenCalled()
  })

  it('un clic guarda ese momento con esa cantidad, y queda marcado', async () => {
    fireEvent.click(boton('comida-merienda-poco'))
    await waitFor(() => expect(h.upsertComida).toHaveBeenCalledTimes(1))
    expect(h.upsertComida.mock.calls[0]![2]).toEqual({
      momento: 'merienda',
      cantidad: 'poco',
      descripcion: null,
    })
    expect(elegidos('comida-merienda').map((b) => b.dataset.testid)).toEqual([
      'comida-merienda-poco',
    ])
    expect(elegidos('comida-desayuno')).toHaveLength(0)
  })

  it('si la base dice que no, se avisa y no se deja marcado lo que no se guardó', async () => {
    h.upsertComida.mockResolvedValue({ success: false, error: 'agenda.errors.guardar_fallo' })
    fireEvent.click(boton('comida-comida-todo'))
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('agenda.errors.guardar_fallo'))
    expect(elegidos('comida-comida')).toHaveLength(0)
  })
})

describe('la siesta, en blanco', () => {
  it('sale sin cantidad elegida, y un clic la guarda sin horas', async () => {
    render(<SeccionSiesta ninoId="n-1" fecha="2026-12-18" siesta={null} diaCerrado={false} />)
    expect(screen.getByTestId('siesta').querySelectorAll('button')).toHaveLength(5)
    expect(elegidos('siesta')).toHaveLength(0)
    fireEvent.click(boton('siesta-media_siesta'))
    await waitFor(() => expect(h.upsertSueno).toHaveBeenCalledTimes(1))
    expect(h.upsertSueno.mock.calls[0]![2]).toEqual({
      cantidad: 'media_siesta',
      hora_inicio: null,
      hora_fin: null,
      observaciones: null,
    })
  })
})

describe('el pañal, en blanco', () => {
  beforeEach(() => {
    render(
      <SeccionDeposiciones ninoId="n-1" fecha="2026-12-18" deposiciones={[]} diaCerrado={false} />
    )
  })

  it('sin tipo elegido, la cantidad no se puede pulsar', () => {
    expect(elegidos('deposicion-tipo')).toHaveLength(0)
    expect(boton('deposicion-cantidad-normal').disabled).toBe(true)
  })

  it('caca sin consistencia elegida: no se apunta (no se guarda una «normal» que nadie miró)', () => {
    fireEvent.click(boton('deposicion-tipo-caca'))
    expect(elegidos('deposicion-consistencia')).toHaveLength(0)
    expect(boton('deposicion-cantidad-poca').disabled).toBe(true)
    fireEvent.click(boton('deposicion-cantidad-poca'))
    expect(h.upsertDeposicion).not.toHaveBeenCalled()
  })

  it('con todo elegido, el clic en la cantidad guarda lo elegido a la hora de ahora', async () => {
    fireEvent.click(boton('deposicion-tipo-caca'))
    fireEvent.click(boton('deposicion-consistencia-diarrea'))
    fireEvent.click(boton('deposicion-cantidad-mucha'))
    await waitFor(() => expect(h.upsertDeposicion).toHaveBeenCalledTimes(1))
    expect(h.upsertDeposicion.mock.calls[0]![2]).toMatchObject({
      tipo: 'caca',
      consistencia: 'diarrea',
      cantidad: 'mucha',
    })
    expect(h.upsertDeposicion.mock.calls[0]![2].hora).toMatch(/^\d{2}:\d{2}$/)
  })

  it('solo pipí: sin consistencia, se guarda', async () => {
    fireEvent.click(boton('deposicion-tipo-pipi'))
    fireEvent.click(boton('deposicion-cantidad-normal'))
    await waitFor(() => expect(h.upsertDeposicion).toHaveBeenCalledTimes(1))
    expect(h.upsertDeposicion.mock.calls[0]![2]).toMatchObject({ tipo: 'pipi', consistencia: null })
  })
})

/**
 * El biberón (PR 2, 2026-12-03): arrancaba en 120 ml de fórmula «tomado entero», y la columna ponía `true` si no
 * llegaba nada. Ahora el tipo y si se lo tomó entero se eligen antes, y el clic en los ml lo apunta.
 */
describe('el biberón, en blanco', () => {
  beforeEach(() => {
    render(<SeccionBiberones ninoId="n-1" fecha="2026-12-18" biberones={[]} diaCerrado={false} />)
  })

  it('tipo y «entero» salen sin elegir, y los ml no se pueden pulsar', () => {
    expect(elegidos('biberon-tipo')).toHaveLength(0)
    expect(elegidos('biberon-entero')).toHaveLength(0)
    expect(boton('biberon-ml-120').disabled).toBe(true)
  })

  it('sin decir si se lo tomó entero, tampoco', () => {
    fireEvent.click(boton('biberon-tipo-materna'))
    expect(boton('biberon-ml-120').disabled).toBe(true)
  })

  it('con todo elegido, guarda lo elegido: también el «no»', async () => {
    fireEvent.click(boton('biberon-tipo-materna'))
    fireEvent.click(boton('biberon-entero-no'))
    fireEvent.click(boton('biberon-ml-90'))
    await waitFor(() => expect(h.upsertBiberon).toHaveBeenCalledTimes(1))
    expect(h.upsertBiberon.mock.calls[0]![2]).toMatchObject({
      cantidad_ml: 90,
      tipo: 'materna',
      tomado_completo: false,
    })
  })
})
