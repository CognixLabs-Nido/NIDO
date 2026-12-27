import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useState } from 'react'

import type { Idioma } from '../i18n/idioma'
import {
  PIE_TRES_RAYAS,
  menuTresRayas,
  type AccionDelPie,
  type Area,
  type Destino,
} from '../navegacion/menus'

import { color } from './estilo'

const IDIOMAS: Idioma[] = ['es', 'en', 'va']

/**
 * El menú de las tres rayas (decisión del 2026-12-27): lo del área que no está en el menú inferior y, al pie, en las
 * tres áreas, Perfil, Cambiar de perfil, Idioma y Salir.
 */
export function MenuTresRayas({
  visible,
  cerrar,
  area,
  perfil,
  t,
  ir,
  accion,
  idioma,
  cambiarIdioma,
}: {
  visible: boolean
  cerrar: () => void
  area: Area
  perfil: { esResponsable: boolean; esSuperusuario: boolean }
  t: (c: string) => string
  ir: (d: Destino | 'perfil') => void
  accion: (a: Exclude<AccionDelPie, 'perfil' | 'idioma'>) => void
  idioma: Idioma
  cambiarIdioma: (i: Idioma) => void
}) {
  const [eligiendoIdioma, setEligiendoIdioma] = useState(false)
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cerrar}>
      <SafeAreaView style={estilos.pantalla}>
        <View style={estilos.cabecera}>
          <Text style={estilos.titulo}>{t('app.menu.titulo')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('app.menu.cerrar')}
            onPress={cerrar}
          >
            <Text style={estilos.cerrar}>✕</Text>
          </Pressable>
        </View>
        <ScrollView>
          {menuTresRayas(area, perfil).map((d) => (
            <Fila key={d} texto={t(`app.destinos.${d}`)} onPress={() => ir(d)} />
          ))}
          <View style={estilos.separador} />
          {PIE_TRES_RAYAS.map((a) =>
            a === 'idioma' ? (
              <View key={a}>
                <Fila texto={t('app.menu.idioma')} onPress={() => setEligiendoIdioma((x) => !x)} />
                {eligiendoIdioma &&
                  IDIOMAS.map((i) => (
                    <Fila
                      key={i}
                      sangria
                      texto={`${i === idioma ? '✓ ' : ''}${t(`app.idiomas.${i}`)}`}
                      onPress={() => cambiarIdioma(i)}
                    />
                  ))}
              </View>
            ) : (
              <Fila
                key={a}
                texto={t(`app.menu.${a}`)}
                onPress={() => (a === 'perfil' ? ir('perfil') : accion(a))}
              />
            )
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

function Fila({
  texto,
  onPress,
  sangria,
}: {
  texto: string
  onPress: () => void
  sangria?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[estilos.fila, sangria && estilos.sangria]}
    >
      <Text style={estilos.textoFila}>{texto}</Text>
    </Pressable>
  )
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: color.fondo },
  cabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
  },
  titulo: { fontSize: 22, fontWeight: '700', color: color.texto },
  cerrar: { fontSize: 22, color: color.texto, padding: 4 },
  fila: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: color.borde,
  },
  sangria: { paddingLeft: 32 },
  textoFila: { fontSize: 16, color: color.texto },
  separador: { height: 16 },
})
