import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import es from '../../../../../messages/es.json'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const { SubirFondoDialog } = await import('../SubirFondoDialog')

/**
 * Subir un fondo es en dos pasos (decisión `2026-12-22-fondo-se-tapa-y-la-admin-ve-la-vista-previa.md`): la admin
 * ve la plantilla compuesta sobre el fichero y solo después puede guardarlo. Cambiar de fichero quita la vista.
 */

const P = es.plantillas_fondo.pantalla
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
const llamadas = () => fetchMock.mock.calls.map(([url]) => url.split('/').pop())

const pdf = () =>
  new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), {
    headers: { 'Content-Type': 'application/pdf' },
  })
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:vista'),
      revokeObjectURL: vi.fn(),
    })
  )
})
afterEach(() => vi.unstubAllGlobals())

function pintar() {
  render(
    <NextIntlClientProvider locale="es" messages={es}>
      <SubirFondoDialog
        locale="es"
        centroId="00000000-0000-4000-8000-0000000000c1"
        tipo="ficha"
        hayVigente={false}
      />
    </NextIntlClientProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: P.subir }))
  const fichero = new File([new Uint8Array([1, 2, 3])], 'ficha.pdf', { type: 'application/pdf' })
  fireEvent.change(screen.getByLabelText(P.fichero), { target: { files: [fichero] } })
}

describe('SubirFondoDialog', () => {
  it('sin ver la vista previa no se puede guardar', async () => {
    pintar()
    // Premisa: el diálogo está abierto, con el fichero elegido y el botón de la vista previa activo.
    expect(screen.getByRole('button', { name: P.ver_vista_previa })).toBeEnabled()
    expect(screen.queryByRole('button', { name: P.guardar_tras_ver })).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('vista la vista previa, guardar sube el mismo fichero', async () => {
    fetchMock.mockResolvedValueOnce(pdf()).mockResolvedValueOnce(json({ success: true }))
    pintar()
    fireEvent.click(screen.getByRole('button', { name: P.ver_vista_previa }))
    expect(await screen.findByTitle(P.vista_previa_titulo)).toHaveAttribute('src', 'blob:vista')
    expect(llamadas()).toEqual(['vista-previa'])

    fireEvent.click(screen.getByRole('button', { name: P.guardar_tras_ver }))
    await waitFor(() => expect(llamadas()).toEqual(['vista-previa', 'subir']))
    const [, subida] = fetchMock.mock.calls[1]!
    expect((subida?.body as FormData).get('file')).toBeInstanceOf(File)
  })

  it('otro fichero después de la vista previa obliga a verla otra vez', async () => {
    fetchMock.mockResolvedValueOnce(pdf())
    pintar()
    fireEvent.click(screen.getByRole('button', { name: P.ver_vista_previa }))
    await screen.findByRole('button', { name: P.guardar_tras_ver })
    const otro = new File([new Uint8Array([4])], 'otro.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText(P.fichero), { target: { files: [otro] } })
    expect(screen.queryByRole('button', { name: P.guardar_tras_ver })).toBeNull()
    expect(screen.queryByTitle(P.vista_previa_titulo)).toBeNull()
  })

  it('si la vista previa se rechaza, se lee el motivo y no se ofrece guardar', async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        {
          success: false,
          error: 'plantillas_fondo.errors.paginas',
          params: { esperadas: 2, recibidas: 1 },
        },
        400
      )
    )
    pintar()
    fireEvent.click(screen.getByRole('button', { name: P.ver_vista_previa }))
    expect(await screen.findByTestId('fondo-rechazo')).toHaveTextContent(
      'El fondo tiene que tener 2 páginas y el PDF que has subido tiene 1.'
    )
    expect(screen.queryByRole('button', { name: P.guardar_tras_ver })).toBeNull()
    expect(llamadas()).toEqual(['vista-previa'])
  })
})
