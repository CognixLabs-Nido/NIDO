import * as Sentry from '@sentry/react-native'
import { useEffect, useRef } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { InformeDetalle } from '../api/familia'
import { Descargar } from '../componentes/Descargar'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'
import { useSesion } from '../sesion/Sesion'

import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Un informe publicado (tramo 2 del PR 2), como `/family/informes/[id]` e `InformeView`: cada área con sus ítems, la
 * valoración y el comentario de cada uno, y las observaciones generales; arriba, el PDF. Al abrirlo se marca visto
 * (como la web al montar): baja el aviso de informes nuevos del Inicio. Si no se pudo marcar, el aviso sigue, y se
 * sabe (Sentry, como `registrarSiFalla` en la web). Los textos del informe van como se guardaron; las etiquetas, en el
 * idioma de la app.
 */
export function Informe({ id }: { id: string }) {
  const { t } = useIdioma()
  const { pedirConSesion } = useSesion()
  const lectura = useLectura<InformeDetalle>(`familia/informes/${id}`)
  const leido = lectura.datos?.id ?? null
  const marcado = useRef<string | null>(null)

  useEffect(() => {
    if (!leido || marcado.current === leido) return
    marcado.current = leido
    void pedirConSesion(`familia/informes/${leido}/visto`, { metodo: 'POST' }).then((r) => {
      if (!r.ok) Sentry.captureMessage(`app informe: marcar visto (${r.error})`, 'warning')
    })
  }, [leido, pedirConSesion])

  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const i = lectura.datos
  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      {lectura.error && (
        <Text style={estilos.error} accessibilityRole="alert">
          {t(lectura.error)}
        </Text>
      )}
      <View style={estilos.cabeza}>
        <Text style={estilos.nombre}>{i.nino_nombre}</Text>
        <Text style={estilos.suave}>
          {t(`informes.periodos.${i.periodo}`)}
          {i.publicado_at &&
            ` · ${t('informes.family_publicado_el', { fecha: i.publicado_at.slice(0, 10) })}`}
        </Text>
      </View>
      <Descargar
        ruta={`familia/informes/${i.id}/pdf`}
        nombre={`informe-${i.periodo}.pdf`}
        mimeType="application/pdf"
        etiqueta={t('informes.descargar_pdf')}
      />
      {i.estructura.map((area, ai) => (
        <View key={ai} style={estilos.area}>
          <Text style={estilos.titulo}>{area.titulo}</Text>
          {area.items.map((item) => {
            const r = i.respuestas[item.id]
            return (
              <View key={item.id} style={estilos.item} testID={`item-${item.id}`}>
                <Text style={estilos.itemTexto}>{item.texto}</Text>
                <Text style={estilos.valoracion}>
                  {`${t('informes.detalle.valoracion')}: ${
                    r?.valoracion ? t(`informes.escala.${r.valoracion}`) : '—'
                  }`}
                </Text>
                {r?.comentario ? <Text style={estilos.suave}>{r.comentario}</Text> : null}
              </View>
            )
          })}
        </View>
      ))}
      <View style={estilos.area}>
        <Text style={estilos.titulo}>{t('informes.detalle.observaciones')}</Text>
        <Text style={estilos.suave}>{i.observaciones_generales || '—'}</Text>
      </View>
    </ScrollView>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 16 },
  error: { color: color.error, fontSize: 14 },
  cabeza: { gap: 4 },
  nombre: { fontSize: 20, color: color.texto, fontWeight: '700' },
  suave: { fontSize: 14, color: color.suave },
  area: { gap: 8 },
  titulo: { fontSize: 17, color: color.texto, fontWeight: '700' },
  item: {
    backgroundColor: color.tarjeta,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  itemTexto: { fontSize: 15, color: color.texto, fontWeight: '600' },
  valoracion: { fontSize: 14, color: color.texto },
})
