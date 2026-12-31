import { useRouter } from 'expo-router'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { ListaDeInformes } from '../api/familia'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'

import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Los informes de evolución de la familia (tramo 2 del PR 2), la lista de `/family/informes`: por hijo y curso, un
 * botón por período publicado; tocarlo abre el informe, con su PDF. Sin informes, lo dice («aún no hay»); si la
 * lectura cae, «no se pudo leer» con reintentar (`SinDatos`), nunca la lista vacía.
 */
export function Informes() {
  const { t } = useIdioma()
  const router = useRouter()
  const lectura = useLectura<ListaDeInformes>('familia/informes')
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const { ninos } = lectura.datos
  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      <Text style={estilos.intro}>{t('informes.family_intro')}</Text>
      {lectura.error && (
        <Text style={estilos.error} accessibilityRole="alert">
          {t(lectura.error)}
        </Text>
      )}
      {ninos.length === 0 ? (
        <View style={estilos.vacia}>
          <Text style={estilos.vaciaTitulo}>{t('informes.family_sin_informes')}</Text>
          <Text style={estilos.vaciaTexto}>{t('informes.family_sin_informes_desc')}</Text>
        </View>
      ) : (
        ninos.map((n) => (
          <View key={n.ninoId} style={estilos.nino}>
            <Text style={estilos.nombre}>{[n.nombre, n.apellidos].filter(Boolean).join(' ')}</Text>
            {n.cursos.map((c) => (
              <View key={c.cursoId} style={estilos.curso}>
                {c.cursoNombre && <Text style={estilos.cursoNombre}>{c.cursoNombre}</Text>}
                <View style={estilos.periodos}>
                  {c.items.map((i) => (
                    <Pressable
                      key={i.id}
                      accessibilityRole="button"
                      onPress={() => router.push(`/informe/${i.id}`)}
                      style={estilos.periodo}
                    >
                      <Text style={estilos.periodoTexto}>
                        {t(`informes.periodos.${i.periodo}`)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </View>
        ))
      )}
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 16 },
  intro: { fontSize: 14, color: color.suave },
  error: { color: color.error, fontSize: 14 },
  vacia: { gap: 4, marginTop: 24, alignItems: 'center' },
  vaciaTitulo: { fontSize: 16, color: color.texto, fontWeight: '600', textAlign: 'center' },
  vaciaTexto: { fontSize: 14, color: color.suave, textAlign: 'center' },
  nino: { gap: 8 },
  nombre: { fontSize: 18, color: color.texto, fontWeight: '700' },
  curso: { gap: 6 },
  cursoNombre: { fontSize: 12, color: color.suave, fontWeight: '600', textTransform: 'uppercase' },
  periodos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  periodo: {
    backgroundColor: color.tarjeta,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  periodoTexto: { fontSize: 15, color: color.texto },
})
