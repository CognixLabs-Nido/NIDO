import { SafeAreaProvider } from 'react-native-safe-area-context'
import { render, screen, within } from '@testing-library/react-native'

import { MENU_INFERIOR, type Area } from '../../navegacion/menus'
import { texto } from '../../i18n/idioma'
import { ICONO_INFERIOR } from '../iconos'
import { MenuInferior } from '../MenuInferior'

// El menú inferior con iconos (decisión del 2026-12-31, «icono arriba y la palabra debajo, en los cinco botones y en
// los tres roles»). Ionicons se simula para leer qué icono recibe cada sitio; el render de verdad, en
// menu-inferior-ionicons.test.tsx.
jest.mock('@expo/vector-icons/Ionicons', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react')
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    __esModule: true,
    default: (p: { testID?: string; name: string }) =>
      createElement(Text, { testID: p.testID }, `icono:${p.name}`),
  }
})

const t = (c: string) => texto('es', c)
const MEDIDAS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
}
const pintar = (ui: React.ReactElement) =>
  render(<SafeAreaProvider initialMetrics={MEDIDAS}>{ui}</SafeAreaProvider>)
const AREAS: Area[] = ['familia', 'profesora', 'direccion']

describe('el menú inferior lleva un icono encima de cada palabra', () => {
  it.each(AREAS)('%s: los cinco sitios, cada uno con su icono y luego su palabra', async (area) => {
    await pintar(<MenuInferior area={area} activo="inicio" t={t} ir={() => {}} />)
    const sitios = screen.getAllByRole('tab')
    expect(sitios).toHaveLength(5)
    MENU_INFERIOR[area].forEach((d, i) => {
      const sitio = sitios[i]!
      const textos = within(sitio)
        .getAllByText(/./, { includeHiddenElements: true })
        .map((n) => n.props.children as string)
      // Primero el icono, después la palabra: el orden de los hijos es el de la pantalla (columna).
      const icono = d === 'inicio' ? ICONO_INFERIOR[d].lleno : ICONO_INFERIOR[d].contorno
      expect(textos).toEqual([`icono:${icono}`, t(`app.destinos.${d}`)])
    })
  })

  it('el activo lleva el icono lleno; los demás, el de contorno', async () => {
    await pintar(<MenuInferior area="familia" activo="fotos" t={t} ir={() => {}} />)
    expect(screen.getByTestId('icono-fotos', { includeHiddenElements: true })).toHaveTextContent(
      'icono:images'
    )
    expect(screen.getByTestId('icono-inicio', { includeHiddenElements: true })).toHaveTextContent(
      'icono:home-outline'
    )
    expect(screen.getByTestId('icono-perfil', { includeHiddenElements: true })).toHaveTextContent(
      'icono:person-circle-outline'
    )
  })

  it('Perfil es el avatar en las tres áreas, y ningún icono se repite dentro de un menú', () => {
    for (const area of AREAS) {
      expect(MENU_INFERIOR[area][4]).toBe('perfil')
      const nombres = MENU_INFERIOR[area].map((d) => ICONO_INFERIOR[d].contorno)
      expect(new Set(nombres).size).toBe(5)
    }
    expect(ICONO_INFERIOR.perfil.contorno).toBe('person-circle-outline')
  })
})
