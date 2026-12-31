import { useRouter } from 'expo-router'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { ListaDeAutorizaciones } from '../api/familia'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'

import { fechaYHora } from './fecha'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Las autorizaciones de la familia (tramo 2 del PR 2), la lista de `/family/autorizaciones`: cada una con su tipo y
 * el estado de la firma propia; tocarla abre el detalle, donde se firma. Crear una recogida o una medicación llega
 * en la segunda entrega del tramo.
 */
export function Autorizaciones() {
  const { t, idioma } = useIdioma()
  const router = useRouter()
  const lectura = useLectura<ListaDeAutorizaciones>('familia/autorizaciones')
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const { autorizaciones } = lectura.datos
  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      {autorizaciones.length === 0 ? (
        <Text style={estilos.vacia}>{t('autorizaciones.lista.vacia_familia')}</Text>
      ) : (
        autorizaciones.map((a) => {
          const estado = a.estado_firma ?? 'pendiente'
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              onPress={() => router.push(`/autorizacion/${a.id}`)}
              style={estilos.fila}
            >
              <View style={estilos.cabeza}>
                <Text style={estilos.tipo}>{t(`autorizaciones.tipo.${a.tipo}`)}</Text>
                <Text style={[estilos.estado, estado === 'pendiente' && estilos.pendiente]}>
                  {t(`autorizaciones.estado_firma.${estado}`)}
                </Text>
              </View>
              <Text style={estilos.titulo}>{a.titulo}</Text>
              <Text style={estilos.fecha}>{fechaYHora(a.created_at, idioma)}</Text>
            </Pressable>
          )
        })
      )}
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 10 },
  vacia: { fontSize: 15, color: color.suave, textAlign: 'center', marginTop: 24 },
  fila: {
    backgroundColor: color.tarjeta,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  cabeza: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  tipo: { fontSize: 12, color: color.suave, fontWeight: '600' },
  estado: { fontSize: 12, color: color.suave },
  pendiente: { color: color.primario, fontWeight: '700' },
  titulo: { fontSize: 16, color: color.texto, fontWeight: '600' },
  fecha: { fontSize: 12, color: color.suave },
})
