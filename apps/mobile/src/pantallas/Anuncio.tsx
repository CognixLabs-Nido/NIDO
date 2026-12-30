import { RefreshControl, ScrollView, StyleSheet, Text } from 'react-native'

import type { AnuncioDetalle } from '../api/familia'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'

import { fechaYHora } from './fecha'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/** Un anuncio, en lectura: título, a quién va, quién lo publicó, cuándo y el texto. Un anuncio no lleva fotos. */
export function Anuncio({ id }: { id: string }) {
  const { t, idioma } = useIdioma()
  const lectura = useLectura<{ anuncio: AnuncioDetalle }>(
    `familia/mensajes/anuncio/${encodeURIComponent(id)}`
  )
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const a = lectura.datos.anuncio
  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      {a.erroneo && <Text style={estilos.anulado}>{t('messages.estado.anulado')}</Text>}
      <Text style={estilos.titulo}>{a.titulo}</Text>
      <Text style={estilos.dato}>
        {a.ambito === 'aula' && a.aula_nombre
          ? t('messages.anuncio.destinatario_aula', { nombre: a.aula_nombre })
          : t('messages.anuncio.destinatario_centro')}
      </Text>
      <Text style={estilos.dato}>
        {t('messages.anuncio.autor_label', { nombre: a.autor_nombre })} ·{' '}
        {fechaYHora(a.created_at, idioma)}
      </Text>
      <Text style={estilos.texto}>{a.contenido}</Text>
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 10 },
  titulo: { fontSize: 20, fontWeight: '700', color: color.texto },
  anulado: { fontSize: 13, fontWeight: '700', color: color.error },
  dato: { fontSize: 13, color: color.suave },
  texto: { fontSize: 16, color: color.texto, lineHeight: 22 },
})
