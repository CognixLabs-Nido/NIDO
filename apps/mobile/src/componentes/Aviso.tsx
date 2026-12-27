import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { color } from './estilo'

export function Cargando() {
  return (
    <View style={estilos.centro}>
      <ActivityIndicator color={color.primario} />
    </View>
  )
}

/** Una frase en el centro de la pantalla, con un botón si hay algo que hacer (reintentar, abrir la web…). */
export function Aviso({
  texto,
  boton,
  onPress,
}: {
  texto: string
  boton?: string
  onPress?: () => void
}) {
  return (
    <View style={estilos.centro}>
      <Text style={estilos.texto}>{texto}</Text>
      {boton && onPress && (
        <Pressable accessibilityRole="button" onPress={onPress} style={estilos.boton}>
          <Text style={estilos.textoBoton}>{boton}</Text>
        </Pressable>
      )}
    </View>
  )
}

const estilos = StyleSheet.create({
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: color.fondo,
  },
  texto: { fontSize: 16, color: color.texto, textAlign: 'center' },
  boton: {
    marginTop: 20,
    backgroundColor: color.primario,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  textoBoton: { color: color.sobrePrimario, fontSize: 16, fontWeight: '600' },
})
