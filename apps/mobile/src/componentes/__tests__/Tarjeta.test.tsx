import { render, screen } from '@testing-library/react-native'

import { Tarjeta } from '../Tarjeta'

describe('la tarjeta cuadrada del Inicio', () => {
  it('con un contador, el número; leído por el lector de pantalla con su título', async () => {
    await render(<Tarjeta titulo="Mensajes" contador={3} textoNoLeido="No se ha podido leer" />)
    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.getByLabelText('Mensajes: 3')).toBeTruthy()
  })

  it('un contador que no se pudo leer es «?», nunca 0', async () => {
    await render(<Tarjeta titulo="Citas" contador={null} textoNoLeido="No se ha podido leer" />)
    expect(screen.getByText('?')).toBeTruthy()
    expect(screen.queryByText('0')).toBeNull()
    expect(screen.getByLabelText('Citas: No se ha podido leer')).toBeTruthy()
  })

  it('sin contador, solo el título', async () => {
    await render(<Tarjeta titulo="Fotos" textoNoLeido="No se ha podido leer" />)
    expect(screen.getByLabelText('Fotos')).toBeTruthy()
    expect(screen.queryByText('?')).toBeNull()
  })
})
