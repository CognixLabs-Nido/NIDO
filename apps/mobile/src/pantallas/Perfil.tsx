import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { color } from '../componentes/estilo'
import { ListaDePerfiles } from '../componentes/ListaDePerfiles'
import type { Idioma } from '../i18n/idioma'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

const IDIOMAS: Idioma[] = ['es', 'en', 'va']

/**
 * El quinto sitio del menú inferior (decisión del 2026-12-28): quién eres y en qué perfil estás, el idioma y salir.
 * Con más de un perfil, además la lista para cambiar.
 */
export function Perfil() {
  const { estado, salir } = useSesion()
  const { t, idioma, cambiar } = useIdioma()
  if (estado.tipo !== 'dentro' || !estado.perfil) return null
  const { perfil, yo } = estado
  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      <View style={estilos.bloque}>
        <Text style={estilos.nombre}>{yo.usuario.nombre ?? yo.usuario.email}</Text>
        <Text style={estilos.dato}>{yo.usuario.email}</Text>
        <Text style={estilos.dato}>
          {t(`app.perfiles.${perfil.area}`)} ·{' '}
          {perfil.centro ?? t('app.perfiles.centro_sin_nombre')}
        </Text>
      </View>

      {yo.perfiles.length > 1 && (
        <View style={estilos.bloque}>
          <Text style={estilos.subtitulo}>{t('app.menu.cambiar_perfil')}</Text>
          <ListaDePerfiles perfiles={yo.perfiles} />
        </View>
      )}

      <View style={estilos.bloque}>
        <Text style={estilos.subtitulo}>{t('app.menu.idioma')}</Text>
        {IDIOMAS.map((i) => (
          <Fila
            key={i}
            texto={`${i === idioma ? '✓ ' : ''}${t(`app.idiomas.${i}`)}`}
            seleccionada={i === idioma}
            onPress={() => cambiar(i)}
          />
        ))}
      </View>

      <Fila texto={t('app.menu.salir')} onPress={() => void salir()} />
    </ScrollView>
  )
}

function Fila({
  texto,
  onPress,
  seleccionada,
}: {
  texto: string
  onPress: () => void
  seleccionada?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={seleccionada === undefined ? undefined : { selected: seleccionada }}
      onPress={onPress}
      style={estilos.fila}
    >
      <Text style={estilos.textoFila}>{texto}</Text>
    </Pressable>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 24 },
  bloque: { gap: 8 },
  nombre: { fontSize: 22, fontWeight: '700', color: color.texto },
  subtitulo: { fontSize: 17, fontWeight: '600', color: color.texto },
  dato: { fontSize: 16, color: color.suave },
  fila: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: color.tarjeta,
    borderWidth: 1,
    borderColor: color.borde,
  },
  textoFila: { fontSize: 16, color: color.texto },
})
