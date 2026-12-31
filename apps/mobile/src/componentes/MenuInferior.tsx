import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { MENU_INFERIOR, type Area, type Destino } from '../navegacion/menus'

import { color } from './estilo'
import { ICONO_INFERIOR } from './iconos'

/**
 * El menú inferior del área: sus cinco sitios (decisión del 2026-12-27), cada uno con su icono arriba y la palabra
 * debajo (decisión del 2026-12-31). El activo, con el icono lleno y el color primario.
 */
export function MenuInferior({
  area,
  activo,
  t,
  ir,
}: {
  area: Area
  activo: string
  t: (c: string) => string
  ir: (d: Destino) => void
}) {
  const abajo = useSafeAreaInsets().bottom
  return (
    <View
      accessibilityRole="tablist"
      style={[estilos.barra, { paddingBottom: Math.max(abajo, 8) }]}
    >
      {MENU_INFERIOR[area].map((d) => {
        const es = d === activo
        return (
          <Pressable
            key={d}
            accessibilityRole="tab"
            accessibilityState={{ selected: es }}
            onPress={() => ir(d)}
            style={estilos.sitio}
          >
            <Ionicons
              testID={`icono-${d}`}
              name={es ? ICONO_INFERIOR[d].lleno : ICONO_INFERIOR[d].contorno}
              size={24}
              color={es ? color.primario : color.suave}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <Text style={[estilos.texto, es && estilos.activo]} numberOfLines={2}>
              {t(`app.destinos.${d}`)}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const estilos = StyleSheet.create({
  barra: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: color.borde,
    backgroundColor: color.tarjeta,
    paddingTop: 8,
  },
  sitio: { flex: 1, alignItems: 'center', paddingHorizontal: 2 },
  texto: { fontSize: 12, color: color.suave, textAlign: 'center', marginTop: 2 },
  activo: { color: color.primario, fontWeight: '700' },
})
