import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { LineaDeRecibo, ReciboDetalle } from '../api/familia'
import { Descargar } from '../componentes/Descargar'
import { color } from '../componentes/estilo'
import { useIdioma } from '../i18n/Idioma'

import { euros } from './fecha'
import { tituloDelRecibo } from './Recibos'
import { SinDatos } from './SinDatos'
import { useLectura } from './useLectura'

/**
 * Un recibo de la familia (tramo 3 del PR 2), como `/family/recibos/[id]` y `DesgloseRecibo`: el estado, el método y
 * las fechas del banco; el PDF; un bloque por hijo con sus líneas y su subtotal, el de la familia (descuento de
 * hermanos, saldo, devolución arrastrada) y el total. Solo lectura. El que no se lee, «no encontrado» (`SinDatos`).
 */
export function Recibo({ id }: { id: string }) {
  const { t, idioma } = useIdioma()
  const lectura = useLectura<ReciboDetalle>(`familia/recibos/${id}`)
  if (!lectura.datos) return <SinDatos lectura={lectura} />
  const r = lectura.datos
  const mes2 = String(r.mes).padStart(2, '0')
  const { gruposHijo, lineasFamiliares, subtotalFamiliarCentimos } = r.desglose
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
        <Text style={estilos.nombre}>{tituloDelRecibo(r, idioma)}</Text>
        <View style={estilos.etiquetas}>
          <Text style={estilos.etiqueta}>{t(`recibos.estado_recibo.${r.estado}`)}</Text>
          {r.esEsporadico && <Text style={estilos.etiqueta}>{t('recibos.esporadico_badge')}</Text>}
          {r.esRegiro && <Text style={estilos.etiqueta}>{t('recibos.regiro_badge')}</Text>}
        </View>
        <Text style={estilos.suave}>
          {`${t('recibos.metodo_label')}: ${
            r.metodo ? t(`recibos.metodos.${r.metodo}`) : t('recibos.sin_metodo')
          }`}
          {r.fechaEnvioBanco && ` · ${t('recibos.enviado_el', { fecha: r.fechaEnvioBanco })}`}
          {r.fechaDevolucion && ` · ${t('recibos.devuelto_el', { fecha: r.fechaDevolucion })}`}
        </Text>
      </View>
      <Descargar
        ruta={`familia/recibos/${r.id}/pdf?idioma=${idioma}`}
        nombre={`recibo-${r.anio}-${mes2}.pdf`}
        mimeType="application/pdf"
        etiqueta={t('recibos.descargar_pdf')}
      />
      <View style={estilos.tarjeta}>
        {gruposHijo.map((g) => (
          <Seccion
            key={g.ninoId}
            titulo={g.ninoNombre}
            lineas={g.lineas}
            subtotalCentimos={g.subtotalCentimos}
          />
        ))}
        {lineasFamiliares.length > 0 && (
          <Seccion
            titulo={t('recibos.lineas_familiares')}
            lineas={lineasFamiliares}
            subtotalCentimos={subtotalFamiliarCentimos}
          />
        )}
        <View style={[estilos.fila, estilos.total]}>
          <Text style={estilos.totalTexto}>{t('recibos.total')}</Text>
          <Text style={estilos.totalTexto} testID="total">
            {euros(r.totalCentimos, idioma)}
          </Text>
        </View>
      </View>
    </ScrollView>
  )
}

/** Un hijo, o el bloque de la familia: cada línea con su cantidad, su precio y su importe, y el subtotal. */
function Seccion({
  titulo,
  lineas,
  subtotalCentimos,
}: {
  titulo: string
  lineas: LineaDeRecibo[]
  subtotalCentimos: number
}) {
  const { t, idioma } = useIdioma()
  return (
    <View style={estilos.seccion}>
      <Text style={estilos.seccionTitulo}>{titulo}</Text>
      {lineas.map((l) => (
        <View key={l.id} style={estilos.linea} testID={`linea-${l.id}`}>
          <Text style={estilos.texto}>{l.descripcion}</Text>
          <View style={estilos.fila}>
            <Text style={estilos.suave}>
              {`${t('recibos.cantidad')}: ${l.cantidad} · ${t('recibos.precio_unitario')}: ${euros(
                l.precioUnitarioCentimos,
                idioma
              )}`}
            </Text>
            <Text style={estilos.texto}>{euros(l.importeCentimos, idioma)}</Text>
          </View>
        </View>
      ))}
      <View style={estilos.fila}>
        <Text style={estilos.suave}>{t('recibos.subtotal')}</Text>
        <Text style={estilos.texto}>{euros(subtotalCentimos, idioma)}</Text>
      </View>
    </View>
  )
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, gap: 16 },
  error: { color: color.error, fontSize: 14 },
  cabeza: { gap: 6 },
  nombre: { fontSize: 20, color: color.texto, fontWeight: '700' },
  etiquetas: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  etiqueta: {
    fontSize: 12,
    color: color.texto,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  suave: { fontSize: 14, color: color.suave, flexShrink: 1 },
  texto: { fontSize: 15, color: color.texto },
  tarjeta: {
    backgroundColor: color.tarjeta,
    borderWidth: 1,
    borderColor: color.borde,
    borderRadius: 10,
    padding: 12,
    gap: 16,
  },
  seccion: { gap: 8 },
  seccionTitulo: { fontSize: 16, color: color.texto, fontWeight: '700' },
  linea: { gap: 2 },
  fila: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  total: { borderTopWidth: 1, borderTopColor: color.borde, paddingTop: 12 },
  totalTexto: { fontSize: 16, color: color.texto, fontWeight: '700' },
})
