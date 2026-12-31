import { useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { EventoFamilia } from '../api/familia'
import { useIdioma } from '../i18n/Idioma'

import { Boton, estilos } from './Autorizacion'
import { TextoDelResultado, useAccion } from './ficha/comun'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Un evento del calendario para la familia (tramo 2 del PR 2), el diálogo de la web en su vista de familia: fecha,
 * hora, lugar y descripción y, si pide confirmación, los niños por los que confirma quien mira (el servidor ya los
 * filtró), con «Asiste» y «No asiste» mientras la ventana siga abierta y el evento no esté cancelado. Si no se pudo
 * leer de qué niños es tutor legal, lo dice en vez de esconder el bloque.
 */
export function Evento({ id }: { id: string }) {
  const { t } = useIdioma()
  const lectura = useLectura<EventoFamilia>(`familia/calendario/evento/${id}`)
  const accion = useAccion(lectura.recargar)
  const [ninoEnCurso, setNinoEnCurso] = useState<string | null>(null)
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const { evento, roster, confirmacionesLeidas, ventanaAbierta } = lectura.datos
  const cancelado = evento.estado === 'cancelado'
  const conConfirmaciones = evento.requiere_confirmacion && roster.length > 0

  async function confirmar(ninoId: string, estado: 'confirmado' | 'rechazado') {
    setNinoEnCurso(ninoId)
    try {
      await accion.mandar(
        `familia/calendario/evento/${id}/confirmar`,
        { nino_id: ninoId, estado },
        () => t('eventos.acciones.confirmacion_guardada')
      )
    } finally {
      setNinoEnCurso(null)
    }
  }

  const cuando = [
    evento.fecha,
    evento.fecha_fin ? ` – ${evento.fecha_fin}` : '',
    evento.hora_inicio ? ` · ${evento.hora_inicio}` : '',
    evento.hora_fin ? `–${evento.hora_fin}` : '',
  ].join('')

  return (
    <ScrollView
      contentContainerStyle={estilos.contenido}
      refreshControl={
        <RefreshControl refreshing={lectura.recargando} onRefresh={() => void lectura.recargar()} />
      }
    >
      <Text style={[estilos.titulo, cancelado && propios.cancelado]} accessibilityRole="header">
        {evento.titulo}
      </Text>
      <Text style={estilos.suave}>
        {t(`eventos.tipos.${evento.tipo}`)}
        {cancelado ? ` · ${t('eventos.estados.cancelado')}` : ''}
      </Text>
      <Text style={estilos.suave}>{cuando}</Text>
      {evento.lugar && (
        <Text style={estilos.texto}>
          {t('eventos.detalle.lugar')}: {evento.lugar}
        </Text>
      )}
      {evento.descripcion && <Text style={estilos.texto}>{evento.descripcion}</Text>}

      {evento.requiere_confirmacion && !confirmacionesLeidas && (
        <Text style={estilos.alerta} accessibilityRole="alert" testID="confirmaciones-no-leidas">
          {t('eventos.detalle.confirmaciones_no_leidas')}
        </Text>
      )}
      {conConfirmaciones && (
        <View style={estilos.caja} testID="evento-roster">
          <Text style={estilos.etiqueta}>{t('eventos.detalle.confirmaciones')}</Text>
          {roster.map((r) => (
            <View key={r.nino_id} style={estilos.bloque}>
              <View style={estilos.cabeza}>
                <Text style={estilos.ninoNombre}>{r.nino_nombre}</Text>
                <Text style={estilos.suave} testID={`estado-${r.nino_id}`}>
                  {t(`eventos.estados_confirmacion.${r.estado}`)}
                </Text>
              </View>
              {!cancelado && ventanaAbierta && (
                <View style={estilos.botones}>
                  <Boton
                    texto={t('eventos.acciones.confirmar')}
                    secundario={r.estado !== 'confirmado'}
                    disabled={accion.enviando && ninoEnCurso === r.nino_id}
                    onPress={() => void confirmar(r.nino_id, 'confirmado')}
                  />
                  <Boton
                    texto={t('eventos.acciones.rechazar')}
                    secundario={r.estado !== 'rechazado'}
                    disabled={accion.enviando && ninoEnCurso === r.nino_id}
                    onPress={() => void confirmar(r.nino_id, 'rechazado')}
                  />
                </View>
              )}
            </View>
          ))}
          {!cancelado && !ventanaAbierta && (
            <Text style={estilos.suave}>{t('eventos.detalle.ventana_cerrada')}</Text>
          )}
        </View>
      )}
      <TextoDelResultado resultado={accion.resultado} />
    </ScrollView>
  )
}

const propios = StyleSheet.create({ cancelado: { textDecorationLine: 'line-through' } })
