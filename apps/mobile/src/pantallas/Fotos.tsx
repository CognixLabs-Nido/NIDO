import * as Sentry from '@sentry/react-native'
import { useEffect, useRef, useState } from 'react'
import {
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import type { MediaFamilia, PublicacionFamilia } from '../api/familia'
import { Aviso } from '../componentes/Aviso'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import { fechaYHora } from './fecha'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Las fotos del aula para la familia, en lectura: lo que enseña `/family/fotos`. Las publicaciones y sus URLs llegan
 * de la API ya cerradas (ninguna con un niño sin permiso de imagen, decisión del 2026-12-30); la app no pide ni firma
 * ninguna otra. Al enseñarlas, las marca como vistas, como la web, y baja el aviso del Inicio.
 */
export function Fotos() {
  const { t, idioma } = useIdioma()
  const { pedirConSesion } = useSesion()
  const lectura = useLectura<{ publicaciones: PublicacionFamilia[] }>('familia/fotos')
  const [abierta, setAbierta] = useState<{ media: MediaFamilia; alt: string } | null>(null)
  const marcadas = useRef('')

  const ids = lectura.datos?.publicaciones.map((p) => p.id) ?? []
  const clave = ids.join(',')
  useEffect(() => {
    if (!clave || marcadas.current === clave) return
    marcadas.current = clave
    void pedirConSesion('familia/fotos/vistas', {
      metodo: 'POST',
      cuerpo: { ids: clave.split(',') },
    }).then((r) => {
      // Como `registrarSiFalla` en la web: no se pudo marcar, el aviso del Inicio sigue, y se sabe.
      if (!r.ok) Sentry.captureMessage(`app fotos: marcar vistas (${r.error})`, 'warning')
    })
  }, [clave, pedirConSesion])

  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const { publicaciones } = lectura.datos

  return (
    <>
      <ScrollView
        contentContainerStyle={estilos.contenido}
        refreshControl={
          <RefreshControl
            refreshing={lectura.recargando}
            onRefresh={() => void lectura.recargar()}
          />
        }
      >
        <Text style={estilos.titulo}>{t('fotos.family.titulo')}</Text>
        <Text style={estilos.dato}>{t('fotos.family.subtitulo')}</Text>
        {lectura.error && (
          <Text accessibilityRole="alert" style={estilos.error}>
            {t(lectura.error)}
          </Text>
        )}
        {publicaciones.length === 0 ? (
          <Aviso texto={t('fotos.family.vacia')} />
        ) : (
          publicaciones.map((p) => (
            <View key={p.id} style={estilos.publicacion}>
              {p.texto ? <Text style={estilos.texto}>{p.texto}</Text> : null}
              <Text style={estilos.dato}>
                {p.autorNombre ?? ''} · {fechaYHora(p.createdAt, idioma)}
              </Text>
              <View style={estilos.rejilla}>
                {p.media.map((m) => {
                  const uri = m.urlMiniatura ?? m.url
                  if (!uri) return null
                  const alt = p.texto ?? t('fotos.foto_alt')
                  return (
                    <Pressable
                      key={m.id}
                      accessibilityRole="imagebutton"
                      accessibilityLabel={t('fotos.family.abrir')}
                      onPress={() => setAbierta({ media: m, alt })}
                      style={estilos.miniatura}
                    >
                      <Image source={{ uri }} accessibilityLabel={alt} style={estilos.imagen} />
                    </Pressable>
                  )
                })}
              </View>
            </View>
          ))
        )}
      </ScrollView>
      <Modal visible={!!abierta} animationType="fade" onRequestClose={() => setAbierta(null)}>
        <SafeAreaView style={estilos.visor}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('app.menu.cerrar')}
            onPress={() => setAbierta(null)}
            style={estilos.cerrar}
          >
            <Text style={estilos.textoCerrar}>✕</Text>
          </Pressable>
          {abierta && (abierta.media.url ?? abierta.media.urlMiniatura) ? (
            <Image
              source={{ uri: (abierta.media.url ?? abierta.media.urlMiniatura)! }}
              accessibilityLabel={abierta.alt}
              resizeMode="contain"
              style={estilos.grande}
            />
          ) : null}
        </SafeAreaView>
      </Modal>
    </>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 12 },
  titulo: { fontSize: 22, fontWeight: '700', color: color.texto },
  error: { color: color.error },
  publicacion: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.borde,
    backgroundColor: color.tarjeta,
    gap: 8,
  },
  texto: { fontSize: 15, color: color.texto },
  dato: { fontSize: 13, color: color.suave },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniatura: { width: '48%', aspectRatio: 1, borderRadius: 8, overflow: 'hidden' },
  imagen: { width: '100%', height: '100%' },
  visor: { flex: 1, backgroundColor: '#000000' },
  cerrar: { alignSelf: 'flex-end', padding: 16 },
  textoCerrar: { fontSize: 24, color: '#FFFFFF' },
  grande: { flex: 1 },
})
