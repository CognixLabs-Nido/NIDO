import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ProspectoListItem } from '../../queries/get-lista-espera'
import { ListaEsperaPanel } from '../ListaEsperaPanel'

/**
 * Admisiones, decisiones del 2026-12-19: Jose preguntó «¿Dónde se realizan las altas?» porque los cuatro
 * iconos de la fila no decían nada. Cada acción lleva su texto a la vista (no solo un `aria-label` o un
 * `title`, que en una tablet no se ve), y las dos que dan de alta no se parecen. La columna del
 * nacimiento enseña el año en grande y la fecha completa debajo. Fixtures ficticios.
 */
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => '/es/admin/admisiones',
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('../../actions/invitar-al-alta', () => ({ invitarAlAlta: vi.fn() }))
vi.mock('../../actions/completar-direccion', () => ({ completarEnDireccion: vi.fn() }))
vi.mock('../../actions/descartar-prospecto', () => ({ descartarProspecto: vi.fn() }))
vi.mock('../../actions/reordenar-lista-espera', () => ({ reordenarListaEspera: vi.fn() }))
vi.mock('../../actions/crear-prospecto', () => ({ crearProspecto: vi.fn() }))
vi.mock('../../actions/editar-prospecto', () => ({ editarProspecto: vi.fn() }))
vi.mock('../../actions/resolver-tutor', () => ({ resolverTutorParaProspecto: vi.fn() }))

const BASE: ProspectoListItem = {
  id: 'p-1',
  nombre_nino: 'Niño Demo 1',
  apellidos_nino: 'Pruebas',
  primer_apellido_nino: 'Pruebas',
  segundo_apellido_nino: null,
  fecha_nacimiento: '2024-03-05',
  telefono_tutor: null,
  email_tutor: 'tutor@nido.test',
  nota: null,
  posicion: 1,
  estado: 'en_espera',
  tutor_usuario_id: null,
  nino_id: null,
  estado_matricula: null,
  necesita_parentesco: false,
}

function pintar(prospectos: ProspectoListItem[]) {
  render(
    <ListaEsperaPanel
      cursos={[{ id: 'curso-1', nombre: '2026-27' }]}
      cursoSeleccionadoId="curso-1"
      prospectos={prospectos}
      aulas={[{ aulaId: 'a-1', nombre: 'Aula 1-2', capacidad: 12, ocupacion: 3 }]}
      locale="es"
    />
  )
}

function filaDe(nombre: string): HTMLElement {
  return screen.getByText(nombre).closest('tr') as HTMLElement
}

describe('Admisiones · cada acción dice lo que hace con palabras', () => {
  it('fila en espera: las cuatro acciones llevan su texto a la vista', () => {
    pintar([BASE])
    const fila = filaDe('Niño Demo 1')
    // Premisa: la fila está en espera, que es la que ofrece las cuatro.
    expect(within(fila).getByText('estados.en_espera')).toBeInTheDocument()

    for (const accion of ['invitar', 'completar', 'editar', 'borrar']) {
      const boton = within(fila).getByRole('button', { name: accion })
      // El nombre sale del texto que se ve, no de un aria-label ni de un title.
      expect(boton).toHaveTextContent(accion)
      expect(boton).not.toHaveAttribute('aria-label')
      expect(boton).not.toHaveAttribute('title')
    }
  })

  it('las dos que dan de alta no se parecen: ni el texto ni el aspecto', () => {
    pintar([BASE])
    const fila = filaDe('Niño Demo 1')
    const invitar = within(fila).getByRole('button', { name: 'invitar' })
    const completar = within(fila).getByRole('button', { name: 'completar' })
    expect(invitar.textContent).not.toBe(completar.textContent)
    expect(invitar.className).not.toBe(completar.className)
  })

  it('fila con el alta a medio validar: «Reanudar alta» y «Ver ficha», también con texto', () => {
    pintar([{ ...BASE, estado: 'invitado', nino_id: 'n-1', estado_matricula: 'lista' }])
    const fila = filaDe('Niño Demo 1')
    // Premisa: es la fila pendiente de validar, la que ofrece las dos.
    expect(within(fila).getByText('estados.pendiente_validar')).toBeInTheDocument()
    for (const accion of ['reanudar', 'ver_ficha']) {
      const enlace = within(fila).getByRole('link', { name: accion })
      expect(enlace).toHaveTextContent(accion)
      expect(enlace).not.toHaveAttribute('aria-label')
    }
  })
})

describe('Admisiones · la columna «Año de nacimiento»', () => {
  it('el año en grande y en negrita, y la fecha completa debajo', () => {
    pintar([BASE])
    expect(screen.getByRole('columnheader', { name: 'fields.anio_nacimiento' })).toBeInTheDocument()
    const fila = filaDe('Niño Demo 1')
    const anio = within(fila).getByText('2024')
    expect(anio).toHaveClass('font-bold')
    const completa = within(fila).getByText('5 mar 2024')
    // La fecha completa va debajo del año, en la misma celda.
    expect(anio.closest('td')).toBe(completa.closest('td'))
    expect(anio.compareDocumentPosition(completa) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('sin fecha, «—»', () => {
    pintar([{ ...BASE, fecha_nacimiento: null }])
    const fila = filaDe('Niño Demo 1')
    expect(within(fila).getByText('—')).toBeInTheDocument()
  })
})

describe('Admisiones · «Rellenar el alta en su nombre» dice lo que le llega al tutor', () => {
  it('los tres casos, también el del correo a quien ya tiene cuenta en NIDO', () => {
    pintar([BASE])
    fireEvent.click(within(filaDe('Niño Demo 1')).getByRole('button', { name: 'completar' }))
    const dialogo = screen.getByRole('dialog')
    // Premisa: es el diálogo de rellenar el alta, no el de invitar.
    expect(within(dialogo).getByText('completar_dialog.title')).toBeInTheDocument()
    expect(within(dialogo).getByText('completar_dialog.casos.sin_cuenta')).toBeInTheDocument()
    expect(
      within(dialogo).getByText('completar_dialog.casos.cuenta_en_otro_centro')
    ).toBeInTheDocument()
    expect(
      within(dialogo).getByText('completar_dialog.casos.familia_del_centro')
    ).toBeInTheDocument()
  })
})
