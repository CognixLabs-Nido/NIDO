import { Pressable, StyleSheet, Text, View } from 'react-native'

import { color } from './estilo'

/**
 * La tarjeta cuadrada del Inicio (la forma de la app, decisión del 2026-12-27). `contador`: un número, `null` si no
 * se pudo leer («?», con su texto para el lector de pantalla), o nada si la tarjeta no cuenta.
 */
export function Tarjeta({
  titulo,
  contador,
  textoNoLeido,
  onPress,
}: {
  titulo: string
  contador?: number | null
  textoNoLeido: string
  onPress?: () => void
}) {
  const noLeido = contador === null
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        contador === undefined ? titulo : `${titulo}: ${noLeido ? textoNoLeido : contador}`
      }
      style={({ pressed }) => [estilos.tarjeta, pressed && estilos.pulsada]}
    >
      {contador !== undefined && (
        <View style={estilos.contador}>
          <Text style={estilos.numero}>{noLeido ? '?' : String(contador)}</Text>
        </View>
      )}
      <Text style={estilos.titulo} numberOfLines={2}>
        {titulo}
      </Text>
    </Pressable>
  )
}

const estilos = StyleSheet.create({
  tarjeta: {
    width: '47%',
    aspectRatio: 1,
    backgroundColor: color.tarjeta,
    borderColor: color.borde,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    justifyContent: 'flex-end',
  },
  pulsada: { opacity: 0.7 },
  contador: { position: 'absolute', top: 14, right: 14 },
  numero: { fontSize: 28, fontWeight: '700', color: color.primario },
  titulo: { fontSize: 17, fontWeight: '600', color: color.texto },
})
