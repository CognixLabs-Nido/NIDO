import * as ImagePicker from 'expo-image-picker'
import { useState } from 'react'
import { Image, Text, View } from 'react-native'

import { useIdioma } from '../../i18n/Idioma'
import { useSesion } from '../../sesion/Sesion'
import { Boton, estilos } from '../Autorizacion'

import { NoSeLeyo, TextoDelResultado, type Resultado } from './comun'

/**
 * La foto del niño (`SubirFotoNino` de la web): la miniatura y subir o cambiarla, de la galería o con la cámara, a
 * `familia/nino/[id]/foto` (el manejador de la web, con sus límites y su puerta). Sin autorización de imagen no se
 * ofrece y se dice por qué ANTES de subir, como la web (`fotos.nino.requiere_autorizacion`). `foto === null` es «no
 * se pudo leer»: se dice, y se puede subir igual.
 */
export function Foto({
  ninoId,
  nombre,
  foto,
  bloqueado,
  onHecho,
}: {
  ninoId: string
  nombre: string
  foto: { url: string | null; urlMiniatura: string | null } | null
  bloqueado: boolean
  onHecho(): Promise<void>
}) {
  const { t } = useIdioma()
  const { pedirConSesion } = useSesion()
  const [subiendo, setSubiendo] = useState(false)
  const [resultado, setResultado] = useState<Resultado>(null)
  const url = foto ? (foto.urlMiniatura ?? foto.url) : null

  async function elegir(origen: 'galeria' | 'camara') {
    setResultado(null)
    setSubiendo(true)
    try {
      if (origen === 'camara') {
        const permiso = await ImagePicker.requestCameraPermissionsAsync()
        if (!permiso.granted)
          return setResultado({ tipo: 'error', texto: t('app.firma.dni_camara_sin_permiso') })
      }
      const opciones: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 }
      const r =
        origen === 'camara'
          ? await ImagePicker.launchCameraAsync(opciones)
          : await ImagePicker.launchImageLibraryAsync(opciones)
      const archivo = r.canceled ? undefined : r.assets[0]
      if (!archivo) return
      const form = new FormData()
      form.append('file', {
        uri: archivo.uri,
        name: archivo.fileName ?? 'foto.jpg',
        type: archivo.mimeType ?? 'image/jpeg',
      })
      const subida = await pedirConSesion(`familia/nino/${encodeURIComponent(ninoId)}/foto`, {
        metodo: 'POST',
        cuerpo: form,
      })
      if (!subida.ok) return setResultado({ tipo: 'error', texto: t(subida.error) })
      setResultado({ tipo: 'bien', texto: t('fotos.nino.subida_ok') })
      await onHecho()
    } catch {
      setResultado({ tipo: 'error', texto: t('fotos.nino.subida_fallo') })
    } finally {
      setSubiendo(false)
    }
  }

  return (
    <View style={estilos.bloque} testID="foto-nino">
      {foto === null && <NoSeLeyo testID="foto-no-leida" />}
      {url && (
        <Image
          source={{ uri: url }}
          accessibilityLabel={nombre}
          style={{ width: 96, height: 96, borderRadius: 48 }}
          testID="foto-nino-imagen"
        />
      )}
      {bloqueado ? (
        <Text style={estilos.suave} testID="foto-bloqueada">
          {t('fotos.nino.requiere_autorizacion')}
        </Text>
      ) : (
        <>
          <View style={estilos.botones}>
            <Boton
              texto={t(url ? 'fotos.nino.cambiar' : 'fotos.nino.subir')}
              secundario
              disabled={subiendo}
              onPress={() => void elegir('galeria')}
            />
            <Boton
              texto={t('app.firma.dni_camara')}
              secundario
              disabled={subiendo}
              onPress={() => void elegir('camara')}
            />
          </View>
          <Text style={estilos.suave}>{t('fotos.nino.ayuda')}</Text>
        </>
      )}
      <TextoDelResultado resultado={resultado} />
    </View>
  )
}
