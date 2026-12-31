import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { guardarYAbrir } from '../api/descargar'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import { color } from './estilo'

/**
 * Un botón que pide un fichero a la API (con la sesión, y renovándola si hace falta) y lo abre en el móvil. Mientras
 * baja, «Descargando…» y no se puede volver a pulsar; si falla, el error debajo, con su clave (`app.no_encontrado`,
 * `app.sin_red`, `common.lectura_fallida` o «no se ha podido abrir»), y se puede volver a intentar.
 */
export function Descargar({
  ruta,
  nombre,
  mimeType,
  etiqueta,
}: {
  ruta: string
  nombre: string
  mimeType: string
  etiqueta: string
}) {
  const { t } = useIdioma()
  const { pedirConSesion } = useSesion()
  const [bajando, setBajando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const descargar = async () => {
    setBajando(true)
    setError(null)
    try {
      const r = await pedirConSesion<Uint8Array>(ruta, { binario: true })
      if (!r.ok) setError(r.error)
      else setError(await guardarYAbrir(r.data, nombre, mimeType))
    } finally {
      setBajando(false)
    }
  }

  return (
    <View style={estilos.bloque}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: bajando, busy: bajando }}
        disabled={bajando}
        onPress={() => void descargar()}
        style={[estilos.boton, bajando && estilos.apagado]}
      >
        {bajando && <ActivityIndicator color={color.primario} />}
        <Text style={estilos.texto}>{bajando ? t('app.descarga.descargando') : etiqueta}</Text>
      </Pressable>
      {error && (
        <Text style={estilos.error} accessibilityRole="alert">
          {t(error)}
        </Text>
      )}
    </View>
  )
}

const estilos = StyleSheet.create({
  bloque: { gap: 6 },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderColor: color.primario,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  apagado: { opacity: 0.6 },
  texto: { color: color.primario, fontWeight: '700', fontSize: 15 },
  error: { color: color.error, fontSize: 14 },
})
