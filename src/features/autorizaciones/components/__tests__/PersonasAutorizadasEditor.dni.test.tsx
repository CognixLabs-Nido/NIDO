import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

/**
 * La foto del DNI de una persona (F10-3) se ve como adjuntada porque lo está (`dni_adjunto`), no porque haya vista
 * previa: si la subida se hizo y no se pudo firmar su enlace, `/recogida/dni` contesta sin `url`
 * (`siFallaTrasEscribir`), y la foto se firma igual. Con «Adjuntar» a la vista, la familia la volvería a subir o
 * firmaría creyendo que no va.
 */
vi.mock('next-intl', () => ({
  useTranslations: () => (k: string) => k,
  useLocale: () => 'es',
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const { PersonasAutorizadasEditor } = await import('../PersonasAutorizadasEditor')

const NINO = '00000000-0000-4000-8000-0000000000e1'
const ADJUNTO = { bucket: 'recogida-adjuntos', path: 'c/n/x', hash: 'a'.repeat(64) }

describe('PersonasAutorizadasEditor · la foto del DNI', () => {
  it('adjuntada y sin vista previa: «DNI adjuntado», sin imagen y sin el botón de adjuntar', () => {
    render(
      <PersonasAutorizadasEditor
        ninoId={NINO}
        onChange={() => undefined}
        value={[
          { nombre: 'Abuela Demo', dni: '12345678Z', dni_adjunto: ADJUNTO, dni_url: null },
          { nombre: 'Tío Demo', dni: '87654321X' },
        ]}
      />
    )
    // Premisa: las dos filas están, y la segunda, sin foto, ofrece adjuntarla.
    expect(screen.getAllByText('recogida.dni_foto_subir')).toHaveLength(1)
    expect(screen.getAllByText('recogida.dni_foto_ok')).toHaveLength(1)
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('adjuntada y con vista previa: la imagen', () => {
    render(
      <PersonasAutorizadasEditor
        ninoId={NINO}
        onChange={() => undefined}
        value={[
          {
            nombre: 'Abuela Demo',
            dni: '12345678Z',
            dni_adjunto: ADJUNTO,
            dni_url: 'https://firmada.test/x',
          },
        ]}
      />
    )
    expect(screen.getByRole('img', { name: 'recogida.dni_foto' })).toHaveAttribute(
      'src',
      'https://firmada.test/x'
    )
    expect(screen.getByText('recogida.dni_foto_ok')).toBeTruthy()
  })
})
