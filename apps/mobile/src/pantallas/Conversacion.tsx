import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { DetalleDeConversacion } from '../api/familia'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'

import { fechaYHora } from './fecha'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

const PREFIJO_ANULADO = '[anulado] '

const ROL: Record<string, string> = {
  profe: 'messages.conversacion.rol_profe',
  tutor: 'messages.conversacion.rol_tutor',
  admin: 'messages.conversacion.rol_admin',
}

/**
 * Una conversación, en lectura (tramo 1 del PR 2): con la profesora o con Dirección. La API solo la da si es de la
 * familia y del centro activo; si no, «no encontrado». Contestar llega en el tramo 3.
 */
export function Conversacion({ id }: { id: string }) {
  const { t, idioma } = useIdioma()
  const lectura = useLectura<DetalleDeConversacion>(
    `familia/mensajes/conversacion/${encodeURIComponent(id)}`
  )
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const d = lectura.datos
  const titulo =
    d.tipo === 'profe'
      ? d.header.aula_nombre
        ? t('messages.conversacion.title_tutor_aula', { aula: d.header.aula_nombre })
        : `${d.header.nino_nombre} ${d.header.nino_apellidos}`.trim()
      : t('messages.admin_familia.seccion_titulo')

  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      <Text style={estilos.titulo}>{titulo}</Text>
      {d.tipo === 'profe' && (
        <Text style={estilos.dato}>
          {`${d.header.nino_nombre} ${d.header.nino_apellidos}`.trim()}
        </Text>
      )}
      {lectura.error && (
        <Text accessibilityRole="alert" style={estilos.error}>
          {t(lectura.error)}
        </Text>
      )}
      {d.mensajes.length === 0 ? (
        <Text style={estilos.dato}>{t('messages.lista.sin_preview')}</Text>
      ) : (
        d.mensajes.map((m) => {
          const anulado = m.erroneo || m.contenido.startsWith(PREFIJO_ANULADO)
          const contenido = m.contenido.startsWith(PREFIJO_ANULADO)
            ? m.contenido.slice(PREFIJO_ANULADO.length)
            : m.contenido
          return (
            <View key={m.id} style={[estilos.mensaje, m.es_propio && estilos.propio]}>
              <Text style={estilos.autor}>
                {m.es_propio ? t('messages.conversacion.yo') : m.autor_nombre}
                {ROL[m.autor_rol_label] ? ` · ${t(ROL[m.autor_rol_label]!)}` : ''}
              </Text>
              {anulado ? <Text style={estilos.anulado}>{t('messages.estado.anulado')}</Text> : null}
              <Text style={[estilos.texto, anulado && estilos.tachado]}>{contenido}</Text>
              <Text style={estilos.dato}>{fechaYHora(m.created_at, idioma)}</Text>
            </View>
          )
        })
      )}
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 10 },
  titulo: { fontSize: 20, fontWeight: '700', color: color.texto },
  error: { color: color.error },
  mensaje: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.borde,
    backgroundColor: color.tarjeta,
    gap: 4,
    marginRight: 32,
  },
  propio: { marginRight: 0, marginLeft: 32, borderColor: color.primario },
  autor: { fontSize: 13, fontWeight: '600', color: color.texto },
  anulado: { fontSize: 12, fontWeight: '700', color: color.error },
  texto: { fontSize: 15, color: color.texto },
  tachado: { textDecorationLine: 'line-through', color: color.suave },
  dato: { fontSize: 12, color: color.suave },
})
