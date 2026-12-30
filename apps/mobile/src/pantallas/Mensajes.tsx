import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { ListasDeMensajes } from '../api/familia'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'

import { fechaYHora } from './fecha'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

type Pestana = 'conversaciones' | 'direccion' | 'anuncios'

const PREFIJO_ANULADO = '[anulado] '

/**
 * Mensajes de la familia, en lectura (tramo 1 del PR 2): las conversaciones con la profesora (una por hijo), las de
 * Dirección y los anuncios, como las pestañas de `/messages`. Una lista que no se pudo leer lo dice en su pestaña, y
 * las demás siguen; escribir llega en el tramo 3.
 */
export function Mensajes() {
  const { t, idioma } = useIdioma()
  const router = useRouter()
  const lectura = useLectura<ListasDeMensajes>('familia/mensajes')
  const [pestana, setPestana] = useState<Pestana>('conversaciones')

  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const { ninos, direccion, anuncios } = lectura.datos

  const vista = (texto: string | null) =>
    texto === null
      ? t('messages.lista.sin_preview')
      : texto.startsWith(PREFIJO_ANULADO)
        ? t('messages.lista.preview_anulado')
        : texto

  const filas: Fila[] | null =
    pestana === 'conversaciones'
      ? ninos &&
        ninos.map((n) => ({
          clave: n.nino_id,
          titulo: `${n.nombre} ${n.apellidos}`.trim(),
          subtitulo: n.aula_nombre
            ? t('messages.lista.aula_label', { nombre: n.aula_nombre })
            : null,
          texto: vista(n.last_message_preview),
          fecha: n.last_message_at,
          sinLeer: n.unread_count,
          ir: n.conversacion_id ? `/conversacion/${n.conversacion_id}` : null,
        }))
      : pestana === 'direccion'
        ? direccion &&
          direccion.map((d) => ({
            clave: d.id,
            titulo: d.contraparte_nombre,
            subtitulo: t('messages.admin_familia.seccion_subtitulo'),
            texto: vista(d.last_message_preview),
            fecha: d.last_message_at,
            sinLeer: d.unread_count,
            ir: `/conversacion/${d.id}`,
          }))
        : anuncios &&
          anuncios.map((a) => ({
            clave: a.id,
            titulo: a.erroneo ? `${t('messages.estado.anulado')} · ${a.titulo}` : a.titulo,
            subtitulo: a.aula_nombre
              ? t('messages.anuncio.destinatario_aula', { nombre: a.aula_nombre })
              : t('messages.anuncio.destinatario_centro'),
            texto: a.contenido,
            fecha: a.created_at,
            sinLeer: a.leido ? 0 : 1,
            ir: `/anuncio/${a.id}`,
          }))

  const vacia =
    pestana === 'conversaciones'
      ? t('messages.lista.vacia_conversaciones')
      : pestana === 'direccion'
        ? // `admin_familia.lista_vacia` es el de Dirección («…con familias»): a la familia, el de las conversaciones.
          t('messages.lista.vacia_conversaciones')
        : t('messages.lista.vacia_anuncios')

  return (
    <View style={estilos.pantalla}>
      <View accessibilityRole="tablist" style={estilos.pestanas}>
        {(['conversaciones', 'direccion', 'anuncios'] as const).map((p) => (
          <Pressable
            key={p}
            accessibilityRole="tab"
            accessibilityState={{ selected: p === pestana }}
            onPress={() => setPestana(p)}
            style={[estilos.pestana, p === pestana && estilos.pestanaActiva]}
          >
            <Text style={[estilos.textoPestana, p === pestana && estilos.textoActivo]}>
              {p === 'direccion' ? t('messages.admin_familia.tab') : t(`messages.tabs.${p}`)}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        contentContainerStyle={estilos.contenido}
        refreshControl={
          <RefreshControl
            refreshing={lectura.recargando}
            onRefresh={() => void lectura.recargar()}
          />
        }
      >
        {lectura.error && (
          <Text accessibilityRole="alert" style={estilos.error}>
            {t(lectura.error)}
          </Text>
        )}
        {filas === null ? (
          <Text accessibilityRole="alert" style={estilos.error}>
            {t('app.contadores.no_leido')}
          </Text>
        ) : filas.length === 0 ? (
          <Text style={estilos.dato}>{vacia}</Text>
        ) : (
          filas.map((f) => (
            <Pressable
              key={f.clave}
              accessibilityRole={f.ir ? 'button' : undefined}
              disabled={!f.ir}
              onPress={() => f.ir && router.push(f.ir)}
              style={estilos.fila}
            >
              <View style={estilos.cabeceraFila}>
                <Text style={estilos.titulo} numberOfLines={1}>
                  {f.titulo}
                </Text>
                {f.sinLeer > 0 && (
                  <Text style={estilos.sinLeer}>
                    {pestana === 'anuncios' ? '●' : t('messages.lista.no_leidos', { n: f.sinLeer })}
                  </Text>
                )}
              </View>
              {f.subtitulo ? <Text style={estilos.dato}>{f.subtitulo}</Text> : null}
              <Text style={estilos.texto} numberOfLines={2}>
                {f.texto}
              </Text>
              {f.fecha ? <Text style={estilos.dato}>{fechaYHora(f.fecha, idioma)}</Text> : null}
            </Pressable>
          ))
        )}
      </ScrollView>
    </View>
  )
}

interface Fila {
  clave: string
  titulo: string
  subtitulo: string | null
  texto: string
  fecha: string | null
  sinLeer: number
  ir: string | null
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1 },
  pestanas: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: color.borde,
    backgroundColor: color.tarjeta,
  },
  pestana: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  pestanaActiva: { borderBottomWidth: 2, borderBottomColor: color.primario },
  textoPestana: { fontSize: 14, color: color.suave },
  textoActivo: { color: color.primario, fontWeight: '700' },
  contenido: { padding: 16, gap: 10 },
  error: { color: color.error },
  fila: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.borde,
    backgroundColor: color.tarjeta,
    gap: 4,
  },
  cabeceraFila: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  titulo: { flex: 1, fontSize: 16, fontWeight: '600', color: color.texto },
  sinLeer: { fontSize: 13, fontWeight: '700', color: color.primario },
  texto: { fontSize: 15, color: color.texto },
  dato: { fontSize: 13, color: color.suave },
})
