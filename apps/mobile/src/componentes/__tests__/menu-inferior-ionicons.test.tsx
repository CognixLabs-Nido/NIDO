import { SafeAreaProvider } from 'react-native-safe-area-context'
import { render, screen } from '@testing-library/react-native'

import { texto } from '../../i18n/idioma'
import { ICONO_INFERIOR } from '../iconos'
import { MenuInferior } from '../MenuInferior'

const GLIFOS = jest.requireActual<Record<string, number>>(
  '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json'
)

// Con el Ionicons de verdad (sin simular): el menú se pinta con sus cinco iconos y sus cinco palabras, y cada icono
// es el glifo de Ionicons que toca. Los iconos van ocultos al lector de pantalla (la palabra ya dice el sitio).
const t = (c: string) => texto('es', c)
const MEDIDAS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
}

it('se pinta con el Ionicons de verdad: cinco iconos y cinco palabras', async () => {
  await render(
    <SafeAreaProvider initialMetrics={MEDIDAS}>
      <MenuInferior area="familia" activo="inicio" t={t} ir={() => {}} />
    </SafeAreaProvider>
  )
  for (const d of ['inicio', 'mensajes', 'fotos', 'autorizaciones', 'perfil'] as const) {
    const nombre = d === 'inicio' ? ICONO_INFERIOR[d].lleno : ICONO_INFERIOR[d].contorno
    const icono = screen.getByTestId(`icono-${d}`, { includeHiddenElements: true })
    expect(icono).toHaveTextContent(String.fromCodePoint(GLIFOS[nombre]!))
    expect(screen.getByText(t(`app.destinos.${d}`))).toBeOnTheScreen()
  }
})
