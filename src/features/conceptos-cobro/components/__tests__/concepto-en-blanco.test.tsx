import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * La forma (d) en el concepto de cobro (decisión de Jose del 2026-12-03): al CREAR, cobro o descuento, tipo de valor,
 * periodicidad, ámbito y aplicación salen SIN ELEGIR (antes: cobro, fijo, mensual, por niño y manual, y la columna
 * los rellenaba si no llegaban). Al EDITAR, lo guardado.
 */
const h = vi.hoisted(() => ({ crear: vi.fn() }))
vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((k: string) => k, { has: () => true }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/ui/select', () => import('@/test/mocks/select-nativo'))
vi.mock('../../actions/crear-concepto', () => ({ crearConcepto: h.crear }))
vi.mock('../../actions/actualizar-concepto', () => ({ actualizarConcepto: vi.fn() }))
vi.mock('../TarifasAnioEditor', () => ({ TarifasAnioEditor: () => null }))

const { ConceptoFormDialog } = await import('../ConceptoFormDialog')

const CAMPOS = [
  'concepto-signo',
  'concepto-tipo-valor',
  'concepto-tipo-concepto',
  'concepto-ambito',
]
const sel = (id: string) => screen.getByTestId(id) as HTMLSelectElement

function abrir(concepto: Parameters<typeof ConceptoFormDialog>[0]['concepto']) {
  render(
    <ConceptoFormDialog
      centroId="11111111-1111-4111-8111-111111111111"
      concepto={concepto}
      conceptos={[]}
      aniosNacimientoCentro={[]}
      tarifasConcepto={[]}
      trigger={<button>abrir</button>}
    />
  )
  fireEvent.click(screen.getByText('abrir'))
}

beforeEach(() => {
  h.crear.mockReset().mockResolvedValue({ success: true, data: { id: 'c-1' } })
})

describe('el concepto nuevo, en blanco', () => {
  it('los cinco salen sin elegir, con «elige»', () => {
    abrir(undefined)
    for (const id of [...CAMPOS, 'concepto-aplicacion']) {
      expect(sel(id).value, id).toBe('')
      expect(sel(id).selectedOptions[0]?.textContent, id).toBe('placeholder_elige')
    }
  })

  it('con solo el nombre, no se crea', async () => {
    abrir(undefined)
    fireEvent.change(screen.getByLabelText('fields.nombre'), { target: { value: 'Comedor' } })
    fireEvent.click(screen.getByText('save_new'))
    await waitFor(() =>
      expect(screen.getByText('conceptos_cobro.validation.tipo_valor_invalido')).toBeDefined()
    )
    expect(h.crear).not.toHaveBeenCalled()
  })

  it('al editar, enseña lo guardado (no se vacía lo que ya se eligió)', () => {
    abrir({
      id: 'c-1',
      nombre: 'Escolaridad',
      signo: 1,
      tipo_valor: 'fijo',
      tipo_concepto: 'mensual',
      ambito: 'nino',
      aplicacion: 'automatico',
      importe_centimos: 30000,
      porcentaje_bp: null,
      servicio: null,
      concepto_base_id: null,
      activo: true,
      tarifa_por_anio_nacimiento: false,
    } as unknown as Parameters<typeof ConceptoFormDialog>[0]['concepto'])
    expect(sel('concepto-signo').value).toBe('1')
    expect(sel('concepto-tipo-valor').value).toBe('fijo')
    expect(sel('concepto-tipo-concepto').value).toBe('mensual')
    expect(sel('concepto-ambito').value).toBe('nino')
    expect(sel('concepto-aplicacion').value).toBe('automatico')
  })
})
