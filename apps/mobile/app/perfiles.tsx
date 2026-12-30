import { Redirect } from 'expo-router'
import { ScrollView, StyleSheet, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { Aviso } from '../src/componentes/Aviso'
import { color } from '../src/componentes/estilo'
import { ListaDePerfiles } from '../src/componentes/ListaDePerfiles'
import { useIdioma } from '../src/i18n/Idioma'
import { useSesion } from '../src/sesion/Sesion'

/** El cambio de perfil al entrar (decisión del 2026-12-27): una tarjeta por perfil, centro y área. */
export default function Perfiles() {
  const { estado, salir } = useSesion()
  const { t } = useIdioma()

  if (estado.tipo !== 'dentro') return <Redirect href="/" />
  const { perfiles } = estado.yo
  if (perfiles.length === 0)
    return (
      <Aviso
        texto={t('app.perfiles.ninguno')}
        boton={t('app.menu.salir')}
        onPress={() => void salir()}
      />
    )

  return (
    <SafeAreaView style={estilos.pantalla}>
      <ScrollView contentContainerStyle={estilos.contenido}>
        <Text style={estilos.titulo}>{t('app.perfiles.titulo')}</Text>
        <ListaDePerfiles perfiles={perfiles} />
      </ScrollView>
    </SafeAreaView>
  )
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: color.fondo },
  contenido: { padding: 16, gap: 16 },
  titulo: { fontSize: 22, fontWeight: '700', color: color.texto },
})
